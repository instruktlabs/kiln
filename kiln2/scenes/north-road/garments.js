import { MathUtils, Matrix4, Vector3 } from 'three';
// Hold sleeve fabric under the steel. Use the posed elbow and wrist, including
// the driver's IK. Keep the underlying skin, geometry and plate pivots intact.
export function underSteel(_body, coat, joints, hook) {
  const src = coat.original,
    { skinIndex, position } = src.geometry.attributes;
  const sides = ['', 'right_'].map((prefix) => ({
    ids: [],
    prefix,
    elbow: joints[`${prefix}fore`],
    wrist: joints[`${prefix}palm`],
  }));
  const skirt = [];
  for (let i = 0; i < position.count; i++) {
    const bone = src.skeleton.bones[skinIndex.getX(i)].name;
    for (const side of sides) if (bone.startsWith(`${side.prefix}fore`)) side.ids.push(i * 3);
    if (/hips|thigh|waist/.test(bone)) skirt.push(i * 3);
  }
  const v = new Vector3(),
    axis = new Vector3(),
    inv = new Matrix4();
  return (out) => {
    for (const { ids, elbow, wrist } of sides) {
      axis.subVectors(wrist, elbow).normalize();
      for (const i of ids) {
        v.fromArray(out, i).sub(elbow);
        const u = axis.dot(v);
        if (u < 0.036 || u > 0.27) continue;
        v.addScaledVector(axis, -u);
        const d = v.length();
        const radius = 0.052 - 0.017 * MathUtils.smoothstep(u, 0.088, 0.235);
        if (d <= radius || d === 0) continue;
        const t = MathUtils.smoothstep(u, 0.012, 0.09) * (1 - MathUtils.smoothstep(u, 0.238, 0.27));
        v.multiplyScalar(t * (radius / d - 1));
        out[i] += v.x;
        out[i + 1] += v.y;
        out[i + 2] += v.z;
      }
    }
    // Compress the gambeson under the hanging scabbard, with a smooth
    // transition to the untouched folds outside the width of the carrier.
    inv.copy(hook).invert();
    for (const i of skirt) {
      v.fromArray(out, i).applyMatrix4(inv);
      if (v.x < -0.055 || v.y < -0.64 || v.y > 0.26 || Math.abs(v.z) > 0.102) continue;
      const radius = 0.034 - 0.012 * MathUtils.smoothstep(v.y, 0.015, 0.075);
      const t =
        (1 - MathUtils.smoothstep(Math.abs(v.z), 0.031, 0.095)) *
        MathUtils.smoothstep(v.y, -0.64, -0.41) *
        (1 - MathUtils.smoothstep(v.y, 0.2, 0.26));
      const dx = Math.min(0, -radius - v.x) * t;
      out[i] += hook.elements[0] * dx;
      out[i + 1] += hook.elements[1] * dx;
      out[i + 2] += hook.elements[2] * dx;
    }
  };
}

