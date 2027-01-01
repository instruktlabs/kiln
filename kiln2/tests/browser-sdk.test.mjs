import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { build } from 'esbuild-wasm';
import { inChrome } from './helpers/chrome.mjs';

test('the packaged page engine and Node SDK agree on a final model, its fit and a CPU picture', async () => {
  const { exports } = JSON.parse(readFileSync('package.json'));
  assert.ok(exports['./page'], 'browser SDK');
  const { build: make } = await import('../dist/host/sdk.js');
  const job = {
    entry: 'gate.js',
    files: Object.fromEntries(
      readdirSync('examples/gate')
        .filter((f) => f.endsWith('.js'))
        .map((f) => [f, readFileSync('examples/gate/' + f, 'utf8')]),
    ),
    draft: false,
  };
  const { report } = await make(job);
  const bundle = await build({
    entryPoints: [exports['./page'].import],
    bundle: true,
    globalName: 'kiln',
    platform: 'browser',
    format: 'iife',
    write: false,
  });
  const result = await inChrome(
    bundle.outputFiles[0].text,
    `(async()=>{const {report,glb}=await kiln.build(${JSON.stringify(job)});return [report.file,report.fit,[...(await kiln.look(glb)).slice(1,4)]]})()`,
  );
  assert.deepEqual(result, [report.file, report.fit, [80, 78, 71]]);
});
