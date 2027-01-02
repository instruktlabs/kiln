import assert from 'node:assert/strict';
import test from 'node:test';
import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';
import { bind } from '../lib/people/surface.js';

test('four weights add to exactly one after float32 export, including discarded influences', () => {
  const links = [0, 0.01, 0.03, 0.06, 0.1].map((x) => ({
    start: new Vector3(x, 0, 0),
    end: new Vector3(x, 1, 0),
    long: 1,
  }));
  const g = new BufferGeometry();
  const points = Array.from({ length: 257 }, (_, i) => [i / 1000, 0.5, (i % 7) / 100]);
  g.setAttribute('position', new Float32BufferAttribute(points.flat(), 3));
  const { weights, joints } = bind(g, links);
  assert.equal(weights.length, points.length * 4);
  assert.equal(weights.filter((x) => x === 0).length > 0, true);
  for (let i = 0; i < weights.length; i += 4) {
    const values = weights.slice(i, i + 4);
    assert.deepEqual([...new Float32Array(values)], values);
    assert.equal(
      values.reduce((a, b) => a + b),
      1,
    );
    assert.ok(values.every((v, k) => v >= 0 && (v !== 0 || joints[i + k] === 0)));
  }
});
