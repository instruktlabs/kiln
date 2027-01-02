import * as T from 'three';
// Contact anchors for the real boot soles (lab/spots.mjs finds heel, ball, toe).
import { bindMotion } from './stride.js';
export function footing(body, animations) {
  const move = bindMotion(body, animations);
  const sole = body.getObjectByName('soles');
  const V = T.Vector3;
  const feet = ['', 'right_'].map((prefix, s) => {
    const bone = body.getObjectByName(prefix + 'foot');
    return {
      bone,
      rest: bone.position.clone(),
      shift: new V(),
      points: (s ? [856, 841, 836] : [386, 371, 366]).map((v) => ({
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
  function fix(dt, name, time, phase, layers) {
    move(name, time, phase, layers, dt);
    for (const f of feet) {
      const { bone, points, shift } = f;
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
          T.MathUtils.smoothstep(speed === Infinity ? 0 : speed, 0.14, 1.14) *
          0.028;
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

export function bootSamples(body, side) {
  return { sole: body.getObjectByName('soles'), points: side ? [856, 841, 836] : [386, 371, 366] };
}
