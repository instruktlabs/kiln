import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { makeRig } from '../scenes/north-road/rig.mjs';

test('missing architecture is a hard failure even beside old art', async (t) => {
  const { buildCastle } = await import('../scenes/north-road/castle/build-castle.mjs');
  const d = await mkdtemp(join(tmpdir(), 'road-'));
  t.after(() => rm(d, { force: true, recursive: true }));
  await writeFile(join(d, 'rookhaven.glb'), 'old');
  await assert.rejects(buildCastle(new Map(), d), /Missing castle component/);
  assert.equal(await readFile(join(d, 'rookhaven.glb'), 'utf8'), 'old');
});
test('source edits change the actual engine build and failed assets never fall back', async (t) => {
  const { model } = await import('../tools/road-art.mjs');
  const d = await mkdtemp(join(tmpdir(), 'source-'));
  t.after(() => rm(d, { force: true, recursive: true }));
  await cp('examples/zombies', join(d, 'zombies'), { recursive: true });
  const level = 2;
  const a = await model('zombies', 'zombie', { level }, d);
  assert.equal(a.report.draft, false);
  assert.equal(a.record.shapes[0].indices.length, 704 * 3);
  const path = join(d, 'zombies/zombie.js');
  const src = await readFile(path, 'utf8');
  await writeFile(path, src.replace('#967865', '#bb925f'));
  const b = await model('zombies', 'zombie', { level }, d);
  assert.notEqual(a.report.file, b.report.file);
  await writeFile(path, 'throw Error("no asset")');
  await writeFile(join(d, 'zombies/zombie.glb'), a.fileBytes);
  await assert.rejects(model('zombies', 'zombie', { level }, d));
});
test('crowd skinning consumes the verified Kiln meshes with exact vertex correspondence', async () => {
  const { crowdMeshes } = await import('../tools/road-art.mjs');
  const levels = await crowdMeshes();
  assert.deepEqual(
    levels.map((m) => m.indices.length / 3),
    [2932, 1606, 704],
  );
  const { metadata, values } = makeRig(levels);
  assert.deepEqual(metadata, makeRig().metadata);
  const p = metadata.lod[0].positions[0];
  assert.equal(values[p], levels[0].positions[0]);
  assert.throws(() => makeRig(levels.slice(0, 2)), /level/);
  levels[0].indices[0] += 1;
  assert.throws(() => makeRig(levels), /triangle/);
});

test('the vehicle build refuses to substitute a cached GLB when its program is missing', async (t) => {
  const { vehicle } = await import('../tools/road-art.mjs');
  const d = await mkdtemp(join(tmpdir(), 'car-source-'));
  t.after(() => rm(d, { force: true, recursive: true }));
  await writeFile(join(d, 'buggy-web.glb'), 'stale');
  assert.equal(typeof vehicle, 'function');
  await assert.rejects(vehicle(d, d), /buggy/);
  assert.equal(await readFile(join(d, 'buggy-web.glb'), 'utf8'), 'stale');
});
