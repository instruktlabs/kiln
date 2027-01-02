import { MathUtils as M, Vector3 as V } from 'three';

// Cross-sections normal to the shins' rest axis break down as soon as a
// thigh comes level. Roll each front panel up over its own moving thigh.
export function lap(body, coat) {
  const bind = coat.original.geometry.attributes.position;
  const legs = ['right_', ''].map((prefix) => ({
    hip: body.getObjectByName(prefix + 'thigh'),
    knee: body.getObjectByName(prefix + 'shin'),
    start: new V(),
    axis: new V(),
    up: new V(),
  }));
  const seams = [];
  for (let i = 0; i < bind.count; i++) {
    const x = bind.getX(i),
      h = 0.96 - bind.getY(i),
      z = bind.getZ(i) + 0.016;
    if (h < -0.08) continue;
    const depth = z > 0 ? Math.max(z, 0.15 * (1 - M.smoothstep(Math.abs(x), 0.045, 0.16))) : z;
    const angle = Math.atan2(x / 0.225, depth / 0.162),
      side = Math.sin(angle),
      front = Math.cos(angle);
    const flare = M.smoothstep(h, 0, 0.24);
    const w = M.smoothstep(h, -0.08, -0.012);
    const fold = 0.006 * Math.sin(17 * angle + 3 * h) * flare;
    const length = Math.max(0, h) * 0.89;
    seams.push({
      i,
      w,
      length,
      leg: Number(side > 0),
      mix: M.smoothstep(side, -0.27, 0.27),
      panel: M.smoothstep(front, -0.21, 0.49),
      radius: (0.157 + fold) * M.smoothstep(Math.abs(front), 0, 0.6),
      base: (0.254 + 0.013 * flare + fold) * side,
      reach: M.smoothstep(Math.abs(side), 0.02, 0.56),
      low: -Math.min(h, 0.08) + fold,
      depth: (0.142 + fold) * front,
    });
  }
  return (strength) => {
    for (const { hip, knee, start, axis, up } of legs) {
      body.worldToLocal(hip.getWorldPosition(start));
      body.worldToLocal(knee.getWorldPosition(axis));
      axis.sub(start).normalize();
      up.set(0, axis.z, -axis.y).normalize();
    }
    const C = coat.P;
    const [r, l] = legs;
    for (const { i, w, length, leg, mix, panel, radius, base, reach, low, depth } of seams) {
      const { start, axis } = legs[leg];
      const x = base + length * axis.x * reach;
      const y =
        start.y +
        M.lerp(
          low,
          M.lerp(r.axis.y, l.axis.y, mix) * length + M.lerp(r.up.y, l.up.y, mix) * radius,
          panel,
        );
      const z = M.lerp(
        depth,
        M.lerp(r.axis.z, l.axis.z, mix) * length + M.lerp(r.up.z, l.up.z, mix) * radius,
        panel,
      );
      const a = strength * w;
      C.setXYZ(i, M.lerp(C.getX(i), x, a), M.lerp(C.getY(i), y, a), M.lerp(C.getZ(i), z, a));
    }
  };
}
