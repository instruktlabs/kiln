import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export function verifyRegistry({ bytes, latest, archive, current, legacy, integrity }) {
  assert.match(latest.version, /^2\.\d+\.\d+$/);
  assert.match(archive.version, /^1\.\d+\.\d+$/);
  for (const [installed, expected] of [
    [current, latest],
    [legacy, archive],
  ]) {
    assert.equal(expected.name, '@instruktlabs/kiln');
    assert.equal(installed.name, expected.name);
    assert.equal(installed.version, expected.version);
  }
  assert.equal(createHash('sha256').update(bytes).digest('hex'), latest.sha256);
  assert.equal(integrity, `sha512-${createHash('sha512').update(bytes).digest('base64')}`);
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const json = (file) => JSON.parse(readFileSync(file, 'utf8'));
  const installed = 'node_modules/@instruktlabs/kiln';
  const latest = json('.github/published-candidate.json');
  verifyRegistry({
    bytes: readFileSync(process.argv[2]),
    latest,
    archive: json('.github/published-1.x.json'),
    current: json(`current/${installed}/package.json`),
    legacy: json(`legacy/${installed}/package.json`),
    integrity: json('current/package-lock.json').packages[installed].integrity,
  });
}
