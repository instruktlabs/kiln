// For every point of the skin: how much of the sky it sees (1 free, 0 hidden), and how the surface bends there (above 0 a ridge, below 0 a hollow).
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
/** others: geometry that shades too, such as the eyes: [{ positions, indices }], same units. */
export function openness(
  { positions: P, normals: N, indices: I },
  others = [],
  { rays = 32, reach = 60, log = console.log } = {},
) {
  const t0 = performance.now(),
    n = P.length / 3,
    all = [P, ...others.map((o) => o.positions)],
    idx = [...I];
  let base = n;
  const pos = new Float32Array(all.reduce((s, a) => s + a.length, 0));
  let at = 0;
  for (const a of all) {
    pos.set(a, at);
    at += a.length;
  }
  for (const o of others) {
    for (const v of o.indices) idx.push(base + v);
    base += o.positions.length / 3;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(new THREE.BufferAttribute(Uint32Array.from(idx), 1));
  const tree = new MeshBVH(g),
    ray = new THREE.Ray(),
    open = new Float32Array(n);
  const dirs = Array.from({ length: rays }, (_, i) => {
    const r = Math.sqrt((i + 0.5) / rays),
      a = i * Math.PI * (3 - Math.sqrt(5));
    return [r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - r * r)];
  });
  for (let i = 0; i < n; i++) {
    const nx = N[i * 3],
      ny = N[i * 3 + 1],
      nz = N[i * 3 + 2],
      a = Math.abs(nx) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    let tx = a[1] * nz - a[2] * ny,
      ty = a[2] * nx - a[0] * nz,
      tz = a[0] * ny - a[1] * nx;
    const l = Math.hypot(tx, ty, tz);
    tx /= l;
    ty /= l;
    tz /= l;
    const bx = ny * tz - nz * ty,
      by = nz * tx - nx * tz,
      bz = nx * ty - ny * tx,
      s = (((i * 2654435761) >>> 0) / 4294967296) * 6.283,
      c = Math.cos(s),
      d = Math.sin(s);
    let dark = 0;
    ray.origin.set(P[i * 3] + nx * 0.12, P[i * 3 + 1] + ny * 0.12, P[i * 3 + 2] + nz * 0.12);
    for (const q of dirs) {
      const x = q[0] * c - q[1] * d,
        y = q[0] * d + q[1] * c;
      ray.direction.set(
        tx * x + bx * y + nx * q[2],
        ty * x + by * y + ny * q[2],
        tz * x + bz * y + nz * q[2],
      );
      const hit = tree.raycastFirst(ray, THREE.DoubleSide, 0, reach);
      if (hit) dark += 1 - (0.55 * hit.distance) / reach;
    }
    open[i] = 1 - dark / rays;
  }
  // neighbours even out the few rays; the bend comes from how the normals of neighbours lean away
  const sum = open.slice(),
    cnt = new Float32Array(n).fill(1),
    bend = new Float32Array(n),
    w = new Float32Array(n);
  for (let t = 0; t < I.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = I[t + k],
        b = I[t + ((k + 1) % 3)];
      sum[a] += open[b];
      sum[b] += open[a];
      cnt[a]++;
      cnt[b]++;
      const dx = P[b * 3] - P[a * 3],
        dy = P[b * 3 + 1] - P[a * 3 + 1],
        dz = P[b * 3 + 2] - P[a * 3 + 2],
        d2 = dx * dx + dy * dy + dz * dz || 1,
        v =
          ((N[b * 3] - N[a * 3]) * dx +
            (N[b * 3 + 1] - N[a * 3 + 1]) * dy +
            (N[b * 3 + 2] - N[a * 3 + 2]) * dz) /
          d2;
      bend[a] += v;
      bend[b] += v;
      w[a]++;
      w[b]++;
    }
  for (let i = 0; i < n; i++) {
    open[i] = sum[i] / cnt[i];
    bend[i] /= w[i] || 1;
  }
  log(`openness: ${n} points, ${n * rays} rays, ${Math.round(performance.now() - t0)} ms`);
  return { open, bend };
}
