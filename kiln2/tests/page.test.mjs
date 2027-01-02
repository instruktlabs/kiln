import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild-wasm';
import { inChrome } from './helpers/chrome.mjs';

test('a closed Chrome frame builds a linked module in a classic worker', {
  timeout: 30000,
}, async () => {
  const packet = await build({
    entryPoints: ['lib/host/page.js'],
    bundle: true,
    platform: 'browser',
    format: 'iife',
    globalName: 'host',
    write: false,
  });
  const jobs = ['return {w:3}', 'while(true){}', 'throw Error("bad gate")', 'const a=Date.now()'].map(
    (body) => ({
      entry: 'gate.js',
      files: { 'gate.js': `${'export function gate(){\\n'.replace('\\n', '\n') + body}\n}` },
      steps: 500,
    }),
  );
  const actual = await inChrome(
    packet.outputFiles[0].text,
    `Promise.all(${JSON.stringify(jobs)}.map(j=>host.execute(j)))`,
  );
  assert.deepEqual(actual[0], { issues: [], value: { w: 3 } });
  for (const i of [1, 2, 3]) assert.equal(actual[i].issues[0].line, 2, JSON.stringify(actual));
  assert.match(actual[1].issues[0].message, /steps/);
  assert.match(actual[2].issues[0].message, /bad gate/);
});
