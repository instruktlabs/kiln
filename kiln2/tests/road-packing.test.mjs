import assert from 'node:assert/strict';
import test from 'node:test';
import { BoxGeometry, BufferGeometry, Float32BufferAttribute, Group, Mesh } from 'three';
import * as buggy from '../scenes/north-road/buggy/build-buggy.mjs';
import * as castle from '../scenes/north-road/castle/build-castle.mjs';

test('frame chunks keep whole parts and the original order, including the boundary', () => {
  const parts = [64000, 1535, 200, 700].map((count) => ({ attributes: { position: { count } } }));
  assert.deepEqual(buggy.frameChunks(parts), [parts.slice(0, 2), parts.slice(2)]);
  assert.throws(() => buggy.frameChunks([{ attributes: { position: { count: 65536 } } }]), /frame/);
});

test('rubber shares shallow seams while retaining sharp edges, paint and every triangle', () => {
  const g = new BufferGeometry();
  const attribute = (key, a, size) => g.setAttribute(key, new Float32BufferAttribute(a, size));
  attribute('position', [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0], 3);
  attribute('normal', [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0.06, 0.9982, 1, 0, 0, 0, 0, 1], 3);
  attribute('uv', [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0], 2);
  g.setIndex([0, 1, 2, 3, 4, 1, 5, 1, 2]);
  const out = buggy.joinRubber(g);
  assert.deepEqual(Array.from(out.index.array), [0, 1, 2, 0, 3, 1, 4, 1, 2]);
  assert.equal(out.attributes.position.count, 5);
  assert.ok(Math.abs(out.attributes.normal.getY(0) - 0.03) < 0.001);
});

test('remove only internal face pairs of touching solids, never a same-facing or offset face', () => {
  const face = [0, 0, 0, 1, 0, 0, 0, 1, 0];
  const points = [...face, ...face, ...face, ...face];
  points[27] = 0.0001;
  assert.deepEqual(
    castle.outerFaces(points, [0, 1, 2, 5, 4, 3, 6, 7, 8, 11, 10, 9]),
    [6, 7, 8, 11, 10, 9],
  );
  assert.deepEqual(castle.outerFaces(points, [0, 1, 2, 4, 5, 3]), [0, 1, 2, 4, 5, 3]);
});

test('frame chunks reunite before the mud sampler, with one draw and both index ranges', async () => {
  const { joinFrame } = await import('../scenes/north-road/buggy/join.js');
  const scene = new Group();
  const main = new Mesh(new BoxGeometry());
  main.name = 'buggy_frame,';
  const extra = new Mesh(new BoxGeometry().translate(2, 0, 0), main.material);
  extra.name = 'buggy_frame_1';
  scene.add(main, extra);
  joinFrame(scene);
  assert.deepEqual(scene.children, [main]);
  assert.equal(main.geometry.attributes.position.count, 48);
  assert.equal(main.geometry.index.count, 72);
  assert.equal(main.geometry.attributes.position.getX(24), 2.5);
  joinFrame(scene);
  assert.equal(main.geometry.index.count, 72);
});
test('discard vertices orphaned by removal of an internal cap, preserving colours and UVs', () => {
  const b = {
    p: [0, 1, 2, 3, 4, 5, 6, 7, 8],
    n: [1, 0, 0, 0, 1, 0, 0, 0, 1],
    uv: [1, 2, 3, 4, 5, 6],
    c: [9, 8, 7, 6, 5, 4, 3, 2, 1],
    ix: [2, 0, 2],
  };
  castle.compact(b);
  assert.deepEqual(b, {
    p: [0, 1, 2, 6, 7, 8],
    n: [1, 0, 0, 0, 0, 1],
    uv: [1, 2, 5, 6],
    c: [9, 8, 7, 3, 2, 1],
    ix: [1, 0, 1],
  });
});

test('castle decor uses a separate static mesh and the moving deck stays on its hinge', () => {
  assert.equal(castle.finishGroup('stonework', 'cloth'), 'furnishings');
  assert.equal(castle.finishGroup('stonework', 'hardware'), 'furnishings');
  assert.equal(castle.finishGroup('stonework', 'ashlar'), 'stonework');
  assert.equal(castle.finishGroup('leaf', 'hardware'), 'leaf');
});
