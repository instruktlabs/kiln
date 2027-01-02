import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { inspectReview, spoilReview } from '../proof/integrity.mjs';

const sha = (data) => createHash('sha256').update(data).digest('hex');
test('a pinned review detects nine individual edits and never alters the originals', (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'kiln-check-'));
  t.after(() => rmSync(folder, { force: true, recursive: true }));
  mkdirSync(join(folder, 'showcase'));
  const samples = {
    configuration: '{"rows":[{"limit":"0 faults"}]}',
    criteria: 'Test shape',
    glb: 'glTF12345678',
    program: 'export const x=1;',
    votes: '[{"vote":"left"}]',
    key: '{"key":[{"answer":"right"}]}',
    picture: 'test-pixel',
    counts: '{"trial":{"build":4}}',
    receipt: JSON.stringify({ archive: sha('release') }),
  };
  const manifest = {};
  for (const [id, body] of Object.entries(samples)) {
    const path = 'showcase/' + id;
    writeFileSync(join(folder, path), body);
    manifest[id] = { path, hash: sha(body) };
  }
  const pin = () => {
    const text = JSON.stringify(manifest);
    writeFileSync(join(folder, 'showcase', 'inventory.json'), text);
    return sha(text);
  };
  const fingerprint = pin();
  assert.throws(() => inspectReview(folder, 'x'), /inventory/i);
  const checked = inspectReview(folder, fingerprint);
  assert.deepEqual(spoilReview(checked), Object.keys(samples));
  assert.deepEqual(inspectReview(folder, fingerprint), checked);
  writeFileSync(join(folder, 'showcase/program'), 'export const x=2;');
  assert.throws(() => inspectReview(folder, fingerprint), /program/);
  manifest.program.path = '../somewhere';
  assert.throws(() => inspectReview(folder, pin()), /path/);
  delete manifest.program;
  assert.throws(() => inspectReview(folder, pin()), /program/);
});
