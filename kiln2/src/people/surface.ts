import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';
import type { Field } from '../forms/field.js';
import type { Segment } from './anatomy.js';

// Surface nets use one vertex per crossed cell. Work in narrow slabs and
// skip blocks entirely outside the body. Fingers use the same welded grid.
export function surface(f: Field, step: number, fine?: Array<(x: number) => boolean>) {
  const box = f.bounds.clone().expandByScalar(step * 2),
    origin = box.min;
  const grid = (lo: number, hi: number, fine: (v: number) => boolean) => {
    const a = [lo];
    while (a[a.length - 1] < hi) {
      const v = a[a.length - 1];
      a.push(v + (fine(v) ? step / 3 : step));
    }
    return a;
  };
  const X = grid(origin.x, box.max.x, fine?.[0] ?? ((v) => Math.abs(v) > 0.735)),
    Y = grid(origin.y, box.max.y, fine?.[1] ?? ((v) => v > 1.32 && v < 1.48)),
    Z = grid(origin.z, box.max.z, fine?.[2] ?? ((v) => Math.abs(v) < 0.09));
  const nx = X.length,
    ny = Y.length,
    nz = Z.length;
  const plane = nx * ny;
  const g = new BufferGeometry(),
    pos: number[] = [],
    idx: number[] = [];
  const samples = new Float32Array(nx * ny * nz).fill(-1),
    ids = new Int32Array(samples.length).fill(-1);
  const axis = [1, nx, plane];
  const offsets = [0, 1, nx, nx + 1, plane, plane + 1, plane + nx, plane + nx + 1];
  const edges: number[][] = [];
  for (let a = 0; a < 8; a++)
    for (let j = 0; j < 3; j++) if (!(a & (1 << j))) edges.push([a, a + (1 << j), j]);
  const block = 5;
  for (let z = 0; z < nz; z += block)
    for (let y = 0; y < ny; y += block)
      for (let x = 0; x < nx; x += block) {
        const center = (block - 1) * 0.5;
        const d = f.sample(
          X[Math.min(nx - 1, x + center)],
          Y[Math.min(ny - 1, y + center)],
          Z[Math.min(nz - 1, z + center)],
        );
        if (d < -step * block) continue;
        for (let k = z; k < Math.min(z + block, nz); k++)
          for (let j = y; j < Math.min(y + block, ny); j++)
            for (let i = x; i < Math.min(x + block, nx); i++) {
              samples[k * plane + j * nx + i] = f.sample(X[i], Y[j], Z[k]);
            }
      }
  const values = new Float64Array(8);
  for (let z = 0; z < nz - 1; z++)
    for (let y = 0; y < ny - 1; y++)
      for (let x = 0; x < nx - 1; x++) {
        const id = z * plane + y * nx + x;
        let mask = 0;
        for (let i = 0; i < 8; i++) {
          const s = samples[id + offsets[i]];
          values[i] = s;
          if (s >= 0) mask |= 1 << i;
        }
        if (!mask || mask === 255) continue;
        let n = 0,
          px = 0,
          py = 0,
          pz = 0;
        for (const [a, b, k] of edges) {
          if (values[a] >= 0 === values[b] >= 0) continue;
          const t = Math.min(0.9999, Math.max(0.0001, values[a] / (values[a] - values[b])));
          px += (a & 1) + (k === 0 ? t : 0);
          py += ((a >> 1) & 1) + (k === 1 ? t : 0);
          pz += (a >> 2) + (k === 2 ? t : 0);
          n++;
        }
        const a = pos.length / 3;
        ids[id] = a;
        pos.push(
          X[x] + ((X[x + 1] - X[x]) * px) / n,
          Y[y] + ((Y[y + 1] - Y[y]) * py) / n,
          Z[z] + ((Z[z + 1] - Z[z]) * pz) / n,
        );
        for (let k = 0; k < 3; k++) {
          if (values[0] >= 0 === values[1 << k] >= 0) continue;
          const u = axis[(k + 1) % 3],
            v = axis[(k + 2) % 3];
          const b = ids[id - u],
            c = ids[id - u - v],
            d = ids[id - v];
          if (b < 0 || c < 0 || d < 0) throw Error('Incomplete body surface.');
          if (values[0] >= 0) idx.push(a, b, c, a, c, d);
          else idx.push(a, d, c, a, c, b);
        }
      }
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function bind(g: BufferGeometry, links: Segment[]) {
  const p = g.getAttribute('position'),
    joints: number[] = [],
    weights: number[] = [];
  const axes = links.map((b) => ({
    a: b.start,
    axis: new Vector3().subVectors(b.end, b.start).normalize(),
    length: b.long,
  }));
  const delta = new Vector3(),
    pt = new Vector3();
  for (let i = 0; i < p.count; i++) {
    pt.fromBufferAttribute(p, i);
    const ids = [0, 0, 0, 0],
      d = [Infinity, Infinity, Infinity, Infinity];
    for (const [j, { a, axis, length }] of axes.entries()) {
      delta.subVectors(pt, a);
      const t = Math.min(length, Math.max(0, delta.dot(axis)));
      const dist = delta.addScaledVector(axis, -t).lengthSq();
      let k = 3;
      if (dist >= d[k]) continue;
      while (k && d[k - 1] > dist) {
        ids[k] = ids[k - 1];
        d[k] = d[k - 1];
        k--;
      }
      ids[k] = j;
      d[k] = dist;
    }
    const falloff = Math.max(0.000012, d[0] * 0.52);
    const w = d.map((v) => Math.exp((d[0] - v) / falloff));
    const total = w.reduce((a, b) => a + b, 0);
    joints.push(...ids.map((v, k) => (w[k] / total < 1e-6 ? 0 : v)));
    const sum = w.reduce((a, b) => a + (b / total < 1e-6 ? 0 : b), 0);
    // Every multiple of 2^-24 in [0, 1] survives float32 storage.
    // Round cumulative boundaries so the four intervals still fill one unit.
    const ticks = 2 ** 24;
    let prefix = 0;
    let previous = 0;
    for (const value of w) {
      if (value / total >= 1e-6) prefix += value;
      const end = Math.round((prefix / sum) * ticks);
      weights.push((end - previous) / ticks);
      previous = end;
    }
  }
  return { joints, weights };
}
