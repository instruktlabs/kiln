import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { weigh } from '../lib/check/weigh.js';

test('export delivers inspected distance levels plus compressed copies and packs a separate GLB', async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'kiln exports '));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const run = (...args) =>
    spawnSync(process.execPath, [resolve('dist/host/cli.js'), 'export', ...args], {
      cwd,
      encoding: 'utf8',
    });
  writeFileSync(
    join(cwd, 'stone.js'),
    `import {mesh,part,box} from 'kiln'
 import {SphereGeometry} from 'three'
 export function stone(){const stone=part(); const orb=stone.add(mesh(new SphereGeometry(.45,48,32),'#b85'));stone.add(box([1,.1,1],'#774'),{top:orb.bottom});return stone}`,
  );
  const first = run('stone.js', '--close', '2', '--levels', '4', '--small');
  assert.equal(first.status, 0, first.stderr);
  const read = (name) => readFileSync(join(cwd, 'export', name + '.glb'));
  for (const name of ['stone', 'stone-4x', 'stone-12x', 'stone-40x']) {
    const raw = read(name),
      small = read(name + '-small');
    assert.ok(small.length < raw.length);
    assert.equal((await weigh(raw)).triangles, (await weigh(small)).triangles);
  }
  const original = read('stone');
  writeFileSync(join(cwd, 'foreign.glb'), original);
  const second = run('foreign.glb', '--small');
  assert.equal(second.status, 0, second.stderr);
  assert.deepEqual(read('foreign-small'), read('stone-small'));
  assert.deepEqual(original, readFileSync(join(cwd, 'foreign.glb')));
  const bad = run('stone.js', '--levels', '-4');
  assert.notEqual(bad.status, 0);
  assert.equal(existsSync(join(cwd, 'export', 'stone-0x.glb')), false);
  assert.notEqual(run('stone.js', '--close', '0').status, 0);
});
