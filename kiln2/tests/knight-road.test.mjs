import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, Group, Mesh } from 'three';
import { glb } from '../lib/file/glb.js';
import { execute } from '../lib/host/node.js';
import { stitch } from '../scenes/north-road/stitch.mjs';
import { externalize } from '../tools/scene-maps.mjs';

test('the live solver derives the exported panel dimensions and rejects a broken seam', () => {
  const triangles = [];
  for (let j = 0; j < 3; j++)
    for (let i = 0; i < 5; i++) {
      const a = j * 6 + i,
        b = a + 6,
        c = b + 1,
        d = a + 1;
      triangles.push(...((i + j) % 2 ? [a, b, d, d, b, c] : [a, b, c, a, c, d]));
    }
  const result = stitch(triangles, 24);
  assert.equal(result.nx, 6);
  assert.equal(result.ny, 4);
  assert.deepEqual(
    result.map,
    Array.from({ length: 24 }, (_, i) => i),
  );
  triangles[7] = 0;
  assert.throws(() => stitch(triangles, 24), /seam/);
});
test('foot contact samples come from the generated sole instead of a fixed mesh index', async () => {
  const { bootSamples } = await import('../scenes/north-road/feet.js');
  const body = new Group();
  const s = new Mesh(new BoxGeometry(0.14, 0.022, 0.31));
  s.name = 'left_sole';
  body.add(s);
  const { sole, points } = bootSamples(body, 0);
  assert.equal(sole, s);
  assert.equal(points.length, 3);
  const p = sole.geometry.attributes.position;
  assert.ok(points.every((i) => p.getY(i) < 0));
  assert.ok(p.getZ(points[0]) < p.getZ(points[2]));
});
test('road packing accepts a model made entirely with solid material colours', async () => {
  const { value } = await execute({
    files: {
      'sample.js': "import {box} from 'kiln';export function sample(){return box([1,1,1],'#903434')}",
    },
    entry: 'sample.js',
    draft: false,
  });
  const b = await glb(value);
  const { bytes, maps } = externalize(Buffer.from(b));
  assert.equal(maps.size, 0);
  assert.deepEqual(bytes, Buffer.from(b));
});
test('the action clock follows the authored clip durations and sword marks', async () => {
  const { clocks } = await import('../tools/knight.mjs');
  const data = clocks([
    { name: 'cut', times: [0, 0.2, 1.2], options: { marks: { hit: [0.19, 0.21] } } },
  ]);
  assert.deepEqual(data.cut.marks.hit, [0.19, 0.21]);
  assert.deepEqual(data.cut.seconds, [0, 1.2]);
});
