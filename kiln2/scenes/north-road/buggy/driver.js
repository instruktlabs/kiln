import { MathUtils as M, Quaternion as Q, Vector3 as V } from 'three';

import { approach as walkToCar } from './approach.js';
import { gripWheel } from './grip.js';
import { lap } from './lap.js';

const smooth = M.smoothstep;
const X = new V(1, 0, 0);
const world = (o) => o.getWorldPosition(new V());
const rotation = (o) => o.getWorldQuaternion(new Q());
export function orient(o, q) {
  o.quaternion.copy(rotation(o.parent).invert()).multiply(q);
  o.updateMatrixWorld(true);
}
function aim(o, next, to) {
  const start = world(o);
  const adjust = new Q().setFromUnitVectors(
    world(next).sub(start).normalize(),
    to.clone().sub(start).normalize(),
  );
  orient(o, adjust.multiply(rotation(o)));
}
export function reach(a, b, c, target, pole) {
  const start = world(a),
    joint = world(b),
    end = world(c);
  const l = start.distanceTo(joint),
    r = end.distanceTo(joint);
  const dir = target.clone().sub(start),
    d = M.clamp(dir.length(), Math.abs(l - r) + 0.0001, l + r - 0.0001);
  dir.normalize();
  const t = (d * d + l * l - r * r) / (2 * d);
  pole.addScaledVector(dir, -pole.dot(dir)).normalize();
  const elbow = start
    .clone()
    .addScaledVector(dir, t)
    .addScaledVector(pole, Math.sqrt(Math.max(0, l * l - t * t)));
  aim(a, b, elbow);
  aim(b, c, target);
}
export function driver(ctx, car, rim, pedals) {
  const hands = [gripWheel(ctx, -1), gripWheel(ctx, 1)];
  const outside = new V(),
    start = new V();
  let shape,
    approachPath,
    p = 0,
    inside = false,
    startQ = new Q();
  function begin(value) {
    inside = value;
    if (value) {
      start.copy(ctx.body?.position ?? car.position);
      startQ.copy(ctx.body?.quaternion ?? car.quaternion);
      approachPath = walkToCar(ctx, car, start, startQ);
    } else {
      // Prefer the driver side. At a tree, parapet or moat choose the
      // nearest clear footing around the vehicle before starting to step out.
      const choices = [
        [1.46, 0.29],
        [1.44, -0.62],
        [1.44, 1.28],
        [1.44, -1.37],
        [0.95, -2.1],
        [0.95, 2.1],
        [-1.46, 0.29],
        [-1.46, -1.28],
      ];
      for (const [x, z] of choices) {
        outside.set(x, 0, z).applyMatrix4(car.matrixWorld);
        const y = ctx.castle?.ground(outside.x, outside.z) ?? ctx.ground(outside.x, outside.z);
        if (Math.abs(y - outside.y) > 0.45) continue;
        outside.y = y;
        const resolved = ctx.castle?.resolve(car.position, outside.clone(), 0.34, 1.86);
        if (resolved && resolved.distanceTo(outside) > 0.05) continue;
        if (
          ctx.trees?.some(([tx, tz, s]) => Math.hypot(tx - outside.x, tz - outside.z) < 0.34 + 0.6 * s)
        )
          continue;
        break;
      }
      start.copy(outside);
      startQ.copy(car.quaternion).multiply(new Q().setFromAxisAngle(new V(0, 1, 0), 1.1));
    }
  }
  function pose(body, dt) {
    if (approachPath) {
      if (approachPath(body, dt)) return;
      approachPath = undefined;
    }
    p = M.clamp(p + ((inside ? 1 : -1) * dt) / 1.4, 0, 1);
    const get = (n) => body.getObjectByName(n),
      hips = get('hips');

    const settle = smooth(p, 0.33, 0.82),
      approach = smooth(p, 0, 0.32);
    const crouch = smooth(p, 0.25, 0.54),
      duck = smooth(p, 0.28, 0.53) * (1 - smooth(p, 0.71, 0.91));
    const where = (x, y, z) => new V(x, y, z).applyMatrix4(car.matrixWorld);
    body.position
      .copy(start)
      .lerp(where(1.03, 0, -0.065), smooth(p, 0, 0.38))
      .lerp(where(0.244, 0, -0.1), settle);
    body.quaternion.copy(startQ).slerp(car.quaternion, approach);
    hips.position.lerp(new V(0, 0.965, 0), approach);
    hips.position.y -= 0.45 * crouch + 0.058 * duck;
    hips.quaternion.slerp(new Q(), approach);
    get('waist').quaternion.slerp(new Q().setFromAxisAngle(X, 0.19 * duck), approach);
    get('chest').quaternion.slerp(new Q().setFromAxisAngle(X, 0.07 + 0.065 * duck), approach);
    const hook = get('hook');
    const belt = smooth(p, 0.26, 0.61);
    hook.position.set(0.258 + 0.03 * belt, 0.0635 - 0.03 * belt, 0.124 - 0.034 * belt);
    hook.quaternion.slerp(
      new Q().setFromAxisAngle(new V(0, 1, 0), -0.48).multiply(new Q().setFromAxisAngle(X, 1.955)),
      belt,
    );
    body.updateMatrixWorld(true);
    const brace = smooth(p, 0.17, 0.41);
    for (const s of [1, -1]) {
      const bone = (n) => get((s < 0 ? 'right_' : '') + n);
      const pole = (x, y, z) => new V(s * x, y, z).applyQuaternion(car.quaternion);
      const thigh = bone('thigh'),
        shin = bone('shin'),
        foot = bone('foot');
      // Lift each boot above the sill before sliding it forward under the dash.
      const leading = s < 0,
        leg = smooth(p, leading ? 0.22 : 0.5, leading ? 0.54 : 0.78);
      const plant = smooth(p, leading ? 0.5 : 0.72, leading ? 0.73 : 0.92);
      const pad = pedals.foot(s);
      const step = where(leading ? 0.86 : 1.12, 0.1, leading ? 0.04 : -0.04);
      step.y = (ctx.castle?.ground(step.x, step.z) ?? ctx.ground(step.x, step.z)) + 0.1;
      const boot = world(foot)
        .lerp(step, approach)
        .lerp(where(leading ? 0.13 : 0.32, 0.38, 0.18), leg)
        .lerp(pad.ankle, plant);
      boot.y += (leading ? 0.16 : 0.196) * Math.sin(leg * Math.PI);
      const fq = rotation(foot).slerp(car.quaternion, approach).slerp(pad.q, plant);
      if (approach > 0) {
        reach(thigh, shin, foot, boot, pole(leading ? 0.23 : 0.33, 0.81, 1));
        orient(foot, fq);
      }
      if (brace > 0) {
        const upper = bone('upper'),
          fore = bone('fore'),
          palm = bone('palm');
        const grip = leading ? smooth(p, 0.38, 0.625) : smooth(p, 0.57, 0.785);
        // Reach behind the rim first, then bring each open hand in from outside.
        const hand = hands[Number(s > 0)];
        hand.place(
          rim,
          brace,
          leading ? smooth(p, 0.68, 0.81) : smooth(p, 0.79, 0.92),
          leading ? 0.17 * (1 - smooth(p, 0.62, 0.7)) : 0,
        );
        const lift = world(hips).add(pole(0.314, leading ? 0.33 : 0.414, leading ? 0.247 : 0.195));
        const a = world(palm).lerp(lift, brace).lerp(hand.target, grip);
        const pq = rotation(palm).slerp(hand.rotation, brace);
        reach(upper, fore, palm, a, pole(M.lerp(0.81, s > 0 ? 0.48 : 0.31, grip), -1, -0.16));
        orient(palm, pq);
      }
    }
    // The standing clip includes cloth helpers and the sliding upper arm plates.
    // Recompute both after steering IK so all layers follow the same elbow.
    for (const prefix of ['', 'right_']) {
      for (const share of [100, 92, 80, 55])
        get(prefix + 'upper_part_' + share)
          .quaternion.identity()
          .slerp(get(prefix + 'upper').quaternion, share / 100);
      for (const name of ['upper', 'fore', 'palm', 'thigh', 'shin', 'foot']) {
        const half = get(prefix + name + '_half');
        half.quaternion.identity().slerp(get(prefix + name).quaternion, 0.5);
      }
    }
    for (const name of ['waist', 'chest'])
      get(name + '_half')
        .quaternion.identity()
        .slerp(get(name).quaternion, 0.5);
    get('hook_half').position.copy(hook.position);
    get('hook_half').quaternion.identity().slerp(hook.quaternion, 0.5);
    body.updateMatrixWorld(true);
  }

  function cloth(data) {
    const t = smooth(p, 0.2, 0.53);
    if (!t || !data?.cloak) return;
    // The long split skirts gather on the thighs when seated.
    shape ??= lap(ctx.body, data.coat);
    shape(smooth(p, 0.2, 0.334));
    data.coat.finish();
    const { P, finish } = data.cloak;
    for (let i = 0; i < P.count; i++) {
      const y = P.getY(i),
        z = P.getZ(i);
      const a = t * smooth(1.05 - y, 0, 0.16);
      P.setXYZ(
        i,
        M.lerp(P.getX(i), P.getX(i) * 0.6, a),
        M.lerp(y, Math.max(0.455, y), a),
        M.lerp(z, -0.086 - 0.24 * Math.max(0, y - 0.54) + 0.3 * Math.max(0, 0.45 - y), a),
      );
    }
    finish();
  }
  return {
    begin,
    pose,
    outside,
    cloth,
    get folds() {
      return p > 0.2;
    },
    get transitioning() {
      return inside ? p < 1 : p > 0;
    },
  };
}
