// cover(hull, { from, to, off, thick }, look): cloth or mail all the way round a hull, from one share of its line to another. It bends with the skin below.
// It is made as one half and its mirror, so both halves share their stretch of the sheet of pictures.
import { add, cross, dot, len, sub, Thing, unit } from './base.mjs';
import { Hull } from './steel.mjs';
export class Cover extends Thing {
  constructor(shape, o, look) {
    super('cover');
    for (const k of Object.keys(o))
      if (!['from', 'to', 'off', 'thick', 'size', 'deep'].includes(k))
        throw new Error(`cover takes from, to, off, thick, size and deep, not "${k}"`);
    if (!(shape instanceof Hull)) throw new Error('cover: takes the hull it lies on first');
    if (!look?.isLook) throw new Error('cover: needs a look last');
    Object.assign(this, { shape, o: { from: 0, to: 1, off: 0, size: 0.015, deep: 0.022, ...o }, look });
  }
}
export const cover = (shape, o, look) => new Cover(shape, o, look);
export function layCover({ o }, shape) {
  const { long } = shape.line,
    T = o.thick,
    share = (v, a) => (typeof v === 'function' ? v(a) : v),
    e = 5e-4,
    off = (s, a) =>
      typeof o.off === 'function'
        ? o.off({ share: s / long, round: a, away: shape.radius(s, a), y: shape.at(s, a)[1] })
        : o.off;
  const cols = Math.round((Math.PI * shape.radius(long * 0.8, 60)) / o.size),
    A = Array.from({ length: cols + 1 }, (_, j) => (180 * j) / cols),
    S = (u, a) => {
      const s = (share(o.from, a) + (share(o.to, a) - share(o.from, a)) * u) * long;
      return shape.at(s, a, off(s, a));
    };
  const even = A.map((a) => {
    const n = 200,
      L = [0];
    let p = S(0, a);
    for (let i = 1; i <= n; i++) {
      const q = S(i / n, a);
      L.push(L[i - 1] + len(sub(q, p)));
      p = q;
    }
    return (u) => {
      const want = u * L[n];
      let i = 1;
      while (i < n && L[i] < want) i++;
      return (i - 1 + (want - L[i - 1]) / Math.max(1e-9, L[i] - L[i - 1])) / n;
    };
  }); // rows lie at even steps on the surface, not on the hull's line: rays that fan squeeze them in a hollow and stretch them on a hump
  const facts = (u, a) => {
    const b = Math.max(0, u - e),
      c = Math.min(1, u + e),
      t = unit(sub(S(c, a), S(b, a))),
      r = sub(S(u, a + 0.1), S(u, a - 0.1));
    let n = unit(cross(r, t));
    const s = (share(o.from, a) + (share(o.to, a) - share(o.from, a)) * u) * long;
    if (dot(n, shape.dir(s, a)) < 0) n = n.map((v) => -v);
    if (a === 0 || a === 180) {
      n = unit([0, n[1], n[2]]);
    }
    return { p: S(u, a), n, t };
  };
  const run = Array.from({ length: 41 }, (_, i) => S(i / 40, 50)).reduce(
      (s, p, i, L) => s + (i ? len(sub(p, L[i - 1])) : 0),
      0,
    ),
    rows = Math.round(run / o.size),
    d = Math.min(0.3, o.deep / run),
    lip = (u, sign) =>
      [-60, -20, 20, 60].map((g) => ({
        u,
        t: sign * Math.cos((g * Math.PI) / 180) * T * 0.5,
        z: T * 0.5 + Math.sin((g * Math.PI) / 180) * T * 0.5,
        lean: [sign * Math.cos((g * Math.PI) / 180), Math.sin((g * Math.PI) / 180)],
      }));
  const R = [
    ...[1, 0].map((k) => ({ u: d * k, t: 0, z: 0, lean: [0, -1] })),
    ...lip(0, -1),
    ...Array.from({ length: rows + 1 }, (_, i) => ({ u: i / rows, t: 0, z: T, lean: [0, 1] })),
    ...lip(1, 1).toReversed(),
    ...[0, 1].map((k) => ({ u: 1 - d * k, t: 0, z: 0, lean: [0, -1] })),
  ];
  const P = [],
    N = [],
    flat = [],
    chart = [],
    along = [],
    across = [],
    round = [],
    girth = [],
    I = [],
    w = cols + 1;
  let down = 0,
    last;
  const deep = new Float64Array(w);
  for (const [i, r] of R.entries()) {
    const row = A.map((a, j) => {
      const f = facts(even[j](r.u), a);
      return {
        p: add(add(f.p, f.n, r.z), f.t, r.t),
        n: unit(
          add(
            f.n.map((v) => v * r.lean[1]),
            f.t,
            r.lean[0],
          ),
        ),
      };
    });
    if (last) {
      const m = row.map((q, j) => len(sub(q.p, last[j].p)));
      m.forEach((d, j) => {
        deep[j] += d;
      });
      m.sort((a, b) => a - b);
      down += m[m.length >> 1];
    }
    last = row;
    const s = [0];
    for (let j = 1; j < w; j++) s.push(s[j - 1] + len(sub(row[j].p, row[j - 1].p)));
    row.forEach((q, j) => {
      P.push(...q.p);
      N.push(...q.n);
      flat.push(s[j] - s.at(-1) / 2, down);
      chart.push(0);
      along.push(deep[j]);
      across.push(
        s[j],
      ); /* how far down it is at this very place: a row that is the same everywhere squeezes the rings where the way is short */
      round.push(A[j]);
      girth.push(2 * s.at(-1));
    });
    if (i)
      for (let j = 0; j < cols; j++) {
        const a = (i - 1) * w + j,
          b = a + 1,
          c = a + w,
          g = c + 1;
        if ((i + j) % 2) I.push(a, b, c, b, g, c);
        else I.push(a, b, g, a, g, c);
      }
  }
  {
    const k = Math.floor(R.length / 2) * w + 3,
      f = cross(
        sub(P.slice((k + 1) * 3, (k + 1) * 3 + 3), P.slice(k * 3, k * 3 + 3)),
        sub(P.slice((k + w) * 3, (k + w) * 3 + 3), P.slice(k * 3, k * 3 + 3)),
      );
    if (dot(f, N.slice(k * 3, k * 3 + 3)) < 0)
      for (let t = 0; t < I.length; t += 3) [I[t + 1], I[t + 2]] = [I[t + 2], I[t + 1]];
  }
  const rims = along.map((s, i) => Math.min(s, deep[i % w] - s));
  return {
    P: Float64Array.from(P),
    N: Float64Array.from(N),
    I: Int32Array.from(I),
    flat,
    chart,
    rims,
    along,
    across,
    round,
    girth,
    long: down,
    wide: 1,
    rim: (s) => Math.min(s, down - s),
    thick: T,
    size: o.size,
    cols,
    rows,
  };
}
