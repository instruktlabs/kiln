// What holds plates and what hangs on a man: straps that lie taut over what is there, tubes, turned pieces, and bars drawn through outlines. Each brings its own flat layout for the sheet of pictures.
import { add, cross, dot, len, Place, spot, sub, Thing, turned as turnedBy, unit } from './base.mjs';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v)),
  flatten = (A) => Float64Array.from(A.flat());

// ------------------------------------------------ stiff shapes from rows of points
export class Shape extends Thing {
  constructor(mesh, look) {
    super('shape');
    if (!look?.isLook)
      throw new Error('a tube, a turned or a drawn piece needs its look: tube(places, 0.003, brass)');
    Object.assign(this, { mesh, look });
  }
  get points() {
    return this.mesh;
  }
  get box() {
    const { P } = this.mesh,
      o = { min: [9, 9, 9], max: [-9, -9, -9] };
    for (let i = 0; i < P.length; i++) {
      o.min[i % 3] = Math.min(o.min[i % 3], P[i]);
      o.max[i % 3] = Math.max(o.max[i % 3], P[i]);
    }
    return o;
  }
  get top() {
    return this.box.max[1];
  }
  /** The same piece turned about its own zero, then moved. */
  put({ about = [0, 1, 0], degrees = 0, to = [0, 0, 0] }) {
    const m = this.mesh,
      go = (A, t) => {
        const o = new Float64Array(A.length);
        for (let i = 0; i < A.length; i += 3)
          o.set(
            turnedBy([A[i], A[i + 1], A[i + 2]], about, degrees).map((v, c) => v + t[c]),
            i,
          );
        return o;
      };
    return new Shape({ ...m, P: go(m.P, spot(to)), N: go(m.N, [0, 0, 0]) }, this.look);
  }
}
/** Rows with the same number of points each. Points are doubled where two sides meet at more than `crease` degrees. `round`: each row is a closed ring; `loop`: the last row meets the first. */
export function rows(R, { round = true, loop = false, crease = 38, ends = false } = {}) {
  const n = R[0].length,
    c = round ? n + 1 : n,
    L = loop ? [...R, R[0]] : R,
    P = [],
    flat = [],
    I = [],
    along = [],
    across = [],
    far = (a, b) => len(sub(a, b)),
    girth = L.map((r) => {
      const s = [0];
      for (let j = 1; j < c; j++) s.push(s[j - 1] + far(r[j % n], r[j - 1]));
      return s;
    }),
    most = Math.max(...girth.map((g) => g.at(-1))),
    run = [0],
    chart = [];
  for (let i = 1; i < L.length; i++)
    run.push(run[i - 1] + Math.max(...Array.from({ length: n }, (_, j) => far(L[i][j], L[i - 1][j]))));
  const wide = girth.find((g) => g.at(-1) === most);
  L.forEach((r, i) => {
    for (let j = 0; j < c; j++) {
      P.push(r[j % n]);
      flat.push(wide[j], run[i]);
      along.push(run[i]);
      across.push(wide[j]);
      chart.push(0);
    }
  });
  for (let i = 0; i + 1 < L.length; i++)
    for (let j = 0; j + 1 < c; j++) {
      const [a, b, d, e] = [i * c + j, i * c + j + 1, (i + 1) * c + j, (i + 1) * c + j + 1];
      I.push(a, b, e, a, e, d);
    }
  if (ends)
    for (const [i, turn] of [
      [0, 1],
      [L.length - 1, 0],
    ]) {
      const r = L[i],
        m = [0, 1, 2].map((k) => r.reduce((s, p) => s + p[k] / n, 0)),
        base = P.length,
        [u, v] = [sub(r[Math.floor(n / 4)], m), sub(r[0], m)].map(unit);
      P.push(m);
      flat.push(0, 0);
      along.push(run[i]);
      across.push(0);
      chart.push(1 + turn);
      r.forEach((p) => {
        P.push(p);
        flat.push(dot(sub(p, m), u), dot(sub(p, m), v));
        along.push(run[i]);
        across.push(0);
        chart.push(1 + turn);
      });
      for (let j = 0; j < n; j++) {
        const [a, b] = [base + 1 + j, base + 1 + ((j + 1) % n)];
        if (turn) I.push(base, b, a);
        else I.push(base, a, b);
      }
    }
  const K = [],
    F = [];
  for (let t = 0; t < I.length; t += 3) {
    const [a, b, d] = [P[I[t]], P[I[t + 1]], P[I[t + 2]]],
      f = cross(sub(b, a), sub(d, a));
    if (len(f) > 1e-12) {
      K.push(I[t], I[t + 1], I[t + 2]);
      F.push(f);
    }
  }
  let inside = 0;
  for (let t = 0; t < K.length; t += 3) inside += dot(P[K[t]], F[t / 3]);
  const out = { P: [], N: [], I: [], flat: [], chart: [], along: [], across: [] },
    key = (p) => p.map((v) => Math.round(v * 1e6)).join(),
    at = new Map(),
    made = new Map(),
    cos = Math.cos((crease * Math.PI) / 180);
  if (inside < 0 && (round || ends)) {
    for (let t = 0; t < K.length; t += 3) [K[t + 1], K[t + 2]] = [K[t + 2], K[t + 1]];
    F.forEach((f, i) => {
      F[i] = f.map((v) => -v);
    });
  }
  for (let t = 0; t < K.length; t++) {
    const k = key(P[K[t]]);
    if (!at.has(k)) at.set(k, []);
    at.get(k).push((t / 3) | 0);
  }
  const U = F.map(unit);
  for (let t = 0; t < K.length; t++) {
    const v = K[t],
      f = (t / 3) | 0;
    let s = [0, 0, 0];
    for (const o of at.get(key(P[v]))) if (dot(U[o], U[f]) > cos) s = add(s, F[o]);
    s = unit(s);
    const id = `${v}|${s.map((q) => Math.round(q * 200)).join()}`;
    if (!made.has(id)) {
      made.set(id, out.P.length);
      out.P.push(P[v]);
      out.N.push(s);
      out.flat.push(flat[v * 2], flat[v * 2 + 1]);
      out.chart.push(chart[v]);
      out.along.push(along[v]);
      out.across.push(across[v]);
    }
    out.I.push(made.get(id));
  }
  return {
    P: flatten(out.P),
    N: flatten(out.N),
    I: Int32Array.from(out.I),
    flat: out.flat,
    chart: out.chart,
    along: out.along,
    across: out.across,
    round: out.across.map((a) => (360 * a) / most),
    long: run.at(-1),
    wide: most,
  };
}
/** Corners rounded by `bend` metres. */
function bentLine(places, bend, closed) {
  const P = places.map((p) => spot(p)),
    n = P.length,
    out = [];
  for (let i = 0; i < n; i++) {
    if (!closed && (i === 0 || i === n - 1)) {
      out.push(P[i]);
      continue;
    }
    const a = P[(i + n - 1) % n],
      b = P[i],
      c = P[(i + 1) % n],
      la = len(sub(a, b)),
      lc = len(sub(c, b)),
      d = Math.min(bend, la / 2, lc / 2),
      p = add(b, sub(a, b), d / la),
      q = add(b, sub(c, b), d / lc),
      m = d < 1e-6 ? 0 : 4;
    for (let k = 0; k <= m; k++) {
      const t = m ? k / m : 0;
      out.push([0, 1, 2].map((e) => (1 - t) ** 2 * p[e] + 2 * t * (1 - t) * b[e] + t * t * q[e]));
    }
  }
  return out.filter((p, i) => !i || len(sub(p, out[i - 1])) > 1e-6);
}
/** A bent round bar through places. `r` may be [across, deep] or a function of how far along it is, 0 to 1. */
export function tube(places, r, look, { closed = false, bend = 0.004, sides = 8 } = {}) {
  let L = bentLine(places, bend, closed);
  if (closed && len(sub(L[0], L.at(-1))) < 1e-6) L = L.slice(0, -1);
  const n = L.length,
    way = L.map((_, i) =>
      unit(
        sub(
          L[closed ? (i + 1) % n : Math.min(n - 1, i + 1)],
          L[closed ? (i + n - 1) % n : Math.max(0, i - 1)],
        ),
      ),
    ),
    c = [0, 1, 2].map((k) => L.reduce((s, p) => s + p[k] / n, 0));
  let up = unit(cross(way[0], sub(c, L[0])));
  if (!(len(cross(way[0], sub(c, L[0]))) > 1e-9))
    up = unit(cross(way[0], Math.abs(way[0][0]) > 0.9 ? [0, 1, 0] : [1, 0, 0]));
  const R = L.map((p, i) => {
    const s = unit(cross(up, way[i])),
      u = unit(cross(way[i], s));
    up = u;
    const q = typeof r === 'function' ? r(i / (n - 1)) : r,
      [a, b] = Array.isArray(q) ? q : [q, q];
    return Array.from({ length: sides }, (_, k) => {
      const t = (2 * Math.PI * k) / sides;
      return add(add(p, s, a * Math.cos(t)), u, b * Math.sin(t));
    });
  });
  return new Shape(rows(R, { loop: closed, ends: !closed, crease: 50 }), look);
}
/** Turned on a lathe round its own y: [[radius, y], ...] from the bottom up, or round a ring if it ends where it began. `flat`: squeezed along z to this share. */
export const turned = (line, look, { sides = 16, flat = 1, crease = 38 } = {}) =>
  new Shape(
    rows(
      line.map(([r, y]) =>
        Array.from({ length: sides }, (_, k) => {
          const t = (2 * Math.PI * k) / sides;
          return [Math.max(r, 1e-5) * Math.sin(t), y, Math.max(r, 1e-5) * Math.cos(t) * flat];
        }),
      ),
      { crease },
    ),
    look,
  );
