import { MathUtils as M, Matrix4, Quaternion as Q, Vector3 as V } from 'three';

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
export function driver(ctx, car, rim, gate, pedals) {
  const outside = new V(),
    start = new V();
  let p = 0,
    inside = false,
    startQ = new Q();
  function begin(value) {
    inside = value;
    if (value) {
      start.copy(ctx.body?.position ?? car.position);
      startQ.copy(ctx.body?.quaternion ?? car.quaternion);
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
    p = M.clamp(p + ((inside ? 1 : -1) * dt) / 1.4, 0, 1);
    const get = (n) => body.getObjectByName(n),
      hips = get('hips');

    gate.rotation.y = 1.84 * smooth(p, 0, 0.28) * (1 - smooth(p, 0.79, 1));
    const settle = smooth(p, 0.36, 0.82),
      approach = smooth(p, 0, 0.32);
    const crouch = smooth(p, 0.26, 0.65),
      duck = smooth(p, 0.28, 0.53) * (1 - smooth(p, 0.62, 0.91));
    const where = (x, y, z) => new V(x, y, z).applyMatrix4(car.matrixWorld);
    body.position
      .copy(start)
      .lerp(where(1.11, 0, 0.06), approach)
      .lerp(where(0.244, 0, -0.1), settle);
    body.quaternion.copy(startQ).slerp(car.quaternion, approach);
    hips.position.lerp(new V(0, 0.965, 0), approach);
    hips.position.y += -0.45 * crouch;
    hips.quaternion.slerp(new Q(), approach);
    get('waist').quaternion.slerp(new Q().setFromAxisAngle(X, 0.44 * duck), approach);
    get('chest').quaternion.slerp(new Q().setFromAxisAngle(X, 0.07 + 0.21 * duck), approach);
    const hook = get('hook');
    const belt = smooth(p, 0.26, 0.61);
    hook.position.set(0.185 + 0.088 * belt, 0.0605 - 0.027 * belt, 0.09);
    hook.quaternion.slerp(new Q().setFromAxisAngle(X, 1.955), belt);
    body.updateMatrixWorld(true);
    const grip = smooth(p, 0.48, 0.99);
    for (const s of [1, -1]) {
      const bone = (n) => get((s < 0 ? 'right_' : '') + n);
      const pole = (x, y, z) => new V(s * x, y, z).applyQuaternion(car.quaternion);
      const thigh = bone('thigh'),
        shin = bone('shin'),
        foot = bone('foot');
      const leg = smooth(p, s > 0 ? 0.46 : 0.24, s > 0 ? 0.84 : 0.65);
      const pad = pedals.foot(s);
      const boot = world(foot).lerp(pad.ankle, leg);
      boot.y += 0.21 * Math.sin(leg * Math.PI);
      const fq = rotation(foot).slerp(pad.q, leg);
      if (leg > 0) {
        reach(thigh, shin, foot, boot, pole(0.17, 1, 0.48));
        orient(foot, fq);
      }
      if (grip > 0) {
        const upper = bone('upper'),
          fore = bone('fore'),
          palm = bone('palm');
        const centre = rim.localToWorld(new V(s * 0.165, 0, 0));
        const forward = new V(-s * 0.16, 0.18, 1).normalize().applyQuaternion(car.quaternion);
        const wrist = centre
          .clone()
          .addScaledVector(forward, -0.086)
          .addScaledVector(pole(0.025, 0, 0), 1);
        const a = world(palm).lerp(wrist, grip);
        const pq = rotation(palm);
        const x = forward.multiplyScalar(s),
          z = new V(0, 0.81, 0.59).applyQuaternion(rotation(rim));
        const y = new V().crossVectors(z, x).normalize();
        z.crossVectors(x, y).normalize();
        pq.slerp(new Q().setFromRotationMatrix(new Matrix4().makeBasis(x, y, z)), grip);
        reach(upper, fore, palm, a, pole(s > 0 ? -0.14 : 0.1, -1, -0.16));
        orient(palm, pq);
      }
    }
    // The garment's midpoint helpers are baked into the standing animation.
    // Recompute them after IK so the sleeve bends at the new elbow.
    for (const prefix of ['', 'right_']) {
      for (const name of ['upper', 'fore', 'palm', 'thigh', 'shin', 'foot']) {
        const half = get(`${prefix + name}_half`);
        half.quaternion.identity().slerp(get(prefix + name).quaternion, 0.5);
      }
    }
    get('hook_half').position.copy(hook.position);
    get('hook_half').quaternion.identity().slerp(hook.quaternion, 0.5);
    body.updateMatrixWorld(true);
  }
  function cloth(data) {
    const t = smooth(p, 0.34, 0.94);
    if (!t || !data?.cloak) return;
    // The long split skirts gather on the thighs when seated.
    const coat = data.coat,
      C = coat.P,
      bind = coat.original.geometry.attributes.position;
    for (let i = 0; i < C.count; i++) {
      const hem = smooth(0.993 - bind.getY(i), 0, 0.13);
      if (!hem) continue;
      const x = C.getX(i),
        y = C.getY(i),
        z = C.getZ(i);
      const a = t * hem;
      const fold = 0.013 * Math.sin(25 * x + 12 * z);
      const front = smooth(z, 0.05, 0.25);
      C.setXYZ(
        i,
        M.lerp(x, M.clamp(x * 0.84, -0.192, 0.192), a),
        M.lerp(y, M.clamp(y, 0.446 + 0.155 * front + fold, 0.58 + 0.09 * front + fold), a),
        M.lerp(z, M.clamp(z, -0.087, 0.383), a),
      );
    }
    coat.finish();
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
      return p > 0.34;
    },
    get transitioning() {
      return inside ? p < 1 : p > 0;
    },
  };
}
