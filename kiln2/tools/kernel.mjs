import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild-wasm';
import { modules } from './notices.mjs';

cpSync('src/words', 'lib/words', { recursive: true });
const options = {
  metafile: true,
  bundle: true,
  platform: 'browser',
  target: 'es2022',
  format: 'iife',
  write: false,
};
const result = await build({ ...options, entryPoints: ['src/record/kernel.ts'], globalName: 'core' });
const loader = await build({
  ...options,
  entryPoints: ['node_modules/manifold-3d/manifold.js'],
  globalName: 'loader',
  define: { 'globalThis.process': 'undefined', 'import.meta.url': '"file:///engine/"' },
  external: ['node:module'],
});
const data = readFileSync('node_modules/manifold-3d/manifold.wasm').toString('base64');
const initSolid = `async core=>{
 ${loader.outputFiles[0].text}
 const s='${data}',chars='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
 const wasmBinary=new Uint8Array(${Buffer.from(data, 'base64').length});
 for(let i=0,j=0;i<s.length;i+=4){
 const n=(chars.indexOf(s[i])<<18)|(chars.indexOf(s[i+1])<<12)|((chars.indexOf(s[i+2])&63)<<6)|(chars.indexOf(s[i+3])&63);
 wasmBinary[j++]=n>>>16;wasmBinary[j++]=n>>>8;wasmBinary[j++]=n;
 }
 const m=await loader.default({wasmBinary,locateFile:()=>''});
 m.setup();core.install(m);
 return core.engine;
}`;
// Only the geometry library gets a private random stream for its internal UUIDs.
const kernel = `(()=>{let n=17;const Math=Object.create(globalThis.Math,{random:{value:()=>((n=(1664525*n+1013904223)>>>0)/4294967296)}});${result.outputFiles[0].text}\nreturn core})()`;
writeFileSync(
  'lib/host/packed.js',
  `export const kernel=${JSON.stringify(kernel)};\nexport const initSolid=${JSON.stringify(initSolid)};\n`,
);

writeFileSync(
  'lib/embedded.json',
  JSON.stringify([...modules(result.metafile), ...modules(loader.metafile)]),
);
