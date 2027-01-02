import { CatmullRomCurve3, MathUtils, Quaternion, Vector3 } from 'three';

// The interaction radius covers both sides. Walk round an end of the car
// instead of passing through the passenger seat on the way to the opening.
export function approach(ctx, car, start, heading) {
  const from = car.worldToLocal(start.clone());
  if (from.x > 1.15 && Math.abs(from.z) < 0.48 && from.x < 1.72) return;
  const yAt = (v) => ctx.castle?.ground(v.x, v.z) ?? ctx.ground(v.x, v.z);
  const point = (x, z) => {
    const v = car.localToWorld(new Vector3(x, 0, z));
    v.y = yAt(v);
    return v;
  };
  const sign = Math.sign(from.z) || 1;
  const path = [start.clone()];
  if (from.x < 1.18) {
    const z = sign * 2.25;
    if (Math.abs(from.z) < 1.98) path.push(point(-1.45, z));
    path.push(point(1.46, z));
  }
  path.push(point(1.46, 0));
  const curve = new CatmullRomCurve3(path),
    length = curve.getLength(),
    initial = heading.clone();
  const walk = ctx.animations?.find((c) => c.name === 'walk');
  const tracks = walk?.tracks.flatMap((track) => {
    const [name, channel] = track.name.split('.');
    const bone = ctx.body.getObjectByName(name);
    if (!bone || (channel !== 'quaternion' && track.name !== 'hips.position')) return [];
    return [{ value: bone[channel], read: track.createInterpolant() }];
  });
  const q = new Quaternion(),
    v = new Vector3();
  let distance = 0;
  return (body, dt) => {
    distance = Math.min(length, distance + 1.45 * dt);
    const u = distance / length,
      dir = curve.getTangentAt(u);
    const blend =
      MathUtils.smoothstep(distance, 0, 0.3) * MathUtils.smoothstep(length - distance, 0, 0.34);
    curve.getPointAt(u, body.position);
    body.position.y = yAt(body.position);
    const yaw = Math.atan2(dir.x, dir.z);
    q.setFromAxisAngle(v.set(0, 1, 0), yaw);
    body.quaternion
      .copy(initial)
      .slerp(q, MathUtils.smoothstep(distance, 0, 0.34))
      .slerp(car.quaternion, 1 - MathUtils.smoothstep(length - distance, 0, 0.49));
    if (tracks) {
      const phase = (distance / 1.431) % 1;
      for (const { value, read } of tracks) {
        const pose = read.evaluate(phase * walk.duration);
        if (value.isQuaternion) value.slerp(q.fromArray(pose), blend);
        else {
          v.fromArray(pose);
          v.z -= phase * 1.431;
          value.lerp(v, blend);
        }
      }
    }
    body.updateMatrixWorld(true);
    if (distance < length) return true;
    start.copy(body.position);
    heading.copy(body.quaternion);
    return false;
  };
}
