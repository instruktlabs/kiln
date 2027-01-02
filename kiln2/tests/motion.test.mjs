import assert from 'node:assert/strict';
import test from 'node:test';
import * as T from 'three';
import { samples, scanMotion } from '../lib/check/motion.js';

function block(parent, name, x, y = 0, z = 0) {
  const o = new T.Mesh(new T.BoxGeometry(0.08, 0.12, 0.2));
  parent.add(o);
  o.position.set(x, y, z);
  o.name = name;
  return o;
}
test('moving solids find two independent contacts with clear endpoints', () => {
  const root = new T.Group();
  const slide = block(root, 'slide', 0);
  for (const [x, name] of [
    [0.25, 'stop'],
    [-0.25, 'peg'],
  ])
    block(root, name, x);
  const result = scanMotion(root, function* () {
    for (const u of samples(false, [0, 0.25, 0.5, 0.75, 1])) {
      slide.position.x = u * 2 - 1;
      yield { clip: 'shift', u };
    }
  });
  assert.deepEqual(result.contacts.map((c) => c.b).sort(), ['peg', 'stop']);
  assert(result.contacts.every((c) => c.first > 0 && c.last < 1));
  assert(result.poses >= 21);
});
test('a moving shape can change under an unchanged transform', () => {
  const root = new T.Group();
  const sleeve = block(root, 'sleeve', 0);
  const p = sleeve.geometry.attributes.position.clone();
  for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + 0.5);
  sleeve.geometry.morphAttributes.position = [p];
  sleeve.updateMorphTargets();
  block(root, 'guard', 0.25);
  const result = scanMotion(root, function* () {
    for (const u of samples(true, [])) {
      sleeve.morphTargetInfluences[0] = u;
      yield { clip: 'bend', u };
    }
  });
  assert.equal(result.poses, 5);
  assert.equal(result.contacts[0].first, 0.5);
  assert.equal(result.contacts[0].last, 0.5);
});
test('clearance is measured on triangles and shared meshes retain their index order', () => {
  const root = new T.Group(),
    a = block(root, 'door', 0),
    b = block(root, 'wall', 0);
  b.geometry = a.geometry;
  const index = a.geometry.index.array.slice();
  const result = scanMotion(
    root,
    function* () {
      for (const u of [0, 0.5, 1]) {
        b.position.x = 0.09 + Math.abs(u - 0.5);
        yield { clip: 'close', u };
      }
    },
    0.02,
  );
  assert.equal(result.contacts.length, 1);
  assert(Math.abs(result.contacts[0].minimum - 0.01) < 1e-6);
  assert.deepEqual(a.geometry.index.array, index);
});

test('the clip reader samples key intervals and pairs only drives reaching a common mesh', async () => {
  const { clipFrames } = await import('../lib/check/clips.js');
  const root = new T.Group();
  const arm = new T.Group();
  root.add(arm);
  arm.name = 'arm';
  const pin = block(arm, 'pin', 0);
  block(root, 'foot', 3);
  const clips = ['arm', 'pin', 'foot'].map(
    (name, i) =>
      new T.AnimationClip(name, 1, [
        new T.NumberKeyframeTrack(`${name}.position[${'xyz'[i]}]`, [0, 0.125, 1], [0, 1, 0]),
      ]),
  );
  const keys = [...clipFrames(root, clips, true)];
  assert.equal(keys.length, 15);
  const fine = [];
  for (const p of clipFrames(root, clips, false)) {
    fine.push(p);
    if (p.clip === 'arm & pin 0.25' && p.u === 0.25) assert(pin.position.y > 0 && arm.position.x > 0);
  }
  assert(fine.some((p) => p.u === 0.0625));
  assert.equal(fine.filter((p) => p.clip.includes('&')).length, 25);
  assert.equal(pin.position.y, 0);
  assert.equal(arm.position.x, 0);
  assert.equal(root.getObjectByName('foot').position.z, 0);
});
