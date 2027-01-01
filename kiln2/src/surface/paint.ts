import type { Finish, Shape } from '../record/data.js';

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
};
type Painter = (p: Sample) => Finish;
const painters = new WeakMap<Finish, Painter>();
export function paint(color: string | Painter, finish: Omit<Finish, 'color'> = {}): Finish {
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
export function finishSurface(s: Shape, ink: Finish): Finish {
  const painter = painters.get(ink);
  if (!painter) return ink;
  if (!s.box || s.positions.length !== 72)
    throw Error('This shape needs a surface layout before it can take a coat.');
  const size = 512,
    rgb = new Uint8Array(size * size * 3),
    uv: number[] = [];
  const sample = { x: 0, y: 0, z: 0, along: 0, across: 0, share: 0, up: 0, back: 0, edge: 0 };
  let rough = ink.rough,
    metal = ink.metal;
  for (let f = 0; f < 6; f++) {
    const left = Math.floor(((f % 3) * size) / 3),
      right = Math.floor((((f % 3) + 1) * size) / 3),
      top = f >= 3 ? 256 : 0;
    const start = f * 12;
    const x0 = left + 2,
      x1 = right - 3,
      y0 = top + 2,
      y1 = top + 253;
    for (const y of [y0, y1]) for (const x of [x0, x1]) uv.push((x + 0.5) / size, (y + 0.5) / size);
    const p = s.positions;
    const point = (k: number, u: number, v: number) =>
      p[start + k] + (p[start + k + 3] - p[start + k]) * u + (p[start + k + 6] - p[start + k]) * v;
    for (let y = top; y < top + 256; y++)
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
        sample.edge = Math.min(u, v, 1 - u, 1 - v);
        const look = painter(sample);
        const offset = 3 * (x + y * size);
        if (!/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(look.color))
          throw Error('The paint function must return a colour at every sample.');
        for (let i = 1; i <= 3; i++) rgb[offset + i - 1] = byte(look.color, i);
        rough ??= look.rough;
        metal ??= look.metal;
      }
  }
  s.uv = uv;
  return {
    color: '#ffffff',
    rough: rough ?? 0.74,
    metal: metal ?? 0,
    sheet: { size, rgb: Array.from(rgb) },
  };
}
