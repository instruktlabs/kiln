// Small helpers every step shares. Plain arrays [x, y, z]; only + - * / sqrt and a few sines, all repeatable.
export const add = (a: number[], b: number[], k = 1) => [
  a[0] + b[0] * k,
  a[1] + b[1] * k,
  a[2] + b[2] * k,
];
export const sub = (a: number[], b: number[]) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: number[], k: number) => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: number[], b: number[]) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const len = (a: number[]) => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: number[]) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
export const rad = (d: number) => (d * Math.PI) / 180;
/** What is left of `a` once its share along the unit vector `n` is taken out, as a unit vector. */
export const square = (a: number[], n: number[]) => {
  const q = add(a, n, -dot(a, n));
  return len(q) > 1e-6 ? unit(q) : unit(cross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
};
/** Seeded numbers: some(0.9, 1.1). */
export function random(seed = 1) {
  let s = Math.imul(seed + 1, 0x9e3779b1) | 0;
  const next = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return (from = 0, to = 1) => from + (to - from) * next();
}
const h3 = (x: number, y: number, z: number) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export const hash3 = h3;
/** Plates and the cracks between them: 0 in a crack, 1 in the middle of a plate. */
export function cells(x: number, y: number, z: number) {
  const X = Math.floor(x),
    Y = Math.floor(y),
    Z = Math.floor(z);
  let a = 9,
    b = 9;
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++)
      for (let k = -1; k <= 1; k++) {
        const p = X + i,
          q = Y + j,
          r = Z + k;
        const dx = p + h3(p, q, r) - x,
          dy = q + h3(p + 71, q, r) - y,
          dz = r + h3(p, q + 37, r + 11) - z;
        const d = dx * dx + dy * dy + dz * dz;
        if (d < a) {
          b = a;
          a = d;
        } else if (d < b) b = d;
      }
  return Math.min(1, (Math.sqrt(b) - Math.sqrt(a)) * 1.6);
}
/** A curve through places with a thickness: what a strand is made of. */
export class Line {
  /** rows: [x, y, z, r] in order */
  readonly s: number[];
  readonly long: number;
  constructor(readonly rows: number[][]) {
    this.s = [0];
    for (let i = 1; i < rows.length; i++) this.s.push(this.s[i - 1] + len(sub(rows[i], rows[i - 1])));
    this.long = this.s[this.s.length - 1];
  }
  /** The place `s` metres along: where, how thick, and which way it runs. Goes straight on past both ends. */
  at(s: number) {
    const { rows, s: S } = this;
    let i = 1;
    if (s > 0) {
      let lo = 1,
        hi = S.length - 1;
      while (lo < hi) {
        const m = (lo + hi) >> 1;
        if (S[m] < s) lo = m + 1;
        else hi = m;
      }
      i = lo;
    }
    const a = rows[i - 1],
      b = rows[i],
      t = (s - S[i - 1]) / (S[i] - S[i - 1] || 1),
      c = clamp(t, 0, 1);
    return {
      p: [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)],
      r: lerp(a[3], b[3], c),
      i: i - 1 + c,
    };
  }
  way(s: number, over = 0.03) {
    const e = Math.max(over, this.long * 0.01);
    return unit(sub(this.at(Math.min(this.long, s + e)).p, this.at(Math.max(0, s - e)).p));
  }
  /** The nearest place on the curve to a point. */
  nearest(x: number, y: number, z: number) {
    const { rows, s: S } = this;
    let best = Infinity,
      at = 0,
      r = 0;
    for (let i = 1; i < rows.length; i++) {
      const a = rows[i - 1],
        b = rows[i];
      const dx = b[0] - a[0],
        dy = b[1] - a[1],
        dz = b[2] - a[2],
        qx = x - a[0],
        qy = y - a[1],
        qz = z - a[2];
      const t = clamp((qx * dx + qy * dy + qz * dz) / (dx * dx + dy * dy + dz * dz || 1), 0, 1);
      const d = (qx - dx * t) ** 2 + (qy - dy * t) ** 2 + (qz - dz * t) ** 2;
      if (d < best) {
        best = d;
        at = S[i - 1] + (S[i] - S[i - 1]) * t;
        r = a[3] + (b[3] - a[3]) * t;
      }
    }
    return { d: Math.sqrt(best), s: at, r };
  }
}
/** A smooth curve through [x, y, z, r] places, in steps of about `every` metres. `waver` lets it wander between them. */
export function smooth(
  places: number[][],
  {
    every = 0.1,
    waver = 0,
    seed = 1,
    before,
  }: { every?: number; waver?: number; seed?: number; before?: number[] | undefined } = {},
) {
  const some = random(seed),
    rows = [places[0].slice()];
  const P = (i: number) => {
    if (i < 0) return before ?? places[0].map((v, k) => (k < 3 ? 2 * v - places[1][k] : v));
    if (i >= places.length)
      return places[places.length - 1].map((v, k) => (k < 3 ? 2 * v - places[places.length - 2][k] : v));
    return places[i];
  };
  for (let i = 0; i + 1 < places.length; i++) {
    const [a, b, c, d] = [P(i - 1), P(i), P(i + 1), P(i + 2)];
    const span = len(sub(c, b)),
      n = Math.max(1, Math.round(span / every));
    const k0 = Math.sqrt(len(sub(b, a))) || 1e-3,
      k1 = Math.sqrt(span) || 1e-3,
      k2 = Math.sqrt(len(sub(d, c))) || 1e-3;
    const way = unit(sub(c, b)),
      u = square([some(-1), some(-1), some(-1)], way),
      v = cross(way, u);
    const [w1, w2, w3, w4] = [some(-1), some(-1), some(-0.6, 0.6), some(-0.6, 0.6)];
    for (let j = 1; j <= n; j++) {
      const t = j / n,
        out = [];
      for (let k = 0; k < 3; k++) {
        const m1 = ((b[k] - a[k]) / k0 - (c[k] - a[k]) / (k0 + k1) + (c[k] - b[k]) / k1) * k1;
        const m2 = ((c[k] - b[k]) / k1 - (d[k] - b[k]) / (k1 + k2) + (d[k] - c[k]) / k2) * k1;
        out.push(
          b[k] * (1 + t * t * (2 * t - 3)) +
            c[k] * t * t * (3 - 2 * t) +
            m1 * t * (1 - t) ** 2 -
            m2 * t * t * (1 - t),
        );
      }
      const s1 = Math.sin(Math.PI * t) * waver * span,
        s2 = Math.sin(2 * Math.PI * t) * waver * span;
      const q = add(add(out, u, w1 * s1 + w3 * s2), v, w2 * s1 + w4 * s2);
      rows.push([...q, lerp(b[3], c[3], t)]);
    }
  }
  return new Line(rows);
}

const f = (a: number) => a * a * (3 - 2 * a),
  l = lerp;
export const noise3 = (x: number, y: number, z: number) => {
  const X = Math.floor(x),
    Y = Math.floor(y),
    Z = Math.floor(z),
    u = f(x - X),
    v = f(y - Y),
    w = f(z - Z);
  return l(
    l(l(h3(X, Y, Z), h3(X + 1, Y, Z), u), l(h3(X, Y + 1, Z), h3(X + 1, Y + 1, Z), u), v),
    l(l(h3(X, Y, Z + 1), h3(X + 1, Y, Z + 1), u), l(h3(X, Y + 1, Z + 1), h3(X + 1, Y + 1, Z + 1), u), v),
    w,
  );
};
