import { MathUtils as M, Quaternion as Q, Vector3 as V } from 'three';

const Z = new V(0, 0, 1),
  X = new V(1, 0, 0),
  column = new V(0, 0.27, -0.37).normalize();
const normal = (v) => v.clone().normalize();
const angle = (x, y) => Math.atan2(y, x);
// A point rotating about an axis must stay on a sphere around its neighbour.
// Two sinusoidal roots. Follow the open branch nearest the bind pose.
function hinge(p, axis, to, r) {
  const perpendicular = p.clone().addScaledVector(axis, -axis.dot(p));
  const a = perpendicular.dot(to),
    b = new V().crossVectors(axis, p).dot(to);
  const d = (p.lengthSq() + to.lengthSq() - r * r) * 0.5 - axis.dot(to) * axis.dot(p);
  const phi = angle(a, b),
    theta = Math.acos(M.clamp(d / Math.hypot(a, b), -1, 1));
  const wrap = (t) => Math.atan2(Math.sin(t), Math.cos(t));
  const l = wrap(phi + theta),
    h = wrap(phi - theta);
  return Math.abs(l) < Math.abs(h) ? l : h;
}

function corner(root, tag) {
  const get = (n) => root.getObjectByName(`${n}_${tag}`);
  const lower = get('lower'),
    upper = get('upper'),
    knuckle = get('knuckle'),
    tyre = get('one');
  const tie = get('tie'),
    shaft = get('shaft'),
    damper = get('damper'),
    spring = get('spring_damper');
  const s = Math.sign(lower.position.x),
    front = tag.includes('front');
  const high = new V(0.31 * s, 0.032, -0.142);
  const king = new V(-0.03 * s, 0.24, -0.012),
    arm = new V(-0.013 * s, 0.076, -0.128);
  const tieRest = new V(0.367 * s, 0.018, 0);
  const inner = tie.getWorldPosition(new V()),
    end = damper.position;
  const shock = shaft.getWorldPosition(new V()).sub(end);
  const w = {
    front,
    s,
    x: s * 0.755,
    z: front ? 1.15 : -1.15,
    travel: 0,
    spin: 0,
    load: 0,
    point: new V(),
    hub: new V(),
  };
  function solve(q, steer) {
    lower.quaternion.setFromAxisAngle(Z, q);
    const low = knuckle.position.clone().applyQuaternion(lower.quaternion).add(lower.position);
    const u = hinge(high, Z, low.clone().sub(upper.position), king.length());
    upper.quaternion.setFromAxisAngle(Z, u);
    const axis = high.clone().applyQuaternion(upper.quaternion).add(upper.position).sub(low).normalize();
    const k = new Q().setFromUnitVectors(normal(king), axis);
    const target = inner.clone().sub(low);
    if (front) target.x -= steer * 0.055;
    const turn = hinge(arm.clone().applyQuaternion(k), axis, target, tieRest.length());
    k.premultiply(new Q().setFromAxisAngle(axis, turn));
    const inv = lower.quaternion.clone().invert();
    knuckle.quaternion.copy(inv).multiply(k);
    tie.quaternion.setFromUnitVectors(
      normal(tieRest),
      arm.clone().applyQuaternion(k).sub(target).normalize(),
    );
    const direction = shaft.position
      .clone()
      .applyQuaternion(lower.quaternion)
      .add(lower.position)
      .sub(end);
    damper.quaternion.setFromUnitVectors(normal(shock), normal(direction));
    shaft.quaternion.copy(inv).multiply(damper.quaternion);
    spring.morphTargetInfluences[0] = (w.long - direction.length()) / (w.long - w.short);
    w.hub.copy(tyre.position).applyQuaternion(k).add(low);
    w.steer = X.clone().applyQuaternion(k);
    w.angle = Math.atan2(-w.steer.z, w.steer.x);
    return direction.length();
  }
  // Compression is the displacement of the wire end, measured from the
  // two actual morph shapes. Full lock needs a little extrapolation.
  const axis = normal(shock),
    v = new V();
  function springSeat(weight) {
    spring.morphTargetInfluences[0] = weight;
    let extent = 0;
    for (let i = 0; i < spring.geometry.attributes.position.count; i++) {
      extent = Math.max(extent, spring.getVertexPosition(i, v).dot(axis));
    }
    return extent + 0.054;
  }
  w.long = springSeat(0);
  w.short = springSeat(1);
  w.pose = (travel, steer, spin) => {
    let q = (s * travel) / 0.43;
    for (let i = 0; i < 4; i++) {
      solve(q, steer);
      const error = 0.36 + travel - w.hub.y;
      if (Math.abs(error) < 0.00001) break;
      q += (s * error) / 0.43;
    }
    tyre.quaternion.setFromAxisAngle(X, spin);
  };
  return w;
}
export function rig(scene) {
  const rack = scene.getObjectByName('rack_front'),
    rim = scene.getObjectByName('wheel_front_right');
  const wheels = ['front_right', 'front_left', 'rear_right', 'rear_left'].map((tag) =>
    corner(scene, tag),
  );
  function apply(steer) {
    rack.position.x = -0.055 * steer;
    rim.quaternion.setFromAxisAngle(column, 0.84 * steer);
    for (const w of wheels) w.pose(w.travel, steer, w.spin);
  }
  apply(0);
  return { apply, wheels, rim };
}
