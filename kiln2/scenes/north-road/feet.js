import * as T from 'three';
import { bootSamples as joinedSoles } from './rider/feet.js';
// Use the bottom row of the actual boot, in the authored foot frame.
export function bootSamples(body, side) {
  if (body.getObjectByName('soles')?.isSkinnedMesh) return joinedSoles(body, side);
  const sole = body.getObjectByName(side ? 'right_sole' : 'left_sole');
  if (!sole) throw Error('Missing boot sole');
  const g = sole.geometry;
  g.computeBoundingBox();
  const { min, max } = g.boundingBox,
    p = g.attributes.position;
  const points = [0, 0.68, 1].map((f) => {
    const z = T.MathUtils.lerp(min.z, max.z, f),
      x = (min.x + max.x) / 2;
    let best = Infinity,
      index = -1;
    for (let i = 0; i < p.count; i++) {
      if (p.getY(i) > min.y + 0.002) continue;
      const error = (p.getZ(i) - z) ** 2 + 0.2 * (p.getX(i) - x) ** 2;
      if (error < best) {
        best = error;
        index = i;
      }
    }
    if (index < 0) throw Error('Sole has no contact surface');
    return index;
  });
  return { sole, points };
}
export function footing(body) {
  const V = T.Vector3;
  const feet = ['', 'right_'].map((prefix, s) => {
    const { sole, points } = bootSamples(body, s);
    const bone = body.getObjectByName(`${prefix}foot`);
    return {
      bone,
      sole,
      rest: bone.position.clone(),
      shift: new V(),
      points: points.map((v) => ({
        v,
        p: new V(),
        lock: null,
        last: null,
      })),
    };
  });
  const m = new T.Matrix4(),
    local = new V(),
    error = new V();
  function reset() {
    for (const f of feet) f.bone.position.copy(f.rest);
  }
  function fix(dt) {
    for (const f of feet) {
      const { bone, sole, points, shift } = f;
      let min = Infinity,
        speed = Infinity;
      for (const a of points) {
        sole.getVertexPosition(a.v, a.p).applyMatrix4(sole.matrixWorld);
        min = Math.min(min, a.p.y - body.position.y);
        if (a.last && a.p.y - body.position.y < 0.012)
          speed = Math.min(speed, Math.hypot(a.p.x - a.last.x, a.p.z - a.last.z) / dt);
        if (!a.last) a.last = new V();
        a.last.copy(a.p);
      }
      const up =
        Math.max(0, -min) +
        Math.max(0, 1 - Math.max(0, min) / 0.025) *
          T.MathUtils.smoothstep(speed === Infinity ? 0 : speed, 0.18, 1.7) *
          0.018;
      error.set(0, 0, 0);
      let active = 0;
      for (const a of points) {
        if (a.p.y - body.position.y + up > 0.005) {
          a.lock = null;
          continue;
        }
        if (a.lock) {
          error.x += a.lock.x - a.p.x;
          error.z += a.lock.z - a.p.z;
          active++;
        }
      }
      shift.y = 0;
      if (active) shift.copy(error).divideScalar(active).clampLength(0, 0.06);
      else shift.multiplyScalar(Math.exp(-dt * 35));
      for (const a of points)
        if (!a.lock && a.p.y - body.position.y + up <= 0.005) a.lock = a.p.clone().add(shift);
      shift.y = up;
      m.copy(bone.parent.matrixWorld).invert();
      bone.position.copy(local.setFromMatrixPosition(bone.matrixWorld).add(shift).applyMatrix4(m));
      bone.updateMatrixWorld(true);
    }
  }
  return { reset, fix };
}
