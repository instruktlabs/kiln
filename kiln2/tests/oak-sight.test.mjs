import assert from 'node:assert/strict';
import test from 'node:test';
import { branchDepth, trunkVisibility } from '../scenes/north-road/oak-view.mjs';

test('only fade a trunk across the sight line, even looking steeply down', () => {
  const at = { x: 1, z: 2 };
  const visible = (x, z, size = 1) => trunkVisibility({ x, y: 9, z }, at, { x: 1, z: 1.05 }, size);
  assert.equal(visible(1, 3.3), 1);
  assert.equal(visible(1, 2), 1);
  assert.equal(visible(1, -4), 0);
  assert.equal(visible(1, 1.05), 0);
  assert.equal(visible(1, 1.94), 1);
  assert.equal(visible(6, 2), 1);
  assert.equal(visible(1, 1.05, 0.5), 0);
  const sweep = Array.from({ length: 121 }, (_, i) =>
    trunkVisibility({ x: 1, z: -4 }, at, { x: 1 + i / 100, z: 0 }, 1),
  );
  assert.equal(sweep[0], 0);
  assert.equal(sweep.at(-1), 1);
  for (let i = 1; i < sweep.length; i++) {
    assert(sweep[i] >= sweep[i - 1] && sweep[i] - sweep[i - 1] < 0.08);
  }
});

test('clear branches near the lens but leave clearance for the knight and roots', () => {
  const target = { x: 0, y: 1, z: 0 };
  const depth = (y, z) => branchDepth({ x: 0, y, z }, target);
  assert(Math.abs(depth(2.02, 4.2) - depth(6.22, 0)) < 1e-6);
  assert(depth(6.22, 0) > 1.5 && depth(6.22, 0) < 3);
  assert.equal(depth(2.02, 1.2), 0);
});

test('camera clearance is independent of screen radius and keeps the whole trunk intact', async () => {
  const { branchFade } = await import('../scenes/north-road/oak-view.mjs');
  const d = branchDepth({ x: 0, y: 5, z: -9 }, { x: 0, y: 0, z: 0 });
  const { MathUtils } = await import('three');
  const branchVisibility = (view, depth) => MathUtils.smoothstep(-view.z, ...branchFade(depth));
  for (const x of [0, 3, 6, 10]) {
    assert.equal(branchVisibility({ x, y: 0, z: -4 }, d), 0);
    assert.equal(branchVisibility({ x, y: 0, z: -10 }, d), 1);
    assert.ok(Math.abs(branchVisibility({ x, y: 0, z: -d + 0.21 }, d) - 0.5) < 1e-6);
  }
});
