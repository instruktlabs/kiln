import { execFileSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, lstatSync, readFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild-wasm';
import { modules, notices } from './notices.mjs';

const dist = fileURLToPath(new URL('../dist', import.meta.url));
if (resolve('dist') !== dist) throw Error('Run from the package folder.');
if (existsSync(dist)) {
  if (!lstatSync(dist).isDirectory()) throw Error('Expected a build directory.');
  rmSync(dist, { recursive: true });
}
const host = await build({
  metafile: true,
  entryPoints: [
    'lib/host/cli.js',
    'lib/host/viewer-child.js',
    'lib/host/child.js',
    'lib/host/sdk.js',
    'lib/picture/gpu.js',
  ],
  outbase: 'lib',
  outdir: dist,
  platform: 'node',
  format: 'esm',
  bundle: true,
  splitting: true,
  chunkNames: 'host/chunk-[hash]',
  minify: true,
  target: 'node22',
  banner: {
    js: "import {createRequire as __kilnRequire} from 'node:module';const require=__kilnRequire(import.meta.url);",
  },
});
const browser = await build({
  metafile: true,
  entryPoints: ['lib/host/browser.js'],
  outfile: 'dist/page.js',
  platform: 'browser',
  format: 'esm',
  bundle: true,
  minify: true,
  target: 'es2022',
});
const viewer = await build({
  metafile: true,
  entryPoints: ['tools/viewer.js'],
  outfile: 'dist/viewer.js',
  platform: 'browser',
  format: 'esm',
  bundle: true,
  minify: true,
  target: 'es2022',
});
chmodSync('dist/host/cli.js', 0o755);
cpSync('lib/words', 'dist/words', { recursive: true });
execFileSync(
  process.execPath,
  [
    'node_modules/typescript/bin/tsc',
    '--noEmit',
    'false',
    '--declaration',
    '--emitDeclarationOnly',
    '--rootDir',
    'src',
    '--outDir',
    'dist/types',
  ],
  { stdio: 'inherit' },
);

notices([
  ...JSON.parse(readFileSync('lib/embedded.json')),
  ...modules(host.metafile),
  ...modules(viewer.metafile),
  ...modules(browser.metafile),
]);
