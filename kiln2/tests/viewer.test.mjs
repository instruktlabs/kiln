import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

test('viewer lists only models, follows revisions and rejects unrelated files and foreign origins', async (t) => {
  const { openView } = await import('../lib/host/view.js');
  const dir = mkdtempSync(join(tmpdir(), 'kiln view '));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, 'saved/box/1'), { recursive: true });
  writeFileSync(join(dir, 'saved/box/1/box.glb'), 'GLB');
  writeFileSync(join(dir, 'keep.txt'), 'private');
  const { url, stop } = await openView(dir);
  t.after(stop);
  const get = (path) => fetch(url + path);
  const list = async () => await (await get('models')).json();
  assert.deepEqual(
    (await list()).map((m) => m.name),
    ['saved/box/1/box.glb'],
  );
  assert.equal(await (await get((await list())[0].href)).text(), 'GLB');
  assert.equal((await get('keep.txt')).status, 404);
  assert.equal((await fetch(url, { headers: { Origin: 'https://example.invalid' } })).status, 403);
  assert.match(await (await get('')).text(), /Kiln/);
  mkdirSync(join(dir, '.kiln/box'), { recursive: true });
  writeFileSync(join(dir, '.kiln/box/box.glb'), 'DRAFT');
  assert.equal((await list()).length, 2);
  const single = await openView(join(dir, 'saved/box/1/box.glb'));
  t.after(single.stop);
  assert.equal((await (await fetch(single.url + 'models')).json()).length, 1);
});
