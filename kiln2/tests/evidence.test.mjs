import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

test('an empty receipt or a single changed browser result cannot certify the seven examples', async () => {
  const { paired } = await import('../proof/evidence.mjs');
  const row = { record: 'a'.repeat(64), shapes: 'b'.repeat(64), glb: 'c'.repeat(64), bytes: 120 };
  const evidence = ['gate', 'chest', 'pony', 'house', 'knight', 'buggy', 'oak'].map((key) => ({
    key,
    node: { ...row },
    browser: { model: { ...row } },
  }));
  assert.equal(paired(evidence), true);
  assert.equal(paired(evidence.slice(1)), false);
  assert.equal(paired([...evidence.slice(1), evidence[2]]), false);
  evidence[0].browser.model.shapes = 'f'.repeat(64);
  assert.equal(paired(evidence), false);
  evidence[0].node.shapes = evidence[0].browser.model.shapes = '';
  assert.equal(paired(evidence), false);
});
test('the package measurement reads the supplied tarball and rejects another SDK', async (t) => {
  const { packageFacts } = await import('../proof/evidence.mjs');
  const root = mkdtempSync(join(tmpdir(), 'proof-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(join(root, 'unrelated'), 'x');
  const path = join(root, 'sample.tgz');
  execFileSync('tar', ['-czf', path, '-C', root, 'unrelated'], { windowsHide: true });
  await assert.rejects(packageFacts(path), /distribution/);
});
