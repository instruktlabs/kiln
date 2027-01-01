import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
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
