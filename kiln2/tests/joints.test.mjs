import assert from 'node:assert/strict';
import test from 'node:test';
import { glb } from '../lib/file/glb.js';
import { execute } from '../lib/host/node.js';

const run = (body) =>
  execute({
    entry: 'lift.js',
    draft: false,
    files: {
      'lift.js': "import {part,box,rod,mirrored} from 'kiln';export function lift(){" + body + '}',
    },
  });
const program = `
const base=part();
const root=base.add(box([2,.1,.2]));
const side=part(),block=side.add(part());
const rail=block.add(rod([.5,0,0],[.5,1,0],.04));
const crank=side.add(box([.2,.2,.2]),{x:.5});
const axle=side.add(rod([.5,0,-.1],[.5,0,.1],.02));
const drum=side.add(box([.1,.1,.1]),{x:.5});
side.spin(drum,{on:axle});
side.join(block,root,{slides:rail});
const up=side.drive(block,{toward:'+y',by:[-.1,.2]}).also(crank,{on:axle,turns:[-90,180]});
side.offer({up,rail,block});
base.add(side);
base.add(mirrored(side));
return base;`;
test('a reflected slide keeps its own axle and control and shares the stationary anchor', async () => {
  const { issues, value } = await run(program);
  assert.deepEqual(issues, []);
  const { joints, drives, spins } = value.mechanism;
  assert.equal(joints.length, 2);
  assert.equal(drives.length, 2);
  assert.equal(spins.length, 2);
  assert.equal(joints[0].b, joints[1].b);
  assert.notEqual(joints[0].a, joints[1].a);
  for (const [i, s] of [1, -1].entries()) {
    assert.equal(joints[i].kind, 'slide');
    assert.equal(joints[i].at[0], s * 0.5);
    assert.equal(drives[i].id, joints[i].a);
    assert.deepEqual(drives[i].by, [-0.1, 0.2]);
    assert.deepEqual(drives[i].also[0].turns, [-90 * s, 180 * s]);
    assert.equal(spins[i].at[0], s * 0.5);
    assert.equal(drives[i].also[0].at[0], s * 0.5);
  }
  const bytes = Buffer.from(await glb(value));
  const doc = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)));
  assert.deepEqual(doc.asset.extras.mechanism, value.mechanism);
});
test('an unattached drive or a slide with no axis cannot silently leave the model still', async () => {
  const detached = await run(
    "const p=part();const b=p.add(box([1,1,1]));p.drive(b,{toward:'y',by:.2});return p;",
  );
  assert.match(JSON.stringify(detached.issues), /join/i);
  const bad = await run(
    'const p=part();const b=p.add(box([1,1,1])), c=p.add(box([1,1,1]));p.join(b,c,{slides:c});return p;',
  );
  assert.match(JSON.stringify(bad.issues), /axis/);
});

test('a joined slider carries a connected lever, follows its drive and exports playable tracks', async () => {
  const { issues, value } = await run(program);
  assert.deepEqual(issues, []);
  const { solve } = await import('../lib/moves/solve.js');
  const { pose, residual } = solve(value.mechanism, [0.12, -0.065]);
  assert(residual < 1e-6);
  assert(Math.abs(pose.get(value.mechanism.drives[0].id).elements[13] - 0.12) < 1e-6);
  assert(Math.abs(pose.get(value.mechanism.drives[1].id).elements[13] + 0.065) < 1e-6);
  const bytes = Buffer.from(await glb(value));
  const doc = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)));
  assert(
    doc.animations
      .find((c) => c.name === 'drive-1')
      .channels.some((c) => c.target.path === 'translation'),
  );
  assert(
    doc.animations.find((c) => c.name === 'spin-1').channels.some((c) => c.target.path === 'rotation'),
  );
});
test('a ball link follows a pin round an arc and an impossible request stops', async () => {
  const { solve } = await import('../lib/moves/solve.js');
  const m = {
    drives: [{ id: 1, at: [1, 0, 0], toward: [0, 1, 0], by: [0, 0.8], also: [] }],
    joints: [
      { a: 1, b: 0, kind: 'pin', at: [0, 0, 0], axis: [0, 0, 1] },
      { a: 2, b: 1, kind: 'ball', at: [1, 0, 0] },
    ],
    spins: [],
  };
  const a = solve(m, [0.6]);
  assert(a.residual < 1e-6);
  const e = a.pose.get(2).elements;
  assert(Math.abs(e[0] + e[12] - 0.8) < 1e-6);
  assert(Math.abs(e[1] + e[13] - 0.6) < 1e-6);
  assert.throws(() => solve(m, [1.1]), /reach|range/);
});
