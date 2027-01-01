import assert from 'node:assert/strict';
import test from 'node:test';
import { glb } from '../lib/file/glb.js';
import { execute } from '../lib/host/node.js';

test('surface distance follows each part even if another part covers the same area', async () => {
  const { surfaceDistances } = await import('../lib/check/deviation.js');
  const { value } = await execute({
    entry: 'stack.js',
    draft: false,
    files: {
      'stack.js': `import {box,part} from 'kiln'
export function stack(){
 const root=part()
 root.add(box([1,1,1]),{as:'first'})
 root.add(box([1,1,1]),{as:'second'})
 return root
}`,
    },
  });
  const first = await glb(value);
  const same = await surfaceDistances(first, first, 0.001);
  assert.equal(same.parts.length, 2);
  assert.equal(same.fraction, 1);
  value.things[2].matrix[12] = 0.004;
  const moved = await glb(value);
  const result = await surfaceDistances(first, moved, 0.001);
  assert(Math.abs(result.parts[1].max - 0.004) < 0.00001);
  assert.equal(result.parts[0].fraction, 1);
  assert(Math.abs(result.parts[1].fraction - 2 / 3) < 0.01);
  assert(Math.abs(result.fraction - 5 / 6) < 0.01);
  assert(result.samples > 10000);
  value.things.pop();
  await assert.rejects(surfaceDistances(first, await glb(value), 0.001), /parts/);
});

test('a small rounded detail keeps its radius within the requested tolerance', async () => {
  const { surfaceDistances } = await import('../lib/check/deviation.js');
  const { thin } = await import('../lib/file/levels.js');
  const { value } = await execute({
    entry: 'bead.js',
    draft: false,
    files: {
      'bead.js': "import {ball} from 'kiln';export function bead(){return ball([0,0,0],.012,'#854')}",
    },
  });
  const before = await glb(value);
  const limit = 0.000375;
  value.shapes[0] = await thin(value.shapes[0], 1.5);
  const measured = await surfaceDistances(before, await glb(value), limit);
  assert.equal(measured.fraction, 1, String(measured.parts[0].max));
});

test('a surface with irregular triangles keeps local ridges during thinning', async () => {
  const { surfaceDistances } = await import('../lib/check/deviation.js');
  const { thin } = await import('../lib/file/levels.js');
  const { value, issues } = await execute({
    entry: 'bend.js',
    draft: false,
    files: {
      'bend.js': `import {soft,limb,blend,egg} from 'kiln'
 export function bend(){
 return soft(blend(.035,limb([0,1.15,0],[.004,1.46,.012],.12,.03),limb([-.24,1,-.03],[.22,1.02,.05],.1,.105),egg([.02,1.09,.03],[.15,.06,.11])),'#7b5',{detail:.014})
 }`,
    },
  });
  assert.deepEqual(issues, []);
  const before = await glb(value),
    original = value.shapes[0].indices.length;
  value.shapes[0] = await thin(value.shapes[0], 1.5);
  const measured = await surfaceDistances(before, await glb(value), 0.000375);
  assert(measured.parts[0].max < 0.000375, JSON.stringify(measured.parts[0]));
  assert(value.shapes[0].indices.length < original);
});

test('a discarded peak is protected even if its neighbours are coplanar', async () => {
  const { lostDetail } = await import('../lib/file/levels.js');
  const positions = Float32Array.of(-1, 0, 1, 1, 0, 1, 1, 0, -1, -1, 0, -1, 0, 0.001, 0);
  const src = Uint32Array.of(0, 1, 4, 1, 2, 4, 2, 3, 4, 3, 0, 4);
  const next = Uint32Array.of(0, 1, 2, 2, 3, 0);
  const keep = lostDetail(src, positions, next, 0.0003);
  assert(keep[4]);
  assert.equal(lostDetail(src, positions, next, 0.002), undefined);
});
