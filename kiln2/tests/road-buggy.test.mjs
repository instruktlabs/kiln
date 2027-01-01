import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { BufferGeometry, Float32BufferAttribute, Group, Mesh } from 'three';
import { inspectFit } from '../lib/check/fit.js';
import { execute } from '../lib/host/node.js';
import { sideGate } from '../scenes/north-road/buggy/gate.js';

test('a generated gate opens on its own pivot without a search through frame triangles', () => {
  const s = new Group(),
    p = new BufferGeometry();
  p.setAttribute(
    'position',
    new Float32BufferAttribute([0.5, 0.84, 0.36, 0.5, 0.62, -0.36, 0.53, 0.62, -0.32], 3),
  );
  const mesh = new Mesh(p);
  mesh.name = 'driver_rails';
  s.add(mesh);
  const gate = sideGate(s);
  assert.equal(gate.name, 'driver_gate');
  assert.deepEqual(gate.position.toArray(), [0.556, 0.676, -0.36]);
  assert(Math.abs(p.getAttribute('position').getY(0) + gate.position.y - 0.724) < 1e-6);
  assert(Math.abs(p.getAttribute('position').getZ(0) + gate.position.z - (0.36 - 0.019 * 0.72)) < 1e-6);
  assert(Math.abs(p.getAttribute('position').getY(1) + gate.position.y - 0.62) < 1e-6);
});
test('the packer requires the two program outputs', async () => {
  const { buildBuggy } = await import('../scenes/north-road/buggy/build-buggy.mjs');
  await assert.rejects(buildBuggy(new Map()), /Missing buggy.js/);
  await assert.rejects(buildBuggy(new Map([['buggy', Buffer.alloc(0)]])), /Missing pedals.js/);
});
test('the actual buggy assembly places all four wheels from local coordinates', async () => {
  // Isolate placement from tread, suspension and panel geometry.
  const files = {
    'buggy.js': readFileSync('examples/buggy/buggy.js', 'utf8'),
    'frame.js':
      "import {part,rod,box} from 'kiln';export function frame({front,rear}){const c=part();return c.offer({tower:c.add(rod([-1,0,0],[1,0,0],.01)),floor:c.add(box([1,.1,1]))})}",
    'corner.js':
      "import {part} from 'kiln';export function mounts(h){return {tie:h}} export function corner({wheel,hub,frame,rack}){const p=part();p.add(wheel,{at:hub,turn:{z:90},as:'hub'});return p.offer({wheel})}",
    'body.js':
      "import {part,box} from 'kiln';export function body({axle}){const p=part();return p.offer({lamps:[],nose:p.add(box([1,.2,1]),{at:[0,1,1]})})}",
    'materials.js': "export const steel='#ccc'",
    ...Object.fromEntries(
      ['wheel', 'engine', 'lamp', 'seat', 'steering'].map((k) => [
        k + '.js',
        "import {box} from 'kiln';export function " +
          k +
          '( ' +
          (k === 'steering' ? '{frame,tie,hands}' : '') +
          ' ){return box([.2,.2,.2])}',
      ]),
    ),
  };
  const { issues, value } = await execute({ files, entry: 'buggy.js' });
  assert.deepEqual(issues, []);
  const hubs = value.things.filter((t) => t.name === 'hub').map((t) => t.matrix.slice(12, 15));
  assert.deepEqual(hubs, [
    [0.755, 0.36, 1.15],
    [0.755, 0.36, -1.15],
    [-0.755, 0.36, 1.15],
    [-0.755, 0.36, -1.15],
  ]);
});

for (const name of ['lamp', 'engine']) {
  test('the ' + name + ' has physical support for every separate part', async () => {
    const files = Object.fromEntries(
      [name, 'materials'].map((f) => [f + '.js', readFileSync('examples/buggy/' + f + '.js', 'utf8')]),
    );
    const { value, issues } = await execute({ entry: name + '.js', files, draft: false });
    assert.deepEqual(issues, []);
    const result = inspectFit(value);
    assert.deepEqual(result.faults, []);
  });
}
