import assert from 'node:assert/strict';
import test from 'node:test';
import { countScene, geometryEvidence } from '../proof/geometry.mjs';

test('draw counts include reused meshes, materials count once and disconnected geometry is ignored', () => {
  const g = {
    scenes: [{ nodes: [0, 1] }],
    nodes: [{ mesh: 0 }, { mesh: 0 }, { mesh: 1 }],
    meshes: [
      { primitives: [{ indices: 1, material: 2, attributes: { POSITION: 0 } }] },
      { primitives: [] },
    ],
    accessors: [{ count: 4 }, { count: 6 }],
  };
  assert.deepEqual(countScene(g), { draws: 2, materials: 1, triangles: 4, points: 8, largest: 4 });
});
test('each budget is scoped to the selected model. Missing levels and compound criteria stay unmeasured', () => {
  const facts = new Map([
    ['A', { draws: 2, materials: 1, triangles: 1001 }],
    ['B', { draws: 1, materials: 1, triangles: 55 }],
  ]);
  const rows = [
    { scope: 'A', what: 'Cost', limit: 'at most 1 materials, 1 draws' },
    { scope: 'B', what: 'Cost', limit: 'at most 1 materials, 1 draws' },
    { scope: 'A', what: 'Triangles, hair included', limit: 'at most 1,000 (example)' },
    { scope: 'B', what: 'Triangles', limit: 'at most 100 at full size and 4 at the last level' },
  ];
  const results = geometryEvidence(rows, facts);
  assert.equal(results.get('A/Cost').pass, false);
  assert.equal(results.get('B/Cost').pass, true);
  assert.equal(results.get('A/Triangles, hair included').pass, false);
  assert.equal(results.has('B/Triangles'), false);
  assert.equal(geometryEvidence(rows, new Map()).size, 0);
});

test('the meshopt fallback buffer is virtual and external maps are never self-contained', async () => {
  const { embedded } = await import('../proof/geometry.mjs');
  const g = {
    buffers: [
      { byteLength: 4 },
      { byteLength: 8, extensions: { EXT_meshopt_compression: { fallback: true } } },
    ],
  };
  assert.equal(embedded(g), true);
  assert.equal(embedded({ ...g, images: [{ uri: 'missing.png' }] }), false);
  assert.equal(embedded({ buffers: [{}, {}] }), false);
  g.buffers[1].uri = 'external.bin';
  assert.equal(embedded(g), false);
});
