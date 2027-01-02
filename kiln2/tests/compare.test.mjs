import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { readSheet } from '../lib/picture/png.js';

function workspace(t) {
  const path = mkdtempSync(join(tmpdir(), 'compare-v2-'));
  t.after(() => rmSync(path, { recursive: true, force: true }));
  const cli = (...args) =>
    spawnSync(process.execPath, [resolve('dist/host/cli.js'), ...args], {
      cwd: path,
      encoding: 'utf8',
      env: { ...process.env, KILN_RENDER: 'cpu' },
    });
  const run = (...args) => {
    const r = cli(...args);
    assert.equal(r.status, 0, r.stderr);
    return r.stdout;
  };
  return { path, cli, run };
}
test('compare a rebuild with a 1.x file, a program or a verified revision using one scale', (t) => {
  const { path, run, cli } = workspace(t);
  const source = (n, size) =>
    writeFileSync(
      join(path, n + '.js'),
      "import {part,box} from 'kiln'; export function " +
        n +
        '(){const p=part();p.add(box([' +
        size +
        ',' +
        size +
        ',' +
        size +
        ']));return p;}',
    );
  source('post', 1);
  run('save', 'post.js');
  const file = 'saved/post/1/post.glb';
  assert.match(run('look', file, '--against', file), /0 of 518400 pixels differ/);
  source('post', 2);
  for (const ref of ['last', '1', file]) {
    assert.match(
      run('look', 'post.js', '--against', ref, '--light', 'flat'),
      /[1-9]\d+ of 518400 pixels differ/,
    );
    const out = readSheet(Uint8Array.from(readFileSync(join(path, '.kiln/post/compare.png'))).buffer);
    assert.equal(out.width, 1920);
  }
  source('other', 1);
  assert.match(run('look', 'post.js', '--against', 'other.js'), /[1-9]\d+ of 518400 pixels differ/);
  writeFileSync(join(path, file), 'drift');
  assert.match(cli('look', 'post.js', '--against', 'last').stderr, /fingerprint/);
});
test('doctor can verify the client actually sees a picture', (t) => {
  const { path, run, cli } = workspace(t);
  const message = run('doctor', '--eyes');
  assert.match(message, /eyes\.png/);
  const img = readSheet(Uint8Array.from(readFileSync(join(path, '.kiln/eyes.png'))).buffer);
  assert.ok(new Set(img.data).size >= 2);
  assert.notEqual(cli('doctor', '--unknown').status, 0);
});
