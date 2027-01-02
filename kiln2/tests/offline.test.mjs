import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

test('the archive test refuses and counts a name lookup and a local connection', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'kiln offline '));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const file = join(cwd, 'attempts');
  for (const code of [
    "require('node:dns').lookup('localhost',()=>{})",
    "require('node:net').connect(9,'127.0.0.1')",
  ]) {
    const result = spawnSync(
      process.execPath,
      ['--import', pathToFileURL('tools/offline.mjs').href, '-e', code],
      { cwd, encoding: 'utf8', env: { ...process.env, KILN_ATTEMPTS: file } },
    );
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /Offline install check/);
  }
  assert.equal(readFileSync(file, 'utf8').trim().split('\n').length, 2);
});
