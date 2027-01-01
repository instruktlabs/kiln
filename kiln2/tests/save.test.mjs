import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { measure } from '../proof/measure.mjs';

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'kiln-saved-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  cpSync('examples/gate', cwd, { recursive: true });
  const path = (file) => join(cwd, file);
  const save = (...args) =>
    spawnSync(process.execPath, [resolve('lib/host/cli.js'), 'save', 'gate.js', ...args], {
      cwd,
      encoding: 'utf8',
      env: { ...process.env, KILN_RENDER: 'cpu' },
    });
  return { path, save };
}
test('save rebuilds, names only linked sources, verifies bytes and reuses an unchanged revision', async (t) => {
  const { path, save } = fixture(t);
  writeFileSync(path('other.js'), 'export const unused=1');
  const r = save();
  assert.equal(r.status, 0, r.stderr);
  const dir = path('saved/gate/1');
  const read = (file) => readFileSync(join(dir, file));
  const hashes = JSON.parse(read('fingerprints.json'));
  const report = JSON.parse(read('report.json'));
  assert.equal(report.draft, false);
  assert.equal(report.fit.fixedSamples, 21);
  assert.equal(report.fit.faults.length, 0);
  assert.equal(report.renderer, 'CPU');
  assert.deepEqual(readdirSync(join(dir, 'program')).sort(), ['gate.js', 'materials.js', 'post.js']);
  for (const key of [
    'gate.glb',
    'record.json',
    'front.png',
    'program/gate.js',
    'program/post.js',
    'program/materials.js',
    'report.json',
  ]) {
    assert.equal(hashes[key], createHash('sha256').update(read(key)).digest('hex'));
  }
  assert.equal((await measure(read('gate.glb'), read('record.json'), report.file)).clips.length, 1);
  const first = read('fingerprints.json');
  const again = save();
  assert.equal(again.status, 0, again.stderr);
  assert.match(again.stdout, /Already saved/);
  assert.equal(save('--sizes', 'width=2.4').status, 0);
  assert.deepEqual(readdirSync(path('saved/gate')).sort(), ['1', '2']);
  assert.deepEqual(read('fingerprints.json'), first);
  writeFileSync(join(dir, 'gate.glb'), 'broken');
  const bad = save();
  assert.notEqual(bad.status, 0);
  assert.match(bad.stderr, /fingerprint/i);
  assert.equal(read('gate.glb').toString(), 'broken');
});
test('fit faults leave inspection evidence and no accepted revision', (t) => {
  const { path, save } = fixture(t);
  writeFileSync(path('gate.js'), readFileSync(path('gate.js'), 'utf8').replace('low.front + 0.01', '0'));
  const r = save();
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /fit fault/);
  assert(!existsSync(path('saved/gate/1')));
  assert(existsSync(path('.kiln/gate/front.png')));
  assert(JSON.parse(readFileSync(path('.kiln/gate/report.json'))).fit.faults.length);
});

test('an interrupted picture write never occupies a numbered revision', (t) => {
  const { path, save } = fixture(t);
  const inject = `import fs from 'node:fs';import {syncBuiltinESMExports} from 'node:module';
 const write=fs.writeFileSync;
 fs.writeFileSync=(p,...args)=>{if(String(p).endsWith('front.png'))throw Error('interrupted write');return write(p,...args)};
 syncBuiltinESMExports()`;
  const r = spawnSync(
    process.execPath,
    [
      '--import',
      'data:text/javascript,' + encodeURIComponent(inject),
      resolve('lib/host/cli.js'),
      'save',
      'gate.js',
    ],
    { cwd: path('.'), encoding: 'utf8', env: { ...process.env, KILN_RENDER: 'cpu' } },
  );
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /interrupted write/);
  assert(!existsSync(path('saved/gate/1')));
  assert.equal(save().status, 0);
  assert(existsSync(path('saved/gate/1/fingerprints.json')));
});

test('workspace-relative source locations agree with the same job in the isolated host', async (t) => {
  const { execute } = await import('../lib/host/node.js');
  const { glb } = await import('../lib/file/glb.js');
  const cwd = mkdtempSync(join(tmpdir(), 'kiln-nested-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  cpSync('examples/gate', join(cwd, 'models/gate'), { recursive: true });
  const files = Object.fromEntries(
    ['gate', 'materials', 'post'].map((name) => [
      'models/gate/' + name + '.js',
      readFileSync('examples/gate/' + name + '.js', 'utf8'),
    ]),
  );
  const result = await execute({ files, entry: 'models/gate/gate.js', draft: false });
  const expected = await glb(result.value);
  const cli = spawnSync(process.execPath, [resolve('lib/host/cli.js'), 'save', 'gate.js'], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, KILN_RENDER: 'cpu' },
  });
  assert.equal(cli.status, 0, cli.stderr);
  const dir = join(cwd, 'saved/gate/1');
  assert(readFileSync(join(dir, 'gate.glb')).equals(expected), 'GLB differs for nested files');
  assert(existsSync(join(dir, 'program/models/gate/materials.js')));
});
