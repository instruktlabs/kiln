import assert from 'node:assert/strict';
import test from 'node:test';
import { geometryEvidence, rollingWheels, skinCounts } from '../proof/geometry.mjs';

function pass(scope, what, limit, facts) {
  return geometryEvidence([{ scope, what, limit }], new Map([[scope, facts]])).get(scope + '/' + what)
    ?.pass;
}
test('the complete vehicle and every rolling wheel must meet their separate limits', () => {
  const check = (wheels, triangles = 40) =>
    pass('Buggy', 'Triangles', 'at most 40 drawn, 9 a wheel', { triangles, wheels });
  assert.equal(check([7, 8, 8, 9]), true);
  assert.equal(check([7, 8, 8, 10]), false);
  assert.equal(check([7, 8, 8, 9], 41), false);
  assert.equal(check([7, 8, 8]), false);
});
test('both hands require independently weighted finger bones and exact normalisation', () => {
  const check = (hands, badSums = 0) =>
    pass('Knight', 'Bones', '4 weights a point, sum 1; at least 3 bones in each hand', {
      hands,
      badSums,
      weighted: 15,
    });
  assert.equal(check([3, 3]), true);
  assert.equal(check([4, 2]), false);
  assert.equal(check([3, 3], 1), false);
  assert.equal(check([]), false);
});

test('count just the four rolling assemblies, including nested meshes and excluding the handwheel', () => {
  const corners = ['front_left', 'front_right', 'rear_left', 'rear_right'];
  const g = {
    scenes: [{ nodes: [0, 1, 2, 3, 4] }],
    nodes: [
      ...corners.map((c, i) => ({ name: 'one_' + c, mesh: 0, children: [5 + i] })),
      { name: 'wheel_front_right', mesh: 0 },
      ...corners.map(() => ({ mesh: 0 })),
    ],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    accessors: [{ count: 6 }],
  };
  assert.deepEqual(rollingWheels(g), [4, 4, 4, 4]);
  g.nodes[3].name = 'one_front_left';
  assert.throws(() => rollingWheels(g), /Duplicate wheel/);
  g.nodes[3].name = 'spare';
  assert.throws(() => rollingWheels(g), /Missing wheel/);
});
test('read influence slots from the exported bytes, ignoring names without weights', () => {
  const file = Buffer.alloc(48);
  file.set([0, 1, 2, 3], 28);
  for (let i = 0; i < 4; i++) file.writeFloatLE(0.25, 32 + 4 * i);
  const g = {
    scenes: [{ nodes: [0, 1, 3] }],
    nodes: [
      { skin: 0, mesh: 0 },
      { name: 'palm', children: [2] },
      { name: 'index_0' },
      { name: 'right_palm', children: [4] },
      { name: 'right_index_0' },
    ],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, JOINTS_0: 1, WEIGHTS_0: 2 } }] }],
    skins: [{ joints: [1, 2, 3, 4] }],
    accessors: [
      { count: 1 },
      { bufferView: 0, type: 'VEC4', count: 1, componentType: 5121 },
      { bufferView: 1, type: 'VEC4', count: 1, componentType: 5126 },
    ],
    bufferViews: [
      { buffer: 0, byteLength: 4 },
      { buffer: 0, byteOffset: 4, byteLength: 16 },
    ],
  };
  assert.deepEqual(skinCounts(g, file), { weighted: 1, badSums: 0, hands: [1, 1] });
  file.writeFloatLE(0, 44);
  assert.deepEqual(skinCounts(g, file), { weighted: 1, badSums: 1, hands: [1, 0] });
  file.writeFloatLE(-1, 44);
  assert.throws(() => skinCounts(g, file), /Bad influence/);
  g.meshes[0].primitives[0].attributes.WEIGHTS_1 = 2;
  assert.throws(() => skinCounts(g, file), /Extra skin influences/);
});
