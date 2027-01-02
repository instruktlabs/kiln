import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild-wasm';
import { writeTree } from '../scenes/north-road/oaks/levels.mjs';
import { fitBark } from './bark.mjs';
import { bakeTimeout, captureCode, inChrome } from './chrome.mjs';
import { model } from './road-art.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
export async function bakeGrove(dir) {
  const inputs = [0, 1, 2].map((k) => fitBark(readFileSync(join(dir, k + '-1.glb'))).toString('base64'));
  const bundle = await build({
    absWorkingDir: root,
    entryPoints: ['scenes/north-road/oaks/capture.js'],
    platform: 'browser',
    format: 'iife',
    globalName: 'grove',
    minify: true,
    write: false,
    bundle: true,
    plugins: [
      {
        name: 'webgpu',
        setup(api) {
          api.onResolve({ filter: /^three$/ }, () => ({
            path: join(root, 'node_modules/three/build/three.webgpu.js'),
          }));
        },
      },
    ],
  });
  const data = await inChrome(
    captureCode(process.env) + bundle.outputFiles[0].text,
    'grove.capture(' + JSON.stringify(inputs) + ', snapshot)',
    { timeout: bakeTimeout(20000) },
  );
  if (data?.length !== 4 || data.some((s) => !s.startsWith('data:image/webp;base64,')))
    throw Error('Missing oak or shadow sheet.');
  return data.map((s, i) => {
    const bytes = Buffer.from(s.split(',')[1], 'base64');
    const name = i === 3 ? 'shade.webp' : 'oct-' + i + '.webp';
    writeFileSync(join(dir, name), bytes);
    return { name, bytes: bytes.length };
  });
}
export async function grove(dir, examples) {
  const stats = [];
  for (const [k, sizes] of [{}, { seed: 5, age: 60, broken: false }, { age: 350, seed: 8 }].entries()) {
    const { record } = await model('oak', 'oak', sizes, examples);
    stats.push(...(await writeTree(record, dir, k)));
  }
  return [...stats, ...(await bakeGrove(dir))];
}
