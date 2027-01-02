import { MathUtils } from 'three';

// Reconstruct the lower coat from its tailored outline. Fit horizontal
// cross-sections to both moving thighs, allowing the hem to rise on a long step.
function envelope(a, b) {
  const band = 0.032,
    t = Math.max(0, 1 - Math.abs(a - b) / band);
  return Math.max(a, b) + band * 0.25 * t * t;
}
export function coatPanels(coat, J, body) {
  const p = coat.original.geometry.attributes.position;
  const lower = [];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    if (y >= 1.043) continue;
    const f = MathUtils.smoothstep(1.043 - y, 0, 0.105);
    // The centre gusset folds back toward the crotch in the bind pose.
    // Measure its width against the tangent at the front of the tunic.
    const depth = z + 0.016,
      front = 0.15 * (1 - MathUtils.smoothstep(Math.abs(x), 0.04, 0.16));
    const a = Math.atan2(x / 0.225, (depth > 0 ? Math.max(depth, front) : depth) / 0.162);
    lower.push({
      i: 3 * i,
      y,
      f,
      dx: Math.sin(a),
      dz: Math.cos(a),
      excess: MathUtils.clamp(Math.hypot(x / 0.225, (z + 0.016) / 0.162) - 1, -0.65, 0.09),
    });
  }
  const q = body.getObjectByName('hips').quaternion;
  return (out) => {
    const yaw = Math.atan2(2 * (q.x * q.z + q.y * q.w), 1 - 2 * (q.x * q.x + q.y * q.y)),
      c = Math.cos(yaw),
      s = Math.sin(yaw);
    const hip = J.hips,
      legs = [J.thigh, J.right_thigh],
      knees = [J.shin, J.right_shin];
    for (const { i, y, f, dx, dz, excess } of lower) {
      const side = dx * c + dz * s,
        front = dz * c - dx * s,
        h = 0.96 - y;
      const hem = MathUtils.smoothstep(h, -0.055, 0.28);
      let lift = 0;
      for (let j = 0; j < 2; j++) {
        const k = knees[j],
          l = legs[j],
          advance = (k.z - l.z) * front + (k.x - l.x) * side;
        lift = Math.max(
          lift,
          Math.max(0, advance - 0.14) * 0.59 * hem * (0.84 + 0.16 * dx * (j ? -1 : 1)),
        );
      }
      const Y = hip.y - h + lift;
      const slack = excess * 0.019;
      const X = 0.206 + 0.049 * hem + slack,
        Z = 0.15 + 0.042 * hem + slack;
      // A single continuous polar section round the hip. The horizontal
      // support distance of a thigh circle along a ray is its projected
      // centre plus its radius. This also covers the grazing side of
      // the leading leg without jumping from a front to a back panel.
      const x0 = X * dx,
        z0 = Z * dz,
        base = Math.sqrt(x0 * x0 + z0 * z0);
      const nx = x0 / base,
        nz = z0 / base;
      let extent = base;
      for (let j = 0; j < 2; j++) {
        const k = knees[j],
          l = legs[j],
          t = MathUtils.clamp((Y - l.y) / Math.min(-0.001, k.y - l.y), 0, 1);
        const cx = l.x + (k.x - l.x) * t - hip.x,
          cz = l.z + (k.z - l.z) * t - hip.z;
        const lx = cx * c - cz * s,
          lz = cx * s + cz * c;
        const r = 0.137 - 0.043 * t + Math.min(0.07, Math.abs(k.z - l.z) * 0.19);
        extent = envelope(extent, lx * nx + lz * nz + r);
      }
      extent += slack;
      const x1 = nx * extent,
        z1 = nz * extent;
      out[i] = MathUtils.lerp(out[i], hip.x + c * x1 + s * z1, f);
      out[i + 1] = MathUtils.lerp(out[i + 1], Y, f);
      out[i + 2] = MathUtils.lerp(out[i + 2], hip.z + c * z1 - s * x1, f);
    }
  };
}
