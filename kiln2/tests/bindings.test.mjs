import assert from 'node:assert/strict';
import test from 'node:test';
import { execute } from '../lib/host/node.js';
import { catalog } from '../lib/link/catalog.js';
import { engine } from '../lib/record/kernel.js';

test('each value authors can import is provided by the actual runtime', () => {
  const missing = [];
  for (const [pkg, keys] of Object.entries(catalog))
    for (const key of keys) if (engine.packages[pkg]?.[key] === undefined) missing.push(pkg + ' ' + key);
  assert.deepEqual(missing, []);
});
test('sculpting sections and surface edits change measured distances', () => {
  const { sections, egg, path, press, through, relief, bone } = engine.packages.kiln;
  const section = sections([
    [
      [0, 0, 0],
      [0.1, 0.2, 0.08],
    ],
    [
      [0, 1, 0],
      [0.1, 0.2, 0.08],
    ],
  ]);
  assert.ok(section.sample(0, 0.5, 0.14) > 0);
  assert.ok(section.sample(0, 0.5, -0.14) < 0);
  assert.equal(section.long, 1);
  const ball = egg([0, 0, 0], [1, 1, 1]);
  const groove = press(
    ball,
    path([
      [-0.2, 0, 1],
      [0.2, 0, 1],
    ]),
    { wide: 0.04, deep: 0.02 },
  );
  assert.ok(groove.sample(0, 0, 1) < -0.019);
  assert.ok(Math.abs(through(ball, [[0, 0, 1.05]]).sample(0, 0, 1.05)) < 1e-5);
  const ridge = relief(ball, [[bone([0, -1, 0], [0, 1, 0]), 0.5, 0, 0.02, [0.2, 0.1]]]);
  assert.ok(ridge.sample(0, 0, 1) > 0.015);
  assert.equal(ball.sample(0, 0, 1), 0);
});
test('an author can create a wearable sole, a hull, and an eye with an expression', async () => {
  const job = {
    entry: 'study.js',
    files: {
      'study.js': `import {part,egg,sole,box,hull,panel,eye,pull} from 'kiln'
 export function study(){
  const p=part()
  const foot=egg([0,.08,0],[.065,.08,.14])
  p.add(sole(foot,{from:[0,0,-.11],to:[0,0,.11],thick:.018},'#442211'))
  const middle=p.add(box([.2,.3,.2]),{bottom:.3})
  const guard=hull(middle,{along:[[0,.34,0],[0,.56,0]],round:[-75,75],calm:.002})
  p.add(panel(guard,'#ccc'))
  const face=p.add(box([.1,.1,.1]),{bottom:.8})
  p.shows({smile:pull(face,{go:[[.05,.8,.05],[.05,.82,.05]],stay:[[-.05,.8,.05]]})})
  p.add(eye({wide:.025,iris:'#544'}),{bottom:1})
  return p
 }`,
    },
  };
  const { issues, value } = await execute(job);
  assert.deepEqual(issues, []);
  assert.ok(value.shapes.some((s) => s.targets?.smile?.some((x) => x !== 0)));
  for (const s of value.shapes) for (const v of s.targets?.smile ?? []) assert.equal(v, Math.fround(v));
});
test('body helpers expose articulated joints and three usable clips', async () => {
  const { issues, value } = await execute({
    entry: 'actor.js',
    files: {
      'actor.js': `import {body,walk,run,idle} from 'kiln/people'
 export function actor(){
 const person=body();idle(person);walk(person);run(person);return person
 }`,
    },
  });
  assert.deepEqual(issues, []);
  assert.deepEqual(
    value.clips.map((c) => c.name),
    ['idle', 'walk', 'run'],
  );
  for (const clip of value.clips)
    for (const t of clip.tracks)
      for (const v of [...t.rotations, ...t.translations]) assert.equal(v, Math.fround(v));
  const { arm, foot, hand } = engine.packages['kiln/people'];
  assert.ok(arm().fore.long > 0);
  assert.ok(foot().long > 0);
  assert.ok(hand().long > 0);
});

test('standalone limb bones can be placed without creating a second actor', async () => {
  const { issues, value } = await execute({
    entry: 'arms.js',
    files: {
      'arms.js': `import {part,box} from 'kiln'
 import {arm,hand,foot} from 'kiln/people'
 export function arms(){
 const group=part(), left=arm()
 group.add(left.upper);group.add(left.fore);group.add(left.hand);group.add(hand());group.add(foot())
 group.add(box([1,1,1]))
 return group
 }`,
    },
  });
  assert.deepEqual(issues, []);
  assert.deepEqual(value.unused, []);
});
