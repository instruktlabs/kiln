import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { inspectFit } from '../lib/check/fit.js';
import { execute } from '../lib/host/node.js';

test('the buggy retains its overhead hoop with both side openings clear', () => {
  assert(!existsSync('scenes/north-road/buggy/gate.js'), 'Remove the obsolete swinging gate module');
  const frame = readFileSync('examples/buggy/frame.js', 'utf8');
  assert.match(frame, /const hoop = frame.add/);
  assert.match(frame, /const pillar = side.add/);
  assert.doesNotMatch(frame, /tube\(\[pillar\.along\(\{ y \}\), hoop\.along/);
  for (const f of ['build-buggy.mjs', 'index.js', 'driver.js'])
    assert.doesNotMatch(
      readFileSync('scenes/north-road/buggy/' + f, 'utf8'),
      /sideGate|driver_rails|gate\.rotation/,
    );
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
    const { value, issues } = await execute({
      entry: name + '.js',
      files,
      draft: false,
    });
    assert.deepEqual(issues, []);
    const result = inspectFit(value);
    assert.deepEqual(result.faults, []);
  });
}

test('drift eases the rear contact only at speed and a crowd does not stop the buggy', async () => {
  const { sideForce, impactLoss, traction } = await import('../scenes/north-road/buggy/traction.mjs');
  assert(traction(20, 20, 1, 0, false) > 1);
  assert.equal(sideForce(2, 18, true, 1), sideForce(2, 18, true, 0));
  assert.equal(sideForce(2, 1, false, 1), sideForce(2, 1, false, 0));
  assert(Math.abs(sideForce(2, 18, false, 1)) < Math.abs(sideForce(2, 18, false, 0)) * 0.5);
  assert(impactLoss(20) > 0 && impactLoss(20) < 0.2);
  assert(Math.abs(1 - impactLoss(10) - (1 - impactLoss(1)) ** 10) < 1e-9);
});
