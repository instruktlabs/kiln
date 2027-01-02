import assert from 'node:assert/strict';
import test from 'node:test';
import { Group, Line3, Vector3 } from 'three';
import { driver } from '../scenes/north-road/buggy/driver.js';

test('the first step leaves room for the gate to open before crossing its arc', () => {
  const car = new Group(),
    body = new Group(),
    gate = new Group();
  car.add(gate);
  gate.position.set(0.556, 0.676, -0.36);
  body.position.set(1.46, 0, 0);
  // Only the first 0.3 seconds are exercised, before leg and hand IK begin.
  for (const name of ['hips', 'waist', 'chest', 'hook', 'foot', 'right_foot']) {
    const joint = new Group();
    joint.name = name;
    body.add(joint);
  }
  const seat = driver({ body }, car, null, gate, {
    foot: () => ({ ankle: new Vector3(), q: car.quaternion }),
  });
  seat.begin(true);
  const point = new Vector3(),
    closest = new Vector3();
  for (let i = 0; i < 9; i++) {
    seat.pose(body, 1 / 30);
    const line = new Line3(
      gate.localToWorld(new Vector3(0, 0.048, -0.005)),
      gate.localToWorld(new Vector3(-0.006, 0.048, 0.865)),
    );
    // A 20 cm radius at thigh height around the driver's centre.
    point.copy(body.position);
    point.y = 0.724;
    const clearance = line.closestPointToPoint(point, true, closest).distanceTo(point) - 0.2 - 0.014;
    assert(clearance > 0.002, `step ${i + 1} clearance ${clearance} m`);
  }
  assert(gate.rotation.y > 1.5);
});
