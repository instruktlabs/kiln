import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild-wasm';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (file) => readFile(join(root, file), 'utf8');

/** Bundle only the files reachable from each entry. Source remains editable offline. */
export async function projects() {
  const names = {
    gate: ['Farm gate', 'Change width from 3.2 to 1.6 and check the hinge.'],
    chest: ['Sea chest', 'Try a wider chest and open the lid.'],
    pony: ['Pony', 'Change the coat colour or move the ears.'],
    house: ['Town house', 'Edit the quilt colour and inspect the interior from above.'],
    knight: [
      'Knight study',
      'Change the age or sword dimensions. The playable North Road rider has a separate rig and build.',
    ],
    buggy: ['Dune buggy', 'Change the track width and check the wheel clearance.'],
    oak: ['Oak', 'Try another seed and compare the shape of the crown.'],
  };
  const result = {};
  for (const [key, [label, hint]] of Object.entries(names)) {
    const folder = key === 'house' ? 'castle' : key,
      files = {};
    async function visit(name) {
      if (Object.hasOwn(files, name)) return;
      if (!/^[a-z0-9_-]+\.js$/.test(name)) throw Error('Unexpected example filename ' + name);
      const source = await read('examples/' + folder + '/' + name);
      files[name] = source;
      for (const [, file] of source.matchAll(/from ['"]\.\/([^'"]+)['"]/g)) await visit(file);
    }
    await visit(key + '.js');
    result[key] = { files, label, hint };
  }
  return result;
}

export async function editorPage() {
  const files = await projects();
  const result = await build({
    absWorkingDir: root,
    stdin: {
      contents: `import {build,look} from './dist/page.js';
        import {mount} from './tools/editor/client.js';
        mount({build,look},${JSON.stringify(files)});`,
      resolveDir: root,
    },
    bundle: true,
    minify: true,
    platform: 'browser',
    format: 'iife',
    target: 'es2022',
    supported: { 'inline-script': true },
    legalComments: 'inline',
    write: false,
  });
  // The parser's regex includes the HTML comment opener. A literal script
  // opener later in the SDK's frame string would put HTML in double-escaped mode.
  // Spell the kernel's synthetic loader base and the glTF validator's URI
  // prefix as JS escapes. These are the only two URL constants allowed here.
  // The validator tests for U+FFFD as a sentinel, not as displayed text.
  const script = result.outputFiles[0].text
    .replace(/<(?=script\b)/gi, '\\x3c')
    .replaceAll('"file:\x2f//engine/"', '"file:\\x2f//engine/"')
    .replaceAll('"file:\x2f//"', '"file:\\x2f//"')
    .replaceAll('.indexOf("\\uFFFD")', '.indexOf(String.fromCodePoint(65533))');
  if (/<\/script/i.test(script)) throw Error('Unsafe inline script boundary');
  const html = await read('tools/editor/shell.html');
  return html.replace('<!--engine-->', () => `<script>${script}</script>`);
}

export async function writeEditor(file = join(root, '.kiln/site/north-road/editor.html')) {
  const html = await editorPage();
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, html);
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  await writeEditor(process.argv[2]);
}
