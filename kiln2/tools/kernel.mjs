import { cpSync } from 'node:fs';

cpSync('src/words', 'lib/words', { recursive: true });

import { writeFileSync } from 'node:fs';
import { build } from 'esbuild-wasm';

const result = await build({
  entryPoints: ['src/record/kernel.ts'],
  bundle: true,
  platform: 'browser',
  target: 'es2022',
  globalName: 'core',
  format: 'iife',
  write: false,
});
// Only the geometry library gets a private random stream for its internal UUIDs.
const kernel = `(()=>{let n=17;const Math=Object.create(globalThis.Math,{random:{value:()=>((n=(1664525*n+1013904223)>>>0)/4294967296)}});${result.outputFiles[0].text}\nreturn core.engine})()`;
writeFileSync('lib/host/packed.js', `export const kernel=${JSON.stringify(kernel)};\n`);
