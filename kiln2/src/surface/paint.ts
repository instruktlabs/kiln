import { Vector3 } from 'three';
import type { Finish, Shape } from '../record/data.js';
import { boxLayout } from './layout.js';
import { type neighbours, openness } from './open.js';

type Sample = {
  x: number;
  y: number;
  z: number;
  along: number;
  across: number;
  share: number;
  up: number;
  back: number;
  edge: number;
  open: number;
};
type Painter = (p: Sample) => Finish & { height?: number };
export type Coat = (at: Sample, under: ReturnType<Painter>) => ReturnType<Painter>;
export function layer(base: Finish, coat: Coat) {
  const painter = painters.get(base);
  return paint((p) => coat(p, painter ? painter(p) : base), base);
}
const painters = new WeakMap<Finish, Painter>();
export function paint(color: string | Painter, finish: Omit<Finish, 'color'> = {}): Finish {
  for (const field of ['rough', 'metal', 'fuzz', 'seeThrough', 'coat'] as const) {
    const n = finish[field];
    if (n !== undefined && (!Number.isFinite(n) || n < 0 || n > 1))
      throw Error(field + ' must be between zero and one.');
  }
  if (typeof color === 'function') {
    const ink = Object.freeze({ ...finish, color: '#ffffff' });
    painters.set(ink, color);
    return ink;
  }
  if (!/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(color))
    throw Error('Choose a three or six digit paint colour.');
  return Object.freeze({ ...finish, color });
}
const byte = (s: string, i: number) =>
  Number.parseInt(s.length === 4 ? s[i] + s[i] : s.slice(i * 2 - 1, i * 2 + 1), 16);
// Six independent charts with a replicated boundary texel around every edge.
// Evaluate the paint on the local surface, before the part's world transform.
export function finishSurface(
  s: Shape,
  ink: Finish,
  nearby: () => ReturnType<typeof neighbours>,
): Finish {
  const painter = painters.get(ink);
  if (!painter) return ink;
  if (!s.box || s.positions.length !== 72)
    throw Error('This shape needs a surface layout before it can take a coat.');
  const trees = nearby();
  const size = 512,
    height = new Float32Array(size * size),
    orm = new Uint8Array(size * size * 3),
    normal = new Uint8Array(size * size * 3),
    tangents: number[] = [],
    rgb = new Uint8Array(size * size * 3),
    uv: number[] = [];
  const sample = { x: 0, y: 0, z: 0, along: 0, across: 0, share: 0, up: 0, back: 0, edge: 0, open: 1 };
  let rough: number | undefined,
    metal: number | undefined,
    shaded = false,
    variation = false,
    relief = false;
  const charts = boxLayout(s.positions, size);
  for (let f = 0; f < 6; f++) {
    const { left, right, top, bottom } = charts[f];
    const start = f * 12;
    const x0 = left + 2,
      x1 = right - 3,
      y0 = top + 2,
      y1 = bottom - 3;
    for (const y of [y0, y1]) for (const x of [x0, x1]) uv.push((x + 0.5) / size, (y + 0.5) / size);
    const p = s.positions;
    const point = (k: number, u: number, v: number) =>
      p[start + k] + (p[start + k + 3] - p[start + k]) * u + (p[start + k + 6] - p[start + k]) * v;
    const visible = openness(trees, new Vector3().fromArray(s.normals, start), point);
    const lengths = [3, 6].map((stride) =>
      Math.hypot(...[0, 1, 2].map((k) => p[start + k + stride] - p[start + k])),
    );
    for (let y = top; y < bottom; y++)
      for (let x = left; x < right; x++) {
        const u = Math.max(0, Math.min(1, (x - x0) / (x1 - x0))),
          v = Math.max(0, Math.min(1, (y - y0) / (y1 - y0)));
        sample.x = point(0, u, v);
        sample.y = point(1, u, v);
        sample.z = point(2, u, v);
        sample.up = s.normals[start + 1];
        sample.back = Number(s.normals[start + 2] < 0);
        sample.share = 1 - v;
        sample.along = sample.y;
        sample.across = sample.x;
        sample.edge = Math.min(Math.min(u, 1 - u) * lengths[0], Math.min(v, 1 - v) * lengths[1]);
        const open = visible(u, v);
        sample.open = open;
        const look = painter(sample);
        const offset = 3 * (x + y * size);
        if (!/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(look.color))
          throw Error('The paint function must return a colour at every sample.');
        for (let i = 1; i <= 3; i++) rgb[offset + i - 1] = byte(look.color, i);
        const r = look.rough ?? ink.rough ?? 0.74,
          m = look.metal ?? ink.metal ?? 0,
          z = look.height ?? 0;
        if (!(r >= 0 && r <= 1 && m >= 0 && m <= 1 && Number.isFinite(z)))
          throw Error('Use finite heights and roughness and metal between zero and one.');
        rough ??= r;
        metal ??= m;
        variation ||= r !== rough || m !== metal;
        orm[offset] = Math.round(open * 255);
        shaded ||= orm[offset] < 255;
        orm[offset + 1] = Math.round(r * 255);
        orm[offset + 2] = Math.round(m * 255);
        height[x + y * size] = z;
      }

    // Finite differences in metres, independent of chart aspect ratio.
    // Clamp each sample to its face before differentiating, including padding.
    const edge = (stride: number) => [0, 1, 2].map((i) => p[start + i + stride] - p[start + i]);
    const a = edge(3),
      b = edge(6),
      width = Math.hypot(...a),
      length = Math.hypot(...b);
    const sign =
      (a[1] * b[2] - a[2] * b[1]) * s.normals[start] +
      (a[2] * b[0] - a[0] * b[2]) * s.normals[start + 1] +
      (a[0] * b[1] - a[1] * b[0]) * s.normals[start + 2];
    for (let k = 0; k < 4; k++) tangents.push(...a.map((i) => i / width), Math.sign(sign));
    for (let y = top; y < bottom; y++)
      for (let x = left; x < right; x++) {
        const i = Math.max(x0, Math.min(x, x1)),
          j = Math.max(y0, Math.min(y, y1));
        const l = Math.max(x0, i - 1),
          r = Math.min(x1, i + 1),
          t = Math.max(y0, j - 1),
          d = Math.min(y1, j + 1);
        const dx = ((height[l + j * size] - height[r + j * size]) * (x1 - x0)) / ((r - l) * width);
        const dy = ((height[i + t * size] - height[i + d * size]) * (y1 - y0)) / ((d - t) * length);
        const inv = 127.5 / Math.sqrt(1 + dx * dx + dy * dy),
          o = 3 * (y * size + x);
        normal[o] = Math.round(127.5 + dx * inv);
        normal[o + 1] = Math.round(127.5 + dy * inv);
        normal[o + 2] = Math.round(127.5 + inv);
        relief ||= normal[o] !== 128 || normal[o + 1] !== 128;
      }
  }
  if (relief) s.tangents = tangents;
  s.uv = uv;
  variation ||= shaded;
  return {
    ...ink,
    ...(shaded ? { occlusion: true } : {}),
    color: '#ffffff',
    rough: variation ? 1 : (rough ?? 0.74),
    metal: variation ? 1 : (metal ?? 0),
    sheet: {
      size,
      rgb: Array.from(rgb),
      ...(relief ? { normal: Array.from(normal) } : {}),
      ...(variation ? { orm: Array.from(orm) } : {}),
    },
  };
}
