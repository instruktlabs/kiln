import { Vector3 } from 'three';
export function canopy(g) {
  const { position: p, normal: n } = g.attributes;
  const a = new Vector3(),
    b = new Vector3();
  for (let i = 0; i < n.count; i++) {
    // Use the volume of the crown for the broad lobe. Keep a little of
    // each leaf's tilt for detail, including on the reverse-facing triangles.
    a.fromBufferAttribute(p, i);
    a.set(a.x * 0.21, 0.97 + 0.12 * (a.y - 6), a.z * 0.21).normalize();
    b.fromBufferAttribute(n, i);
    a.addScaledVector(b, 0.275).normalize();
    n.setXYZ(i, a.x, a.y, a.z);
  }
  n.needsUpdate = true;
}
export function frame(id) {
  const u = (id % 7) / 3 - 1,
    v = Math.floor(id / 7) / 3 - 1;
  const x = (u + v) / 2,
    z = (u - v) / 2;
  const direction = new Vector3(x, Math.max(0, 1 - Math.abs(x) - Math.abs(z)), z).normalize();
  const right = new Vector3(direction.z, 0, -direction.x).normalize();
  if (!right.lengthSq()) right.set(1, 0, 0);
  const up = new Vector3().crossVectors(direction, right);
  return { direction, right, up };
}
export function views(d) {
  const k = 3 / (Math.abs(d.x) + Math.max(d.y, 0) + Math.abs(d.z) || 1);
  const u = Math.min(6, Math.max(0, 3 + (d.x + d.z) * k)),
    v = Math.min(6, Math.max(0, 3 + (d.x - d.z) * k));
  const x = Math.min(5, Math.floor(u)),
    y = Math.min(5, Math.floor(v)),
    i = x + y * 7,
    a = u - x,
    b = v - y;
  return a + b <= 1
    ? [
        { id: i, weight: 1 - (a + b) },
        { id: i + 1, weight: a },
        { id: i + 7, weight: b },
      ]
    : [
        { id: i + 8, weight: a + b - 1 },
        { id: i + 7, weight: 1 - a },
        { id: i + 1, weight: 1 - b },
      ];
}

// Instance attributes arrive interpolated in the fragment shader. A tiny
// negative error at a multiple of seven used to sample the previous row.
export function tile(frameId) {
  const id = frameId.add(0.5).floor();
  const row = id.add(0.5).div(7).floor();
  return [id.sub(row.mul(7)), row];
}
