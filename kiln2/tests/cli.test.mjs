import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';

test('build from a workspace writes the checked GLB, record, log and a picture', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'kiln-example-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  cpSync('examples/gate', join(cwd, 'gate'), { recursive: true });
  const cli = (...args) =>
    spawnSync(process.execPath, [resolve('lib/host/cli.js'), ...args], { cwd, encoding: 'utf8' });
  const result = cli('build', 'gate.js', '--sizes', 'width=2.4,rails=3');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /gate\/gate.js/);
  const output = join(cwd, '.kiln/gate');
  for (const name of ['gate.glb', 'record.json', 'report.json', 'front.png'])
    assert.ok(existsSync(join(output, name)), name);
  const data = JSON.parse(readFileSync(join(output, 'record.json')));
  assert.equal(data.things.filter((t) => t.shape !== undefined).length, 16);
  assert.equal(data.draft, true);
  const report = JSON.parse(readFileSync(join(output, 'report.json')));
  assert.match(result.stdout, new RegExp(report.renderer + ' preview'));
  if (report.renderer === 'CPU') assert.match(report.reason, /\S/);
  else assert.equal(report.renderer, 'WebGPU');
  assert.equal(existsSync(join(cwd, 'NVIDIA Corporation')), false, 'GPU driver files in project');
  const img = readFileSync(join(output, 'front.png'));
  assert.ok(img.length > 6000);
  assert.equal(img.toString('ascii', 1, 4), 'PNG');
  const words = cli('words', 'box');
  assert.equal(words.status, 0, words.stderr);
  assert.match(words.stdout, /box\(bounds: Triple \| Sides/);
  const bad = cli('build', 'gate.js', '--sizes', 'wdith=2');
  assert.notEqual(bad.status, 0);
  assert.match(bad.stderr, /gate.js:\d+.*width/);
  assert.ok(readFileSync(join(cwd, '.kiln/log.jsonl'), 'utf8').includes('wdith'));
});
test('fit faults still leave a picture and report, with a failing exit', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'kiln-fit-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  cpSync('examples/gate', cwd, { recursive: true });
  const p = join(cwd, 'gate.js');
  writeFileSync(p, readFileSync(p, 'utf8').replace('low.front + 0.01', '0'));
  const r = spawnSync(process.execPath, [resolve('lib/host/cli.js'), 'build', 'gate.js'], {
    cwd,
    encoding: 'utf8',
  });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /brace/);
  assert.ok(existsSync(join(cwd, '.kiln/gate/front.png')));
  assert.ok(JSON.parse(readFileSync(join(cwd, '.kiln/gate/report.json'))).fit.faults.length);
});

test('look writes an identified inspection from a program or its GLB', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'kiln-look-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  cpSync('examples/gate', cwd, { recursive: true });
  const run = (...args) =>
    spawnSync(process.execPath, [resolve('lib/host/cli.js'), ...args], { cwd, encoding: 'utf8' });
  const options = [
    '--light',
    'stripes',
    '--ground',
    'dark',
    '--pose',
    '0.4',
    '--from',
    '0,0,1',
    '--cut',
    'x=1.2',
  ];
  const result = run('look', 'gate.js', ...options);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /CPU/);
  const file = join(cwd, '.kiln/gate/look.png');
  const first = readFileSync(file);
  assert.equal(run('build', 'gate.js').status, 0);
  const loaded = run('look', '.kiln/gate/gate.glb', ...options);
  assert.equal(loaded.status, 0, loaded.stderr);
  assert.deepEqual(readFileSync(file), first);
  assert.notDeepEqual(readFileSync(join(cwd, '.kiln/gate/front.png')), first);
  const bad = run('look', 'gate.js', '--pose', '-1');
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /pose/);
});
