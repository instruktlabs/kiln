import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import { facePairs, oakBlend, useLevels } from '../scenes/north-road/oak-view.mjs';

test('full oaks hand directly to octahedral frames, with complete coverage throughout the overlap', () => {
  assert.equal(useLevels(''), false);
  assert.equal(useLevels('?trees=direct'), false);
  assert.equal(useLevels('?trees=levels'), true);
  assert.deepEqual(oakBlend(60), [1, 0]);
  assert.deepEqual(oakBlend(70), [1, 1]);
  assert.deepEqual(oakBlend(78), [0, 1]);
  let [near, far] = oakBlend(0);
  for (let d = 54; d <= 82; d += 0.05) {
    const [mesh, atlas] = oakBlend(d);
    assert.equal(Math.max(mesh, atlas), 1);
    assert.ok(mesh <= near && near - mesh < 0.01);
    assert.ok(atlas >= far && atlas - far < 0.01);
    near = mesh;
    far = atlas;
  }
});
test('one two-sided draw keeps the four bent triangles and refuses a mismatched opposite face', () => {
  const position = [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0.5, 0.5, 0.08];
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute([...position, ...position], 3));
  geometry.setIndex([4, 0, 1, 4, 1, 2, 4, 2, 3, 4, 3, 0, 9, 6, 5, 9, 7, 6, 9, 8, 7, 9, 5, 8]);
  const g = geometry.clone();
  assert.ok(facePairs(g));
  assert.equal(g.index.count, 12);
  geometry.attributes.position.setZ(9, 0.1);
  assert.equal(facePairs(geometry), false);
  assert.equal(geometry.index.count, 24);
});

test('crown direction is continuous when branch normals cross the lower hemisphere', async () => {
  const { canopy } = await import('../scenes/north-road/oak-view.mjs');
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute([2, 5, 2, 2, 5, 2], 3));
  g.setAttribute('normal', new T.Float32BufferAttribute([1, 0.019, 0, 1, 0.021, 0], 3));
  canopy(g);
  const a = new T.Vector3().fromBufferAttribute(g.attributes.normal, 0);
  const b = new T.Vector3().fromBufferAttribute(g.attributes.normal, 1);
  assert.ok(a.distanceTo(b) < 0.005);
});

test('the last oak fades into the haze before its instance is culled', () => {
  assert.deepEqual(oakBlend(140), [0, 1]);
  assert.ok(oakBlend(160)[1] < 1 && oakBlend(160)[1] > 0);
  assert.deepEqual(oakBlend(169), [0, 0]);
});
