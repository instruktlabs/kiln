import { MathUtils, Matrix4, Vector3 } from 'three';
// Hold sleeve fabric under the steel. Use the posed elbow and wrist, including
// the driver's IK. Keep the underlying skin, geometry and plate pivots intact.
export function underSteel(_body, coat, joints, hook) {
  const src = coat.original,
    { skinIndex, position } = src.geometry.attributes;
  const sides = ['', 'right_'].map((prefix) => ({
    ids: [],
    prefix,
    elbow: joints[prefix + 'fore'],
    wrist: joints[prefix + 'palm'],
  }));
  const skirt = [];
  for (let i = 0; i < position.count; i++) {
    const bone = src.skeleton.bones[skinIndex.getX(i)].name;
    for (const side of sides) if (bone.startsWith(side.prefix + 'fore')) side.ids.push(i * 3);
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
import { orient, reach } from '../buggy/driver.js';
// Put the suspension on the outside of the padded hip. Ease back onto the
// authored trajectory before the right hand takes the sword.
export function carrier(body) {
  const get = (n) => body.getObjectByName(n);
  const hook = get('hook'),
    half = get('hook_half'),
    upper = get('upper'),
    fore = get('fore'),
    palm = get('palm');
  const origin = hook.position.clone(),
    offset = new Vector3(),
    shoulder = new Vector3(),
    elbow = new Vector3(),
    wrist = new Vector3(),
    q = new Quaternion();
  const plates = [100, 92, 80, 55].map((share) => [get('upper_part_' + share), share / 100]);
  const pivot = new Vector3(),
    pole = new Vector3();
  return function fit(clip, time, blend = 1) {
    const t = carrierWeight(clip, time);
    offset.set(0.073, 0.003, 0.034).multiplyScalar(t);
    hook.position.copy(origin).add(offset);
    half.position.copy(hook.position);
    hook.updateMatrixWorld(true);
    half.updateMatrixWorld(true);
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
    pivot.set(0, -0.044, 0).applyMatrix4(hook.matrixWorld);
    restGrip(q, wrist, elbow, pivot, weight);
    pole.set(0.056, 0, 0).applyQuaternion(hook.parent.getWorldQuaternion(new Quaternion()));
    elbow.sub(shoulder).addScaledVector(pole, weight);
    reach(upper, fore, palm, wrist, elbow);
    orient(palm, q);
    for (const [bone, share] of plates) {
      bone.quaternion.identity().slerp(upper.quaternion, share);
      bone.updateMatrixWorld(true);
    }
    for (const name of ['upper', 'fore', 'palm']) {
      const h = get(name + '_half');
      h.quaternion.identity().slerp(get(name).quaternion, 0.5);
      h.updateMatrixWorld(true);
    }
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
