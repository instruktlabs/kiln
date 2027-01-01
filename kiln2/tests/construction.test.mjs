import assert from 'node:assert/strict';
import test from 'node:test';
import { normals } from '../lib/check/bare.js';
import { inspectFit } from '../lib/check/fit.js';
import { glb } from '../lib/file/glb.js';
import { execute } from '../lib/host/node.js';
import { measure } from '../proof/measure.mjs';

const build = (body) =>
  execute({
    entry: 'unit.js',
    draft: false,
    files: {
      'unit.js':
        "import {plate,box,rod,part,around,aim} from 'kiln';export function unit(){" + body + '}',
    },
  });
async function make(code) {
  const { issues, value } = await build(code);
  assert.deepEqual(issues, []);
  const file = Buffer.from(await glb(value));
  await measure(file, Buffer.from(JSON.stringify(value)));
  const stats = await normals(file);
  assert.equal(stats.reversed, 0);
  assert.equal(stats.degenerate, 0);
  return value;
}
test('a concave panel extruded along x keeps its height and follows z across', async () => {
  const r = await make(
    "return plate([[-2,0],[0,1],[2,0],[2,.2],[0,1.2],[-2,.2]], [1,1.2],'#357',{axis:'x'})",
  );
  const p = r.shapes[0].positions.map((x, i) => x + r.things[0].matrix[12 + (i % 3)]);
  for (const [i, a, b] of [
    [0, 1, 1.2],
    [1, 0, 1.2],
    [2, -2, 2],
  ]) {
    const axis = p.filter((_, j) => j % 3 === i);
    assert(Math.abs(Math.min(...axis) - a) < 1e-5);
    assert(Math.abs(Math.max(...axis) - b) < 1e-5);
  }
  const frame = await make(
    "return plate([[-1,-1],[1,-1],[1,1],[-1,1]],[0,.2],'#747',{holes:[[[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]]]})",
  );
  assert.equal(frame.shapes[0].indices.length, 32 * 3);
});
test('a taper starts and ends at the requested radii and is not a constant hinge pin', async () => {
  const r = await make("return rod([0,0,0],[0,2,0],[.5,.1],'#444',{sides:12})");
  const s = r.shapes[0];
  assert.equal(s.rod, undefined);
  const p = s.positions;
  for (const [y, expected] of [
    [-1, 0.5],
    [1, 0.1],
  ]) {
    let widest = 0;
    for (let i = 0; i < p.length; i += 3)
      if (p[i + 1] === y) widest = Math.max(widest, Math.hypot(p[i], p[i + 2]));
    assert(Math.abs(widest - expected) < 1e-6);
  }
});
test('a ring of bays shares geometry without unused originals', async () => {
  const r = await make("const p=part();p.add(box([1,1,1]),{z:3});return around(4,p,{about:'y'})");
  assert.equal(r.shapes.length, 1);
  assert.equal(r.things.filter((t) => t.shape !== undefined).length, 4);
  assert.deepEqual(r.unused, []);
  const bad = await build('return around(2.5,box([1,1,1]))');
  assert(bad.issues.length);
});
test('scale the finished group including geometry and offsets, with aim measured from front', async () => {
  const r = await make(
    'const p=part();p.add(box([1,1,1]),{at:aim(90)});p.add(box([1,1,1]),{at:aim(0)});return p.scale(2)',
  );
  assert.equal(r.things[1].matrix[12], 2);
  assert.equal(r.things[2].matrix[14], 2);
  assert.equal(Math.max(...r.shapes[0].positions), 1);
  assert.deepEqual(inspectFit(r).faults, []);
});

test('plates far from the origin keep the authored joint within a micron', async () => {
  const r = await make("return plate([[-.31,2],[0,2.62],[.31,2],[0,1.55]],[66.73,66.77],'#ec1')");
  const z = r.shapes[0].positions.filter((_, j) => j % 3 === 2);
  assert(Math.abs(Math.max(...z) + r.things[0].matrix[14] - 66.77) < 1e-6);
});
