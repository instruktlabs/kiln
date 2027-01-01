import { Vector3 } from 'three';
import type { Shape } from '../record/data.js';

type Patch = {
  w: number;
  h: number;
  vertices: number[][];
  point: (axis: number, u: number, v: number) => number;
  normal: (u: number, v: number) => Vector3;
  edge: (u: number, v: number) => number;
};
export function patches(s: Shape): Patch[] {
  const p = s.positions;
  if (s.box && p.length === 72)
    return Array.from({ length: 6 }, (_, i) => {
      const start = 12 * i;
      const length = (delta: number) =>
        Math.hypot(...[0, 1, 2].map((k) => p[start + k + delta] - p[start + k]));
      const w = length(3),
        h = length(6);
      const n = new Vector3().fromArray(s.normals, start);
      return {
        w,
        h,
        vertices: [0, 1, 2, 3].map((j) => [4 * i + j, j % 2, j >> 1]),
        point: (k, u, v) =>
          p[start + k] + (p[start + k + 3] - p[start + k]) * u + (p[start + k + 6] - p[start + k]) * v,
        normal: () => n,
        edge: (u, v) => Math.min(Math.min(u, 1 - u) * w, Math.min(v, 1 - v) * h),
      };
    });
  if (s.rod) {
    const r = s.rod,
      h = p[1] * 2,
      count = (p.length / 3 - 4) / 6;
    if (!(Number.isInteger(count) && count >= 3 && h > 0)) throw Error('Unexpected rod topology.');
    const side: Patch = {
      w: 2 * Math.PI * r,
      h,
      vertices: Array.from({ length: 2 * (count + 1) }, (_, i) => [
        i,
        (i % (count + 1)) / count,
        Number(i > count),
      ]),
      point: (k, u, v) =>
        k === 1 ? h * (0.5 - v) : r * (k === 0 ? Math.sin(2 * Math.PI * u) : Math.cos(2 * Math.PI * u)),
      normal: (u) => new Vector3(Math.sin(2 * Math.PI * u), 0, Math.cos(2 * Math.PI * u)),
      edge: (_, v) => h * Math.min(v, 1 - v),
    };
    const caps = [1, -1].map((sign, i): Patch => {
      const n = new Vector3(0, sign, 0);
      const first = 2 * (count + 1) + i * (2 * count + 1);
      return {
        w: 2 * r,
        h: 2 * r,
        vertices: Array.from({ length: 2 * count + 1 }, (_, j) => {
          const id = first + j;
          return [id, 0.5 + p[id * 3] / (2 * r), 0.5 + p[id * 3 + 2] / (2 * r)];
        }),
        point: (k, u, v) => (k === 1 ? sign * h * 0.5 : 2 * r * ((k === 0 ? u : v) - 0.5)),
        normal: () => n,
        edge: (u, v) => r * Math.max(0, 1 - 2 * Math.hypot(u - 0.5, v - 0.5)),
      };
    });
    return [side, ...caps];
  }
  if (s.ball) {
    const r = s.ball,
      map = new Map<number, number>();
    // Lambert equal-area discs meet at the equator. Only split the rim.
    for (let i = 0; i < s.indices.length; i += 3) {
      const ids = s.indices.slice(i, i + 3);
      if (ids.every((j) => p[j * 3 + 1] >= -r * 1e-6)) continue;
      ids.forEach((j, k) => {
        if (Math.abs(p[j * 3 + 1]) > r * 1e-6) return;
        if (!map.has(j)) {
          map.set(j, p.length / 3);
          p.push(...p.slice(3 * j, 3 * j + 3));
          s.normals.push(...s.normals.slice(3 * j, 3 * j + 3));
        }
        s.indices[i + k] = map.get(j) ?? j;
      });
    }
    const lower = new Set(map.values());
    const discs = [1, -1].map((sign): Patch => {
      const w = 2 * Math.SQRT2 * r;
      function point(k: number, u: number, v: number) {
        const a = (u - 0.5) * w,
          b = (v - 0.5) * w,
          t = (a * a + b * b) / (4 * r * r);
        if (k === 1) return sign * r * (1 - 2 * t);
        return (k === 0 ? a : b) * Math.sqrt(Math.max(0, 1 - t));
      }
      return {
        w,
        h: w,
        vertices: [],
        point,
        normal: (u, v) => new Vector3(point(0, u, v), point(1, u, v), point(2, u, v)).normalize(),
        edge: () => Math.PI * r,
      };
    });
    for (let i = 0; i < p.length / 3; i++) {
      const y = p[i * 3 + 1],
        down = y < -r * 1e-6 || lower.has(i);
      const factor = 1 / (2 * r * Math.sqrt(1 + Math.abs(y) / r));
      discs[Number(down)].vertices.push([i, 0.5 + p[3 * i] * factor, 0.5 + p[3 * i + 2] * factor]);
    }
    return discs;
  }
  throw Error('This shape needs a surface layout before it can take a coat.');
}

export function tangentFrame(p: Patch, u: number, v: number, n: Vector3) {
  const d = 0.00001;
  const derivative = (du: number, dv: number) =>
    new Vector3().fromArray(
      [0, 1, 2].map((k) => (p.point(k, u + du, v + dv) - p.point(k, u - du, v - dv)) / (2 * d)),
    );
  const t = derivative(d, 0);
  t.addScaledVector(n, -n.dot(t)).normalize();
  return [t.x, t.y, t.z, Math.sign(new Vector3().crossVectors(n, t).dot(derivative(0, d)))];
}
