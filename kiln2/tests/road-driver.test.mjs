import assert from 'node:assert/strict';
import test from 'node:test';
import { Group, Quaternion, Vector3 } from 'three';
import { driver } from '../scenes/north-road/buggy/driver.js';

function fixture(x = 1.46, z = 0) {
  const car = new Group(),
    body = new Group(),
    rim = new Group();
  car.add(rim);
  rim.position.set(0.244, 0.83, 0.31);
  body.position.set(x, 0, z);
  function bone(name, parent, ...xyz) {
    const n = new Group();
    n.name = name;
    n.position.set(...xyz);
    parent.add(n);
    return n;
  }
  const hips = bone('hips', body, 0, 0.965, 0),
    waist = bone('waist', hips, 0, 0.11, 0),
    chest = bone('chest', waist, 0, 0.15, 0);
  for (const name of ['hook', 'hook_half', 'waist_half', 'chest_half']) bone(name, hips, 0, 0, 0);
  for (const [s, prefix] of [
    [1, ''],
    [-1, 'right_'],
  ]) {
    const upper = bone(prefix + 'upper', chest, s * 0.18, 0.21, 0),
      fore = bone(prefix + 'fore', upper, 0.3 * s, 0, 0);
    bone(prefix + 'palm', fore, 0.26 * s, 0, 0);
    for (const suffix of [100, 92, 80, 55])
      bone(prefix + 'upper_part_' + suffix, chest, 0.18 * s, 0.21, 0);
    const thigh = bone(prefix + 'thigh', hips, 0.09 * s, -0.02, 0),
      shin = bone(prefix + 'shin', thigh, 0, -0.44, 0);
    bone(prefix + 'foot', shin, 0, -0.42, 0);
    for (const name of ['upper', 'fore', 'palm', 'thigh', 'shin', 'foot'])
      bone(prefix + name + '_half', body, 0, 0, 0);
  }
  const pedals = {
    foot: (s) => ({
      ankle: new Vector3(0.244 + s * 0.07, 0.3, 0.54),
      q: new Quaternion(),
    }),
  };
  const seat = driver({ body, ground: () => 0 }, car, rim, pedals);
  seat.begin(true);
  function tick() {
    body.traverse((n) => {
      if (n !== body) n.quaternion.identity();
    });
    hips.position.set(0, 0.965, 0);
    seat.pose(body, 1 / 60);
  }
  return { tick, seat, body, pedals, rim };
}
test('the trailing boot stays planted until the leading boot clears the sill', () => {
  const { body, tick } = fixture();
  const lead = body.getObjectByName('right_foot'),
    trail = body.getObjectByName('foot');
  for (let i = 0; i < 42; i++) tick();
  const toe = trail.getWorldPosition(new Vector3());
  assert(toe.y > 0.08 && toe.y < 0.12, 'rear foot underground or floating at midstep: ' + toe.y);
  assert(lead.getWorldPosition(new Vector3()).y > 0.32, 'leading ankle must clear sill');
});
test('both armours follow the new upper arm rotation at the wheel', () => {
  const { body, tick, seat, pedals } = fixture();
  for (let i = 0; i < 100; i++) tick();
  assert(!seat.transitioning);
  for (const [s, prefix] of [
    [1, ''],
    [-1, 'right_'],
  ]) {
    for (const share of [100, 92, 80, 55]) {
      const plate = body.getObjectByName(prefix + 'upper_part_' + share);
      const expected = new Quaternion().slerp(
        body.getObjectByName(prefix + 'upper').quaternion,
        share / 100,
      );
      assert(expected.angleTo(plate.quaternion) < 1e-5, 'plate ' + plate.name);
    }
    assert(
      body
        .getObjectByName(prefix + 'foot')
        .getWorldPosition(new Vector3())
        .distanceTo(pedals.foot(s).ankle) < 0.0005,
    );
  }
});
test('passenger side approach goes around the buggy before climbing in', () => {
  const { body, tick, seat } = fixture(-1.46, -0.35);
  let open = false;
  for (let i = 0; i < 390 && seat.transitioning; i++) {
    tick();
    const { x, z } = body.position;
    if (x > 1.16 && Math.abs(z) < 0.7) open = true;
    assert(open || Math.abs(x) >= 1.16 || Math.abs(z) > 1.92, 'crossed the cabin');
  }
  assert(open && !seat.transitioning);
});

test('approaching the buggy reuses the loaded clips after the model was consumed', async () => {
  const { approach } = await import('../scenes/north-road/buggy/approach.js');

  const car = new Group();
  const ctx = {
    body: new Group(),
    ground: () => 0,
    animations: [{ name: 'walk', tracks: [], duration: 1 }],
    models: {
      get() {
        throw Error('Model already consumed');
      },
    },
  };
  const move = approach(ctx, car, new Vector3(-1.8, 0, 0), new Quaternion());
  assert.equal(typeof move, 'function');
});

test('the thumbs follow the rim tangent, with both palms facing in at either lock', () => {
  const { body, tick, rim } = fixture();
  const normal = new Vector3(0, 0.27, -0.37).normalize();
  for (let i = 0; i < 90; i++) tick();
  for (const turn of [0, 0.84, -0.84]) {
    rim.quaternion.setFromAxisAngle(normal, turn);
    tick();
    for (const [s, prefix] of [
      [1, ''],
      [-1, 'right_'],
    ]) {
      const palm = body.getObjectByName(prefix + 'palm');
      const q = palm.getWorldQuaternion(new Quaternion());
      const dorsal = new Vector3(0, 1, 0).applyQuaternion(q);
      const radius = new Vector3(s, 0, 0).applyQuaternion(rim.quaternion);
      assert(dorsal.dot(radius) > 0.96, 'back of hand turned into the rim');
      const tangent = new Vector3(0, 0.37, 0.27).normalize().applyQuaternion(rim.quaternion);
      assert(
        new Vector3(0, 0, 1).applyQuaternion(q).dot(tangent) > 0.98,
        'thumb points away from rim tangent',
      );
    }
  }
});

test('standalone buggy assembly needs no knight or motion clips', () => {
  const seat = driver({}, new Group(), new Group(), null);
  assert(!seat.transitioning);
});
