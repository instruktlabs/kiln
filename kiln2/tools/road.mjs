import { copyFileSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild-wasm';
import { makeRig } from '../scenes/north-road/rig.mjs';
import { externalize } from './scene-maps.mjs';
import { packRoadModels } from './scene-pack.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const source = join(root, 'scenes/north-road');
const required = [
  'knight-full',
  'rookhaven',
  'pedals',
  'buggy-web',
  ...[0, 1, 2].flatMap((k) => [0, 1, 2].map((l) => `${k}-${l}`)),
].map((name) => `${name}.glb`);
export function planMedia(entries) {
  const remaining = new Set(required);
  const seen = new Set();
  const list = [];
  for (const { file, packed } of entries) {
    if (typeof file !== 'string' || seen.has(file) || !Number.isSafeInteger(packed) || packed <= 0)
      throw Error('Invalid or duplicate media entry');
    seen.add(file);
    if (/^[012]-3\.glb$/.test(file)) continue;
    if (!remaining.delete(file) && !/^oak-[a-f0-9]{20}\.png$/.test(file))
      throw Error(`Unexpected file ${file}`);
    list.push({ file, packed });
  }
  if (remaining.size) throw Error(`Missing models ${[...remaining].join(', ')}`);
  if (list.length !== required.length + 6) throw Error('Expected six shared oak textures');
  return list;
}

export async function bundleRoad() {
  const result = await build({
    entryPoints: [join(source, 'road.js')],
    absWorkingDir: root,
    bundle: true,
    write: false,
    metafile: true,
    platform: 'browser',
    format: 'esm',
    target: 'es2022',
    minify: true,
    legalComments: 'inline',
    plugins: [
      {
        name: 'three-webgpu',
        setup(api) {
          api.onResolve({ filter: /^three$/ }, () => ({
            path: join(root, 'node_modules/three/build/three.webgpu.js'),
          }));
        },
      },
    ],
  });
  const output = Object.values(result.metafile.outputs);
  if (output.length !== 1 || output[0].imports.length)
    throw Error('The scene requires one self-contained module');
  return {
    notices: ['three/LICENSE', 'three-mesh-bvh/LICENSE', 'meshoptimizer/LICENSE.md']
      .map((name) => readFileSync(join(root, 'node_modules', name), 'utf8'))
      .join('\n\n'),
    entry: result.outputFiles[0].text,
    html: readFileSync(join(source, 'index.html'), 'utf8'),
    inputs: Object.keys(result.metafile.inputs),
  };
}

export function siteLaunch(html) {
  if (html.includes('rel="canonical"')) return html;
  return html.replace(
    '</title>',
    '</title>\n' +
      [
        '<meta name="robots" content="noindex, nofollow">',
        '<meta name="description" content="Explore North Road on foot or drive through the oak woods and mud outside the castle in this interactive Kiln 2.0 scene.">',
        '<link rel="canonical" href="https://kilnstudio.tools/north-road/">',
      ].join('\n'),
  );
}
export async function makeRoad(
  media,
  clocks,
  destination,
  knightSource,
  meshes,
  { hosted = false, poster = true } = {},
) {
  const models = knightSource ? await packRoadModels(media, knightSource) : null;
  const list = planMedia(
    models
      ? [...models].map(([file, b]) => ({ file, packed: b.length }))
      : JSON.parse(readFileSync(join(media, 'web/sizes.json'), 'utf8')),
  );
  const files = new Map();
  for (const name of [
    'pose.wasm',
    ...(poster ? ['road-poster.webp'] : []),
    'castle/relief.png',
    'crowd/pictures/shades.json',
    'crowd/pictures/portraits.png',
    'crowd/pictures/tunics.png',
    'crowd/pictures/cards.png',
    'oaks/oct-0.webp',
    'oaks/oct-1.webp',
    'oaks/oct-2.webp',
    'oaks/shade.webp',
  ]) {
    files.set(name, join(media, name));
  }
  files.set('clocks.json', clocks);
  files.set('controls.css', join(source, 'controls.css'));
  for (const { file, packed } of list) {
    const name = join(file === 'buggy-web.glb' ? 'buggy' : 'web', file);
    const path = models?.get(file) ?? join(media, name);
    if ((Buffer.isBuffer(path) ? path.length : statSync(path).size) !== packed)
      throw Error(`Size mismatch for ${file}`);
    files.set(name, path);
  }

  const knight = join('web', 'knight-full.glb');
  const { bytes, maps } = externalize(models?.get('knight-full.glb') ?? readFileSync(files.get(knight)));
  files.delete(knight);
  list.find((m) => m.file === 'knight-full.glb').packed = bytes.length;
  for (const [file, data] of maps) list.push({ file, packed: data.length });
  const maxFile = 25 * 1024 * 1024;
  for (const path of files.values()) {
    if (Buffer.isBuffer(path)) continue;
    const stat = statSync(path);
    if (!stat.isFile() || stat.size > maxFile) throw Error(`Missing or oversized file ${path}`);
  }
  if (list.some((m) => m.packed > maxFile)) throw Error('Scene files exceed the site file limit');

  const { entry, html, notices } = await bundleRoad();
  for (const [name, path] of files) {
    const to = join(destination, name);
    mkdirSync(dirname(to), { recursive: true });
    if (Buffer.isBuffer(path)) writeFileSync(to, path);
    else copyFileSync(path, to);
  }
  const { metadata, values } = makeRig(meshes);
  writeFileSync(join(destination, 'crowd/rig.bin'), new Uint8Array(values.buffer));
  writeFileSync(join(destination, 'crowd/rig.json'), JSON.stringify(metadata));
  writeFileSync(join(destination, knight), bytes);
  for (const [name, data] of maps) writeFileSync(join(destination, 'web', name), data);
  writeFileSync(join(destination, 'web/sizes.json'), JSON.stringify(list));
  writeFileSync(join(destination, 'licenses.txt'), notices);
  writeFileSync(join(destination, 'road.js'), entry);
  writeFileSync(join(destination, 'index.html'), hosted ? siteLaunch(html) : html);
  console.log(
    `Built North Road with ${required.length} models and ${list.length - required.length} external textures`,
  );
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const [, , media, clocks, knightSource] = process.argv;
  if (!media || !clocks) throw Error('Pass a prepared media folder and knight clocks.json');
  await makeRoad(resolve(media), resolve(clocks), join(root, '.kiln/site/north-road'), knightSource);
}
