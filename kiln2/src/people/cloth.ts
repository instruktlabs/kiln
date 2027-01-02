import { Box3, BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';
import { type Point, vec } from '../forms/cover.js';
import { lerp as mix } from '../forms/curve.js';
import type { Field } from '../forms/field.js';
import { need } from '../need.js';
import { smoothstep } from '../surface/grain.js';
import { surface } from './surface.js';

interface Cut {
  open: Point[];
  off?: number;
  thick?: number;
  hem?: number;
  slit?: number | Point;
  lap?: number;
  belt?: [Point, Point];
}
export function garment(
  f: Field,
  { open, off = 0.005, thick = 0.003, hem = 0.012, slit, belt, lap = 0.02 }: Cut,
) {
  if (!f?.form || open.length < 2 || !(thick > 0 && off >= 0))
    throw Error('Give a form, openings and a positive cloth thickness.');
  const ports = open.map(vec),
    high = Math.max(...ports.map((p) => p.y)),
    low = Math.min(...ports.map((p) => p.y));
  const min = ports.length >= 4 ? Math.min(...ports.map((p) => p.x)) : f.bounds.min.x - 0.04,
    max = ports.length >= 4 ? Math.max(...ports.map((p) => p.x)) : f.bounds.max.x + 0.04;
  const span = high - low;
  if (!(span > 0.03 && max > min && span < 4 && max - min < 4))
    throw Error('Separate the openings on the form.');
  const hip = typeof slit === 'number' ? slit : slit ? vec(slit).y : low;
  const waist = belt ? vec(belt[0]).y : hip;
  const bounds = new Box3(
    new Vector3(min, low, f.bounds.min.z),
    new Vector3(max, Math.max(high, f.bounds.max.y), f.bounds.max.z),
  );
  if (bounds.max.z - bounds.min.z > 4) throw Error('Use a smaller form.');
  // Fit across both legs, letting the folds grow toward the free hem.
  let width = 0,
    depth = 0;
  if (hip > low) {
    for (let x = 0; x < Math.max(Math.abs(min), max); x += 0.003) {
      for (let z = -0.28; z < 0.28; z += 0.009) {
        if (f.sample(x, hip, z) >= 0) {
          width = Math.max(x, width);
          depth = Math.max(depth, Math.abs(z));
        }
      }
    }
  }
  const pad = off + thick;
  const g = surface(
    {
      form: true,
      bounds,
      sample(x, y, z) {
        const neck = high - y + Math.max(0, Math.hypot(x, z) - 0.078);
        const border = Math.min(x - min, max - x, y - low, neck);
        if (border < -0.018) return border;
        const angle = Math.atan2(x, z),
          fall = smoothstep(waist, low, y);
        const folds = fall * (0.007 * Math.sin(12 * angle + 0.9 * fall) + 0.003 * Math.cos(19 * angle));
        let d = f.sample(x, y, z);
        if (width > 0 && y < waist) {
          const a = width + 0.035 * fall,
            b = depth + 0.048 * fall;
          const skirt = (1 - Math.hypot(x / a, z / b)) * Math.min(a, b);
          d = Math.max(d, Math.min(skirt, waist - y - 0.03));
          if (z > 0 && y < hip)
            d = Math.min(d, Math.abs(x - lap * 0.5) + 0.001 - pad + 0.006 * smoothstep(low, hip, y));
        }
        const ripple =
          0.0015 * Math.sin(y * 220 + angle * 2) * smoothstep(waist - 0.04, waist + 0.01, y);
        return Math.min(border, d + pad + folds + ripple + 0.002 * (1 - smoothstep(0, hem, border)));
      },
    },
    0.011,
    [() => false, () => false, () => false],
  );
  const p = g.getAttribute('position'),
    index = need(g.index, 'clothing indices');
  // Remove planar end caps. Roll the open edges in by the fabric thickness.
  const out: number[] = [],
    edges = new Map<number, [number, number]>(),
    pos = Array.from(p.array);
  const rim = (a: number, b: number) => {
    if (!edges.delete(b * p.count + a)) edges.set(a * p.count + b, [a, b]);
  };
  const near = (a: number, b: number, c: number, axis: number, end: number) =>
    [a, b, c].every((i) => Math.abs(p.getComponent(i, axis) - end) < 0.002);
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i),
      b = index.getX(i + 1),
      c = index.getX(i + 2);
    if (
      near(a, b, c, 0, min) ||
      near(a, b, c, 0, max) ||
      near(a, b, c, 1, low) ||
      (near(a, b, c, 1, high) && Math.abs(p.getX(a)) < 0.08)
    )
      continue;
    out.push(a, b, c);
    rim(a, b);
    rim(b, c);
    rim(c, a);
  }
  const folds = new Map<number, number>();
  const inset = (i: number) => {
    const old = folds.get(i);
    if (old !== undefined) return old;
    const v = new Vector3().fromBufferAttribute(p, i),
      n = new Vector3().fromBufferAttribute(g.getAttribute('normal'), i);
    if (Math.min(v.x - min, max - v.x) < 0.004) n.x = 0;
    else n.y = 0;
    const j = pos.length / 3;
    pos.push(...v.addScaledVector(n.normalize(), -thick).toArray());
    folds.set(i, j);
    return j;
  };
  for (const [a, b] of edges.values()) out.push(b, a, inset(a), b, inset(a), inset(b));
  const ids = new Map<number, number>(),
    vertices: number[] = [];
  g.setIndex(
    out.map((i) => {
      if (!ids.has(i)) {
        ids.set(i, vertices.length / 3);
        vertices.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
      }
      return need(ids.get(i), 'cloth vertex');
    }),
  );
  g.deleteAttribute('normal');
  g.setAttribute('position', new Float32BufferAttribute(vertices, 3));
  g.computeVertexNormals();
  g.userData.flat = true;
  return g;
}
export type Drape = {
  long: number;
  wide: number;
  flare?: number;
  pleats?: number;
  cord?: { radius: number; sag: number };
};
export function drape(line: Point[], { long, wide, flare = 1.25, pleats = 5 }: Drape) {
  if (!(long > 0 && wide > 0 && flare > 0 && line.length > 1))
    throw Error('Use a neckline and positive length, width and flare.');
  const path = line.map(vec),
    back = path.reduce((a, b) => (a.z < b.z ? a : b));
  const pos: number[] = [],
    index: number[] = [];
  const nx = Math.max(25, Math.min(121, Math.round(10 * pleats) + 11)),
    ny = Math.min(120, Math.max(16, Math.round(long * 60) + 1));
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const u = i / (nx - 1),
        s = 1 - 2 * u,
        t = j / (ny - 1),
        a = u * (line.length - 1),
        k = Math.min(line.length - 2, Math.floor(a)),
        start = path[k].clone().lerp(path[k + 1], a - k);
      const join = smoothstep(0, 0.21, t),
        swing = Math.sin(u * pleats * 2 * Math.PI + t * 0.65);
      const v = new Vector3(
        back.x + s * wide * 0.5 * mix(0.86, flare, t),
        back.y + 0.025 * s * s * t,
        back.z - wide * (0.16 + 0.19 * t) + wide * 0.038 * swing,
      );
      const p = start.lerp(v, join);
      const collar = smoothstep(0.0, 0.07, t) * (1 - smoothstep(0.09, 0.28, t));
      p.z -= collar * wide * 0.105 * (1 - Math.abs(s) ** 4);
      p.y -= long * t;
      pos.push(...p.toArray());
      if (i && j) {
        const c = j * nx + i,
          b = c - 1,
          d = c - nx,
          a = d - 1;
        index.push(...((i + j) % 2 ? [a, b, d, d, b, c] : [a, b, c, a, c, d]));
      }
    }
  const g = new BufferGeometry();
  g.setIndex(index);
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  g.userData.flat = true;
  g.userData.grid = [nx, ny];
  return g;
}