import { Quaternion } from 'three';
import { orient, reach } from './buggy/driver.js';
// Put the suspension on the outside of the padded hip. Ease back onto the
// authored trajectory before the right hand takes the sword.
export function carrier(body) {
  const clearance = armClearance(body);
  const get = (n) => body.getObjectByName(n);
  const hook = get('hook'),
    upper = get('upper'),
    fore = get('fore'),
    palm = get('palm');
  const origin = hook.position.clone(),
    offset = new Vector3(),
    shoulder = new Vector3(),
    elbow = new Vector3(),
    wrist = new Vector3(),
    q = new Quaternion();
  const pivot = new Vector3(),
    pole = new Vector3();
  return function fit(clip, time, blend = 1) {
    clearance();
    const t = carrierWeight(clip, time);
    offset.set(0.048, 0.003, 0.039).multiplyScalar(t);
    hook.position.copy(origin).add(offset);
    hook.updateMatrixWorld(true);
    if (
      (clip === 'to arms' && time > 1.1) ||
      (clip === 'sheathe' && time < 1.9) ||
      t === 0 ||
      !['stand', 'to arms', 'sheathe'].includes(clip)
    )
      return;
    offset.applyQuaternion(hook.parent.getWorldQuaternion(q));
    upper.getWorldPosition(shoulder);
    fore.getWorldPosition(elbow);
    palm.getWorldQuaternion(q);
    palm.getWorldPosition(wrist).addScaledVector(offset, blend);
    const weight =
      blend *
      (clip === 'stand'
        ? 1
        : clip === 'to arms'
          ? 1 - MathUtils.smoothstep(time, 0, 0.91)
          : MathUtils.smoothstep(time, 2, 2.9));
    pivot.set(0.025, -0.044, 0.008).applyMatrix4(hook.matrixWorld);
    wrist.lerp(
      pivot
        .clone()
        .add(
          new Vector3(0.035, 0.074, -0.032).applyQuaternion(
            hook.parent.getWorldQuaternion(new Quaternion()),
          ),
        ),
      weight,
    );
    restGrip(q, wrist, elbow, pivot, weight);
    pole.set(0.056, 0, 0).applyQuaternion(hook.parent.getWorldQuaternion(new Quaternion()));
    elbow.sub(shoulder).addScaledVector(pole, weight);
    reach(upper, fore, palm, wrist, elbow);
    orient(palm, q);
  };
}

export function carrierWeight(clip, time) {
  // Return to the belt after drawing and approach the blade before sheathing.
  if (clip === 'to arms')
    return 1 - MathUtils.smoothstep(time, 0.06, 1.03) + MathUtils.smoothstep(time, 1.18, 2.15);
  if (clip === 'sheathe')
    return 1 - MathUtils.smoothstep(time, 0.87, 1.84) + MathUtils.smoothstep(time, 1.93, 2.87);
  return 1;
}

// Flex about the closed fingers. Turning the hand about the wrist instead
// would pull the knuckles off the scabbard as the elbow comes forward.
export function restGrip(hand, wrist, elbow, contact, weight) {
  if (!weight) return;
  const along = new Vector3(1, 0, 0).applyQuaternion(hand);
  const lower = wrist.clone().sub(elbow).normalize();
  const turn = new Quaternion().setFromUnitVectors(along, lower);
  turn.slerp(new Quaternion(), 1 - 0.57 * weight);
  wrist.sub(contact).applyQuaternion(turn).add(contact);
  hand.premultiply(turn);
}

// Guide high reaches in the chest frame. Preserve the posed wrist and the
// hand's orientation, so a two-handed weapon does not move with the elbow.
function armClearance(body) {
  const chest = body.getObjectByName('chest'),
    q = new Quaternion();
  const shoulder = new Vector3(),
    elbow = new Vector3(),
    wrist = new Vector3(),
    pole = new Vector3(),
    local = new Vector3();
  const arms = ['', 'right_'].map((s, i) => ({
    a: body.getObjectByName(s + 'upper'),
    b: body.getObjectByName(s + 'fore'),
    c: body.getObjectByName(s + 'palm'),
    side: i ? -1 : 1,
  }));
  return () => {
    for (const { a, b, c, side } of arms) {
      a.getWorldPosition(shoulder);
      b.getWorldPosition(elbow);
      c.getWorldPosition(wrist);
      local.copy(wrist).sub(shoulder);
      const height = local.dot(pole.setFromMatrixColumn(chest.matrixWorld, 1).normalize());
      const w = MathUtils.smoothstep(height, -0.26, -0.06);
      if (!w) continue;
      c.getWorldQuaternion(q);
      pole.set(side * 0.75, -0.84, 1.2).transformDirection(chest.matrixWorld);
      elbow.sub(shoulder).normalize().lerp(pole, w);
      reach(a, b, c, wrist, elbow);
      orient(c, q);
    }
  };
}
