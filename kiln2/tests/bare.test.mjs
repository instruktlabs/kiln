import assert from 'node:assert/strict';
import test from 'node:test';
import { bare, normals } from '../lib/check/bare.js';
import { glb } from '../lib/file/glb.js';
import { execute } from '../lib/host/node.js';

async function tile() {
  const { value, issues } = await execute({
    entry: 'tile.js',
    files: {
      'tile.js': "import {box} from 'kiln';export function tile(){return box([.2,.2,.05],'#987654')}",
    },
  });
  assert.deepEqual(issues, []);
  return value;
}
test('all fourteen bare views detect a colour swap even with the same silhouette', async () => {
  const r = await tile(),
    a = await glb(r);
  const match = await bare(a, a, 1.5);
  assert.equal(match.views.length, 14);
  assert.equal(match.spots, 0);
  r.surfaces[0].color = '#987655';
  const diff = await bare(a, await glb(r), 1.5);
  assert.equal(diff.views.filter((v) => v.spots.length).length, 14);
  assert(diff.views.every((v) => v.spots[0].piece));
});
test('only a three pixel wide interior survives and missing evidence fails', async () => {
  const r = await tile(),
    a = await glb(r);
  r.surfaces[0].color = '#f13311';
  await assert.rejects(bare(a, await glb(r), 120), /No visible paint/);
  // At this scale a thin edge has no pixel centre. A cube spans one or
  // two pixels in every view so we can exercise the width test separately.
  for (let i = 2; i < r.shapes[0].positions.length; i += 3) r.shapes[0].positions[i] *= 4;
  const b = await glb(r);
  r.surfaces[0].color = '#ffff00';
  const small = await bare(b, await glb(r), 220);
  assert(small.views.every((v) => v.changed > 0));
  assert.equal(small.spots, 0);
  await assert.rejects(bare(a, a, -1), /distance/);
});
test('face direction is compared to the delivered normals', async () => {
  const r = await tile();
  assert.equal((await normals(await glb(r))).reversed, 0);
  const f = r.shapes[0].indices;
  [f[0], f[1]] = [f[1], f[0]];
  const result = await normals(await glb(r));
  assert.equal(result.reversed, 1);
  assert.equal(result.triangles, 12);
});
