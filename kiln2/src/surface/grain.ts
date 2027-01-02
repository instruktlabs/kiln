import { cells, clamp, lerp } from '../forms/curve.js';
export function smoothstep(a: number, b: number, x: number) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
export const rgb = (s: string) => {
  if (!/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(s))
    throw Error('Choose a three or six digit paint colour.');
  return [0, 1, 2].map((i) => {
    const v = parseInt(s.length === 4 ? s[i + 1] + s[i + 1] : s.slice(2 * i + 1, 2 * i + 3), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
};
export const srgb = (v: number) =>
  Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055));
export function mix(a: string | number, b: string | number, t: number) {
  const u = clamp(t, 0, 1);
  if (typeof a === 'number' && typeof b === 'number') return lerp(a, b, u);
  if (typeof a !== 'string' || typeof b !== 'string') throw Error('Mix two colours or two numbers.');
  const start = rgb(a),
    end = rgb(b);
  return (
    '#' +
    start
      .map((v, i) =>
        srgb(lerp(v, end[i], u))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}
type Scale = number | number[];
export function grainTools(p: { x: number; y: number; z: number }) {
  const sample = (size: Scale, f: typeof grain) => {
    const [a, b, c] = typeof size === 'number' ? [size, size, size] : size;
    if (!(a > 0 && b > 0 && c > 0)) throw Error('Use positive noise dimensions.');
    return f(p.x / a + 531, p.y / b + 500, p.z / c + 500);
  };
  return {
    noise: (size: Scale) => sample(size, grain),
    cells: (size: Scale) => sample(size, cells),
    cracks: (round: number, along: number, layer = 0) =>
      cracks({ x: p.x + 10, y: p.y + 9, z: p.z + 9 }, round, along, round, layer),
  };
}
/** Smooth noise without the boxy look of plain value noise: 0 to 1, middle 0.5. */
export function grain(x: number, y: number, z: number) {
  const i = Math.floor(x),
    j = Math.floor(y),
    k = Math.floor(z);
  x -= i;
  y -= j;
  z -= k;
  const u = x * x * x * (x * (x * 6 - 15) + 10),
    v = y * y * y * (y * (y * 6 - 15) + 10),
    w = z * z * z * (z * (z * 6 - 15) + 10);
  const a = corner(i, j, k, x, y, z),
    b = corner(i + 1, j, k, x - 1, y, z),
    c = corner(i, j + 1, k, x, y - 1, z),
    d = corner(i + 1, j + 1, k, x - 1, y - 1, z);
  const e = corner(i, j, k + 1, x, y, z - 1),
    f = corner(i + 1, j, k + 1, x - 1, y, z - 1),
    g = corner(i, j + 1, k + 1, x, y - 1, z - 1),
    h = corner(i + 1, j + 1, k + 1, x - 1, y - 1, z - 1);
  const p = a + (b - a) * u,
    q = c + (d - c) * u,
    r = e + (f - e) * u,
    s = g + (h - g) * u,
    m = p + (q - p) * v,
    n = r + (s - r) * v;
  return 0.5 + 0.52 * (m + (n - m) * w);
}
const corner = (i: number, j: number, k: number, x: number, y: number, z: number) => {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  const u = h & 8 ? y : x,
    v = h & 4 ? z : h & 8 ? x : y;
  return (h & 1 ? -u : u) + (h & 2 ? -v : v);
};
/** Many long cracks that split and join, so many to the metre along x, y and z: [metres to the nearest one, which side of it, 0 or 1]. Even in width, however much the net is stretched. */
export function cracks(
  p: { x: number; y: number; z: number },
  a: number,
  b: number,
  c: number,
  layer = 0,
) {
  const X = p.x * a + layer * 37.7,
    Y = p.y * b + layer * 11.3,
    Z = p.z * c,
    e = 0.02;
  const n = grain(X, Y, Z),
    gx = ((grain(X + e, Y, Z) - n) / e) * a,
    gy = ((grain(X, Y + e, Z) - n) / e) * b,
    gz = ((grain(X, Y, Z + e) - n) / e) * c;
  return [
    Math.abs(n - 0.5) / Math.max(1e-6, Math.sqrt(gx * gx + gy * gy + gz * gz) + 0.06 * a),
    n > 0.5 ? 1 : 0,
  ];
}
