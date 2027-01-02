// What a surface looks like, as a plain function of a place on it.
const hex = (s) =>
  [1, 3, 5].map((i) => {
    const b = Number.parseInt(s.slice(i, i + 2), 16) / 255;
    return b <= 0.04045 ? b / 12.92 : ((b + 0.055) / 1.055) ** 2.4;
  });
const known = new Map();
export const linear = (c) => {
  if (Array.isArray(c)) return c;
  if (!known.has(c)) known.set(c, hex(c));
  return known.get(c);
};
export const step = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** Between two numbers or two colours. */
export const mix = (a, b, t) => {
  const k = Math.min(1, Math.max(0, t));
  if (typeof a === 'number') return a + (b - a) * k;
  const [p, q] = [linear(a), linear(b)];
  return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k];
};
/** paint('#8a6a45', { rough, metal }) or paint((at) => ({ color, rough, metal, fuzz, height })). */
export const paint = (look, more = {}) => ({
  isLook: true,
  look:
    typeof look === 'function'
      ? look
      : () => ({ color: linear(look), rough: more.rough ?? 0.8, metal: more.metal ?? 0 }),
});
const h3 = (x, y, z) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/** How far from the line between two scattered cells: 0 on the line, up to 1 in the middle of a cell. */
export const cells3 = (x, y, z) => {
  const X = Math.floor(x),
    Y = Math.floor(y),
    Z = Math.floor(z);
  let a = 9,
    b = 9;
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++)
      for (let k = -1; k <= 1; k++) {
        let h = Math.imul(X + i, 374761393) ^ Math.imul(Y + j, 668265263) ^ Math.imul(Z + k, 1274126177);
        h = Math.imul(h ^ (h >>> 13), 1274126177);
        h ^= h >>> 16;
        const p = X + i + (h & 1023) / 1024 - x,
          q = Y + j + ((h >>> 10) & 1023) / 1024 - y,
          r = Z + k + ((h >>> 20) & 1023) / 1024 - z,
          d = p * p + q * q + r * r;
        if (d < a) {
          b = a;
          a = d;
        } else if (d < b) b = d;
      }
  return Math.min(1, 1.6 * (Math.sqrt(b) - Math.sqrt(a)));
};
export const noise3 = (x, y, z) => {
  const X = Math.floor(x),
    Y = Math.floor(y),
    Z = Math.floor(z),
    a = x - X,
    b = y - Y,
    c = z - Z,
    u = a * a * (3 - 2 * a),
    v = b * b * (3 - 2 * b),
    w = c * c * (3 - 2 * c);
  const l = (p, q, t) => p + (q - p) * t;
  return l(
    l(l(h3(X, Y, Z), h3(X + 1, Y, Z), u), l(h3(X, Y + 1, Z), h3(X + 1, Y + 1, Z), u), v),
    l(l(h3(X, Y, Z + 1), h3(X + 1, Y, Z + 1), u), l(h3(X, Y + 1, Z + 1), h3(X + 1, Y + 1, Z + 1), u), v),
    w,
  );
};