/** A bar drawn through outlines: [[y, [[x, z], ...]], ...], or [[place, outline], ...] with a place for the middle of each. Every outline has the same number of points. */
export const drawn = (list, look, { crease = 30 } = {}) =>
  new Shape(
    rows(
      list.map(([p, o]) => {
        const c = typeof p === 'number' ? [0, p, 0] : spot(p);
        return o.map(([x, z]) => [c[0] + x, c[1], c[2] + z]);
      }),
      { ends: true, crease },
    ),
    look,
  );
/** The head of a rivet: its back on the place it is put against, its front outward. */
export const rivet = (r, look, { high = 0.55 * r } = {}) =>
  new Shape(
    rows(
      [
        [r, -0.0004],
        [r, 0.25 * high],
        [0.72 * r, 0.8 * high],
        [0.0001, high],
      ].map(([q, z]) =>
        Array.from({ length: 9 }, (_, k) => [
          q * Math.cos((2 * Math.PI * k) / 9),
          q * Math.sin((2 * Math.PI * k) / 9),
          z,
        ]),
      ),
      { crease: 60 },
    ),
    look,
  );

// ------------------------------------------------ straps
export class Strap extends Thing {
  constructor(places, o, look) {
    super('strap');
    for (const k of Object.keys(o))
      if (!['wide', 'thick', 'over', 'closed', 'tip', 'off'].includes(k))
        throw new Error(`strap takes wide, thick, over, closed, tip and off, not "${k}"`);
    if (!(o.wide > 0 && o.thick > 0)) throw new Error('strap: needs `wide` and `thick`, in metres');
    if (!look?.isLook) throw new Error('strap: needs a look last');
    Object.assign(this, { places, o: { over: [], off: 0.0002, ...o }, look });
  }
  /** A place on its outside: how far along it, from 0 to 1. Its own way runs on along the strap. */
  at(share, out = 0) {
    return { strap: this, share, out };
  }
}
export const strap = (places, o, look) => new Strap(places, o, look);
/** `where(place)` gives { p, n } of a place; `high(p, n)` how high the things under the strap stand out over p. */
export function layStrap(strap, where, high) {
  const { o } = strap,
    L = [];
  strap.places.forEach((a, i) => {
    const b = strap.places[i + 1];
    if (!b) {
      if (!o.closed) L.push(where(a));
      return;
    }
    const A = where(a),
      B = where(b),
      same = (a.hull && a.hull === b.hull) || (a.panel && a.panel === b.panel),
      far = same
        ? [1, 2, 3, 4].reduce(
            ([s, q], k) => {
              const r = where({
                ...a,
                share: a.share + ((b.share - a.share) * k) / 4,
                round: a.round + ((b.round - a.round) * k) / 4,
              });
              return [s + len(sub(r.p, q.p)), r];
            },
            [0, A],
          )[0]
        : len(sub(B.p, A.p)),
      m = Math.max(1, Math.round(far / 0.0075));
    for (let k = 0; k < m; k++) {
      const t = k / m,
        lerp = (u, v) => u + (v - u) * t;
      L.push(
        k
          ? same
            ? where({
                ...a,
                share: lerp(a.share, b.share),
                round: lerp(a.round, b.round),
                out: lerp(a.out ?? 0, b.out ?? 0),
              })
            : { p: A.p.map((v, c) => lerp(v, B.p[c])), n: unit(A.n.map((v, c) => lerp(v, B.n[c]))) }
          : A,
      );
    }
  });
  const n = L.length,
    next = (i, d) => (o.closed ? (i + d + n) % n : clamp(i + d, 0, n - 1)),
    side = L.map((q, i) => unit(cross(sub(L[next(i, 1)].p, L[next(i, -1)].p), q.n))),
    H = L.map((q, i) =>
      Math.max(...[-0.42, 0, 0.42].map((k) => high(add(q.p, side[i], k * o.wide), q.n)), 0),
    ),
    ds = L.map((q, i) => len(sub(L[next(i, 1)].p, q.p)) || 0.0075),
    bent = L.map((_q, i) => {
      const a = L[next(i, -1)].n,
        b = L[next(i, 1)].n;
      return Math.acos(clamp(dot(a, b), -1, 1)) / (ds[i] + ds[next(i, -1)]);
    });
  // pulled tight: it touches the high places and runs straight between them
  const X = H.slice();
  for (let k = 0; k < 600; k++)
    for (let i = 0; i < n; i++) {
      if (!o.closed && (i === 0 || i === n - 1)) continue;
      X[i] = Math.max(H[i], (X[next(i, -1)] + X[next(i, 1)]) / 2 - (ds[i] * ds[i] * bent[i]) / 2);
    }
  let C = L.map((q, i) => add(q.p, q.n, X[i] + o.off));
  const T = C.map((_, i) => unit(sub(C[next(i, 1)], C[next(i, -1)]))),
    N = L.map((q, i) => unit(add(q.n, T[i], -dot(q.n, T[i])))),
    A = T.map((t, i) => cross(t, N[i])),
    run = [0];
  for (let i = 1; i <= n; i++) run.push(run[i - 1] + len(sub(C[i % n], C[i - 1])));
  const long = o.closed ? run[n] : run[n - 1],
    K = o.closed ? [...C.keys(), 0] : [...C.keys()];
  const shape = [
      [-1, 0, -1, 0],
      [-1, 0.72, -0.86, 0.5],
      [-0.93, 1, -0.34, 0.94],
      [0, 1.04, 0, 1],
      [0.93, 1, 0.34, 0.94],
      [1, 0.72, 0.86, 0.5],
      [1, 0, 1, 0],
    ],
    P = [],
    M = [],
    flat = [],
    along = [],
    across = [],
    I = [],
    w = shape.length,
    tip = (s) => (o.tip ? Math.sqrt(clamp((long - s) / (0.6 * o.wide), 0.02, 1)) : 1);
  const line = (i, s, drop) =>
    shape.forEach(([x, z, nx, nz]) => {
      const h = (x * o.wide * tip(s)) / 2,
        a = Math.sign(drop);
      P.push(add(add(C[i], A[i], h), N[i], drop ? 0 : z * o.thick));
      M.push(
        drop
          ? T[i].map((v) => v * a)
          : unit(
              add(
                A[i].map((v) => v * nx),
                N[i],
                nz,
              ),
            ),
      );
      flat.push(h + Math.sign(x) * (z < 1 ? (1 - z) * o.thick : 0), s + a * o.thick);
      along.push(s);
      across.push(h);
    });
  if (!o.closed) line(0, 0, -1);
  K.forEach((i, k) => {
    line(i, run[k], 0);
  });
  if (!o.closed) line(n - 1, long, 1);
  const R = P.length / w;
  for (let i = 0; i + 1 < R; i++)
    for (let j = 0; j + 1 < w; j++) {
      const [a, b, c, d] = [i * w + j, i * w + j + 1, (i + 1) * w + j, (i + 1) * w + j + 1];
      I.push(a, b, d, a, d, c);
    }
  {
    const f = cross(sub(P[w * 2 + 3], P[w + 3]), sub(P[w + 4], P[w + 3]));
    if (dot(f, M[w + 3]) > 0)
      for (let t = 0; t < I.length; t += 3) [I[t + 1], I[t + 2]] = [I[t + 2], I[t + 1]];
  }
  C = undefined;
  const place = (share, out = 0) => {
    const s = share * long;
    let i = 0;
    while (i < K.length - 2 && run[i + 1] < s) i++;
    const t = (s - run[i]) / (run[i + 1] - run[i] || 1),
      q = o.closed ? 0 : 1,
      mix = (Q, off) =>
        [0, 1, 2].map((c) => Q[(i + q) * w + off][c] * (1 - t) + Q[(i + q + 1) * w + off][c] * t),
      nn = unit(mix(M, 3));
    return {
      p: add(mix(P, 3), nn, out),
      n: nn,
      way: unit(sub(P[(i + q + 1) * w + 3], P[(i + q) * w + 3])),
    };
  };
  return {
    P: flatten(P),
    N: flatten(M),
    I: Int32Array.from(I),
    flat,
    chart: new Array(P.length).fill(0),
    along,
    across,
    round: across.map(() => 0),
    long,
    wide: o.wide,
    rim: (s, x) => Math.min(o.wide / 2 - Math.abs(x), o.closed ? 1 : Math.min(s, long - s)),
    rimBy: 'across',
    place,
    thick: o.thick,
    highest: Math.max(...X),
  };
}
export { Place };
