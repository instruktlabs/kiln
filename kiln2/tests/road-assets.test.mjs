import assert from 'node:assert/strict';
import test from 'node:test';

test('a single rig serves all three mesh levels, five gaits and two body shapes', async () => {
  const { makeRig } = await import('../scenes/north-road/rig.mjs');
  const { metadata, values } = makeRig();
  assert.equal(metadata.bind.length, 16);
  assert.equal(metadata.frames, 64);
  assert.equal(metadata.travels.length, 5);
  assert.equal(values.length, metadata.offset + 16 * 8 * 64 * 5);
  assert.ok(values.every(Number.isFinite));
  assert.deepEqual(
    metadata.lod.map((l) => l.triangles[1] / 3),
    [2932, 1606, 704],
  );
  for (const l of metadata.lod) {
    assert.equal(l.positions[1], l.build[1]);
    assert.equal(l.positions[1], l.cut[1]);
    assert.ok(values.subarray(l.build[0], l.build[0] + l.build[1]).some((x) => x !== 0));
  }
});
test('six stalls face the open street, and the bridge pivots on the gate threshold', async () => {
  const { settlement } = await import('../scenes/north-road/castle/settlement.mjs');
  const pieces = settlement();
  assert.equal(new Set(pieces.map((p) => p.name)).size, 13);
  const stalls = pieces.filter((p) => p.name === 'stall');
  assert.equal(stalls.length, 6);
  for (const s of stalls) {
    assert.equal(Math.abs(s.x), 8.9);
    assert.equal(s.turn, (Math.sign(s.x) * Math.PI) / 2);
    assert.ok(s.z < 69);
  }
  const bridge = pieces.find((p) => p.name === 'drawbridge');
  const gate = pieces.find((p) => p.name === 'gatehouse');
  assert.equal(bridge.z, gate.z);
  assert.equal(bridge.x, gate.x);
  assert.equal(bridge.pivotHeight, 0.46);
});
