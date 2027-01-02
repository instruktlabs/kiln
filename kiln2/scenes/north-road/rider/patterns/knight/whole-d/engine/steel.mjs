// Plates. hull(over, { along, calm }) is one smooth surface over whatever is there: a few waves round and along, never below what it covers.
// `wide`: no further than this to either side of the middle, where arms or hips go on. `lean`: how many degrees its sides lean back towards the start of the line.
// panel(hull, { edge, off, thick, rim }, look) is a stiff plate cut out of it: an outline, a thickness, and an edge rolled over a wire. Nothing here bends.
import { add, Bone, cross, dot, len, Place, spot, sub, swing, Thing, unit } from './base.mjs';
import { roundOf, surfaceOf } from './forms.mjs';
import { lineOf } from './wrap.mjs';

const RAD = Math.PI / 180,
  clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const only = (what, o, known) => {
  for (const k of Object.keys(o))
    if (!known.includes(k)) throw new Error(`${what} takes ${known.join(', ')}, not "${k}"`);
};
export class Hull {
  constructor(over, o) {
    only('hull', o, ['along', 'calm', 'round', 'lean', 'wide']);
    if (!Array.isArray(o.along) || o.along.length < 2)
      throw new Error('hull: `along` is a list of at least two places');
    Object.assign(this, { over: [over].flat(), o: { calm: [4, 3], ...o }, line: lineOf(o.along) });
  }
  /** A place on it, by the same numbers that an edge uses: how far along, from 0 to 1, and degrees round. */
  at(share, round = 0, out = 0) {
    return { hull: this, share, round, out };
  }
}
export const hull = (over, o) => new Hull(over, o);
export class Panel extends Thing {
  constructor(shape, o, look) {
    super('panel');
    only('panel', o, ['edge', 'middle', 'off', 'thick', 'rim', 'deep', 'size', 'free']);
    if (!(shape instanceof Hull)) throw new Error('panel: takes the hull it is cut from first');
    if (!(o.thick > 0)) throw new Error('panel: needs `thick`, in metres');
    if (!look?.isLook) throw new Error('panel: needs a look last, such as panel(trunk, { ... }, steel)');
    Object.assign(this, {
      shape,
      o: {
        middle: 0,
        off: 0,
        rim: 0,
        deep: 0.12 /* how far in from its edge a plate has an inside: through the gap under an arm one looks a hand's breadth into the back plate */,
        ...o,
      },
      look,
    });
  }
  /** A place on its outside, by the numbers of its edge. It is known once the panel is laid. */
  at(share, round = 0) {
    return { panel: this, share, round };
  }
}
export const panel = (shape, o, look) => new Panel(shape, o, look);

// ------------------------------------------------ the hull
/** A smooth line through places: corners are cut until none is left. */
function smoothLine(P) {
  let Q = P;
  if (P.length > 2)
    for (let k = 0; k < 5; k++)
      Q = [
        Q[0],
        ...Q.slice(1).flatMap((p, i) => [add(Q[i], sub(p, Q[i]), 0.25), add(Q[i], sub(p, Q[i]), 0.75)]),
        Q.at(-1),
      ];
  const at = [0];
  for (let i = 1; i < Q.length; i++) at.push(at[i - 1] + len(sub(Q[i], Q[i - 1])));
  const long = at.at(-1);
  const on = (s) => {
      let i = 0;
      while (i < Q.length - 2 && s > at[i + 1]) i++;
      return add(Q[i], sub(Q[i + 1], Q[i]), (s - at[i]) / (at[i + 1] - at[i]));
    },
    e = Math.min(0.02, long / 8);
  return { long, on, way: (s) => unit(sub(on(Math.min(long, s + e)), on(Math.max(0, s - e)))) };
}
/** Where the line of a hull runs as he stands, and which way its degrees count there. */
function standing(shape, whereIs) {
  const W = shape.o.along.map(whereIs),
    rest = shape.line,
    line = smoothLine(W.map((w) => w.p)),
    { hand } = roundOf(rest.way(0)),
    Z = W.map((w, i) => swing(w.M, roundOf(rest.way(rest.at[i])).zero)),
    { lean } = shape.o;
  const dir = (s, a) => {
    const t = clamp(s / line.long, 0, 1) * rest.long;
    let i = 0;
    while (i < rest.at.length - 2 && t > rest.at[i + 1]) i++;
    const k = clamp((t - rest.at[i]) / (rest.at[i + 1] - rest.at[i]), 0, 1),
      d = line.way(s),
      z0 = Z[i].map((v, c) => v * (1 - k) + Z[i + 1][c] * k),
      z = unit(add(z0, d, -dot(z0, d))),
      r = cross(d, z),
      q = a * RAD,
      o = z.map((v, c) => v * Math.cos(q) + hand * r[c] * Math.sin(q));
    if (!lean) return o;
    const l = lean(s / line.long) * RAD;
    return o.map((v, c) => v * Math.cos(l) - d[c] * Math.sin(l)); // leaning back towards the start of the line
  };
  return { line, dir, hand };
}
/** The round of points made convex: what a tight band round them would touch. */
function banded(R) {
  const n = R.length,
    P = R.map((r, j) => [r * Math.cos((2 * Math.PI * j) / n), r * Math.sin((2 * Math.PI * j) / n)]),
    S = P.toSorted((p, q) => p[0] - q[0] || p[1] - q[1]),
    turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (L) => {
      const h = [];
      for (const p of L) {
        while (h.length > 1 && turn(h.at(-2), h.at(-1), p) <= 0) h.pop();
        h.push(p);
      }
      h.pop();
      return h;
    },
    H = [...half(S), ...half(S.toReversed())];
  const E = H.map((p, i) => {
    const q = H[(i + 1) % H.length],
      m = [q[1] - p[1], p[0] - q[0]],
      l = Math.hypot(...m) || 1;
    return [m[0] / l, m[1] / l, (m[0] * p[0] + m[1] * p[1]) / l];
  });
  return R.map((_, j) => {
    const c = Math.cos((2 * Math.PI * j) / n),
      s = Math.sin((2 * Math.PI * j) / n);
    let r = 9;
    for (const [x, y, d] of E) {
      const k = x * c + y * s;
      if (k > 1e-6) r = Math.min(r, d / k);
    }
    return r;
  });
}
const spline = (u, M) => {
  const i = clamp(Math.floor(u), 0, M - 1),
    t = u - i,
    t2 = t * t,
    t3 = t2 * t;
  return [
    i,
    [
      (1 - 3 * t + 3 * t2 - t3) / 6,
      (4 - 6 * t2 + 3 * t3) / 6,
      (1 + 3 * t + 3 * t2 - 3 * t3) / 6,
      t3 / 6,
    ],
  ];
};
/** One smooth surface that lies on all that `reach` finds: waves round it, a smooth curve along it. What it lies above weighs little, what it would cut weighs much. */
export function fit(shape, whereIs, reach) {
  const where = standing(shape, whereIs),
    { line, dir } = where,
    [K, M, still = 1] = shape.o.calm,
    NS = Math.max(10, Math.round(line.long / 0.012)),
    NA = 72,
    [a0, a1] = shape.o.round ?? [-180, 180],
    W = 2 * K + 1,
    U = (M + 3) * W,
    D = [];
  for (let i = 0; i <= NS; i++) {
    const s = (i / NS) * line.long,
      p = line.on(s),
      row = Array.from({ length: NA }, (_, j) => {
        const d = dir(s, (360 * j) / NA),
          r = reach(p, d);
        return shape.o.wide ? Math.min(r, shape.o.wide / Math.max(1e-3, Math.abs(d[0]))) : r;
      });
    D.push(shape.o.lean ? row : banded(row));
  }
  const wave = (a) => {
      const o = [1];
      for (let k = 1; k <= K; k++) o.push(Math.cos(k * a * RAD), Math.sin(k * a * RAD));
      return o;
    },
    F = Array.from({ length: NA }, (_, j) => wave((360 * j) / NA)),
    inside = Array.from({ length: NA }, (_, j) => {
      const a = (((360 * j) / NA + 540) % 360) - 180;
      return a > a0 - 12 && a < a1 + 12 ? 1 : 0.02;
    });
  let C = new Float64Array(U);
  const value = (i, j) => {
    const [b, B] = spline((i / NS) * M, M);
    let v = 0;
    for (let m = 0; m < 4; m++) for (let k = 0; k < W; k++) v += C[(b + m) * W + k] * B[m] * F[j][k];
    return v;
  };
  for (let round = 0; round < 14; round++) {
    const A = Array.from({ length: U }, () => new Float64Array(U + 1)),
      at = new Int32Array(4 * W),
      g = new Float64Array(4 * W);
    for (let i = 0; i <= NS; i++) {
      const [b, B] = spline((i / NS) * M, M);
      for (let j = 0; j < NA; j++) {
        const w = inside[j] * (round && value(i, j) < D[i][j] ? 150 : 1);
        let n = 0;
        for (let m = 0; m < 4; m++)
          for (let k = 0; k < W; k++) {
            at[n] = (b + m) * W + k;
            g[n++] = B[m] * F[j][k];
          }
        for (let p = 0; p < n; p++) {
          const r = A[at[p]],
            q = g[p] * w;
          for (let c = 0; c < n; c++) r[at[c]] += q * g[c];
          r[U] += q * D[i][j];
        }
      }
    }
    for (let k = 0; k < W; k++) {
      const h = Math.ceil(k / 2);
      for (let m = 0; m < M + 3; m++) {
        A[m * W + k][m * W + k] += 0.002 * h * h;
        if (m > 0 && m < M + 2)
          for (const [p, x] of [
            [m - 1, 1],
            [m, -2],
            [m + 1, 1],
          ])
            for (const [q, y] of [
              [m - 1, 1],
              [m, -2],
              [m + 1, 1],
            ])
              A[p * W + k][q * W + k] += 1.5 * still * x * y;
      }
    }
    for (let c = 0; c < U; c++) {
      let p = c;
      for (let r = c + 1; r < U; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      [A[c], A[p]] = [A[p], A[c]];
      for (let r = c + 1; r < U; r++) {
        const f = A[r][c] / A[c][c];
        if (f) for (let q = c; q <= U; q++) A[r][q] -= f * A[c][q];
      }
    }
    const X = new Float64Array(U);
    for (let c = U - 1; c >= 0; c--) {
      let v = A[c][U];
      for (let q = c + 1; q < U; q++) v -= A[c][q] * X[q];
      X[c] = v / A[c][c];
    }
    C = X;
  }
  let lift = 0,
    mean = 0,
    count = 0;
  for (let i = 0; i <= NS; i++)
    for (let j = 0; j < NA; j++)
      if (inside[j] === 1) {
        const v = D[i][j] - value(i, j);
        lift = Math.max(lift, v);
        mean -= v;
        count++;
      }
  const radius = (s, a) => {
    const [b, B] = spline(clamp(s / line.long, -0.15, 1.15) * M, M),
      f = wave(a);
    let v = 0;
    for (let m = 0; m < 4; m++) for (let k = 0; k < W; k++) v += C[(b + m) * W + k] * B[m] * f[k];
    return v + lift;
  };
  return {
    ...where,
    radius,
    lift,
    mean: mean / count + lift,
    at: (s, a, out = 0) => add(line.on(s), dir(s, a), radius(s, a) + out),
  };
}

// ------------------------------------------------ the outline of a plate, and triangles inside it
/** Corners [x, y, d]: the line starts to bend `d` metres before each corner, or half way to the next one. */
function bent(C, step) {
  const n = C.length,
    out = [],
    far = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  for (let i = 0; i < n; i++) {
    const a = C[(i + n - 1) % n],
      b = C[i],
      c = C[(i + 1) % n],
      la = far(a, b),
      lc = far(b, c),
      d = Math.min(b[2] ?? 9, la / 2, lc / 2),
      p = [b[0] + ((a[0] - b[0]) * d) / la, b[1] + ((a[1] - b[1]) * d) / la],
      q = [b[0] + ((c[0] - b[0]) * d) / lc, b[1] + ((c[1] - b[1]) * d) / lc];
    for (let k = 0; k <= 12; k++) {
      const t = k / 12;
      out.push([0, 1].map((e) => (1 - t) ** 2 * p[e] + 2 * t * (1 - t) * b[e] + t * t * q[e]));
    }
  }
  const L = out.filter((p, i) => far(p, out[(i + 1) % out.length]) > 1e-7),
    at = [0];
  for (let i = 0; i < L.length; i++) at.push(at[i] + far(L[i], L[(i + 1) % L.length]));
  const m = Math.max(8, Math.round(at.at(-1) / step)),
    R = [];
  for (let k = 0, i = 0; k < m; k++) {
    const s = (k / m) * at.at(-1);
    while (at[i + 1] < s) i++;
    const t = (s - at[i]) / (at[i + 1] - at[i]),
      p = L[i],
      q = L[(i + 1) % L.length];
    R.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
  }
  return R;
}
/** How far a place is from a closed line, above 0 inside. */
const from = (L) => (x, y) => {
  let d = 1e9,
    odd = false;
  for (let i = 0, j = L.length - 1; i < L.length; j = i++) {
    const [ax, ay] = L[j],
      [bx, by] = L[i],
      ux = bx - ax,
      uy = by - ay,
      t = clamp(((x - ax) * ux + (y - ay) * uy) / (ux * ux + uy * uy || 1), 0, 1),
      e = (x - ax - ux * t) ** 2 + (y - ay - uy * t) ** 2;
    if (e < d) d = e;
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) odd = !odd;
  }
  return odd ? Math.sqrt(d) : -Math.sqrt(d);
};
/** Triangles between points so that none is thinner than it must be (Delaunay), swept from left to right. */
function between(P) {
  const order = P.map((_, i) => i).sort((a, b) => P[a][0] - P[b][0]),
    n = P.length,
    big = 50,
    Q = [...P, [-big, -big], [big, -big], [0, big]],
    round = (a, b, c) => {
      const [ax, ay] = Q[a],
        bx = Q[b][0] - ax,
        by = Q[b][1] - ay,
        cx = Q[c][0] - ax,
        cy = Q[c][1] - ay,
        d = 2 * (bx * cy - by * cx),
        ux = (cy * (bx * bx + by * by) - by * (cx * cx + cy * cy)) / d,
        uy = (bx * (cx * cx + cy * cy) - cx * (bx * bx + by * by)) / d;
      return { a, b, c, x: ax + ux, y: ay + uy, r: ux * ux + uy * uy };
    };
  let open = [round(n, n + 1, n + 2)];
  const done = [];
  for (const i of order) {
    const [x, y] = Q[i],
      edge = new Map(),
      keep = [];
    for (const t of open) {
      const dx = x - t.x;
      if (dx > 0 && dx * dx > t.r) {
        done.push(t);
        continue;
      }
      if (dx * dx + (y - t.y) ** 2 - t.r > 1e-12) {
        keep.push(t);
        continue;
      }
      for (const [p, q] of [
        [t.a, t.b],
        [t.b, t.c],
        [t.c, t.a],
      ]) {
        const k = p < q ? `${p},${q}` : `${q},${p}`;
        if (edge.has(k)) edge.set(k, null);
        else edge.set(k, [p, q]);
      }
    }
    for (const e of edge.values())
      if (e) {
        const t = round(e[0], e[1], i);
        if (Number.isFinite(t.r)) keep.push(t);
      }
    open = keep;
  }
  return [...done, ...open]
    .filter((t) => t.a < n && t.b < n && t.c < n)
    .map(({ a, b, c }) =>
      (P[b][0] - P[a][0]) * (P[c][1] - P[a][1]) - (P[b][1] - P[a][1]) * (P[c][0] - P[a][0]) > 0
        ? [a, b, c]
        : [a, c, b],
    );
}
/** The plate as triangles: outside, rolled edge, and a strip of inside. */
export function cut(panel, shape) {
  const { o } = panel,
    { long } = shape.line,
    E = o.edge,
    half = E[0][1] === 0 && E.at(-1)[1] === 0,
    whole = half
      ? [
          ...E,
          ...E.slice(1, -1)
            .toReversed()
            .map(([s, a, d]) => [s, -a, d]),
        ]
      : E,
    mean = whole.reduce((s, [q, a]) => s + shape.radius(q * long, a + o.middle), 0) / whole.length;
  const X = (a) => a * RAD * mean,
    A = (x) => x / mean / RAD,
    size = o.size ?? 0.013,
    line = bent(
      whole.map(([s, a, d]) => [X(a), s * long, d]),
      size * 0.62,
    ),
    away = from(line),
    low = Math.min(...line.map((p) => p[1])),
    high = Math.max(...line.map((p) => p[1]));
  const off =
      typeof o.off === 'function'
        ? (x, y) =>
            o.off({
              share: y / long,
              along: y,
              round: A(x),
              run: (y - low) / (high - low),
              edge: Math.max(0, away(x, y)),
            })
        : () => o.off,
    S = (x, y) => shape.at(y, A(x) + o.middle, off(x, y)),
    e = 4e-4;
  const facts = (x, y) => {
    const u = sub(S(x + e, y), S(x - e, y)).map((v) => v / 2 / e),
      v = sub(S(x, y + e), S(x, y - e)).map((q) => q / 2 / e);
    let n = unit(cross(u, v));
    const out = shape.dir(y, A(x) + o.middle),
      side = dot(n, out) < 0 ? -1 : 1;
    if (side < 0) n = n.map((q) => -q);
    return { p: S(x, y), u, v, n, side };
  };
  const centre = line.reduce((s, p) => [s[0] + p[0] / line.length, s[1] + p[1] / line.length], [0, 0]),
    { side } = facts(...centre),
    area = line.reduce((s, p, i) => {
      const q = line[(i + 1) % line.length];
      return s + p[0] * q[1] - q[0] * p[1];
    }, 0),
    ccw = area > 0 ? 1 : -1,
    m = line.length,
    T = o.thick;
  let R = line.map(([x, y]) =>
    Math.max(
      T / 2,
      typeof o.rim === 'function'
        ? o.rim({ share: y / long, round: A(x), run: (y - low) / (high - low) })
        : o.rim,
    ),
  );
  for (let k = 0; k < 2; k++) R = R.map((r, i) => (R[(i + m - 1) % m] + 2 * r + R[(i + 1) % m]) / 4);
  const rolled = Math.max(...R) > 0.75 * T,
    NB = rolled ? 7 : 4;
  const rim = line.map(([x, y], i) => {
    // the frame of the edge: along it, inward, outward
    const q = line[(i + 1) % m],
      p = line[(i + m - 1) % m],
      t2 = [q[0] - p[0], q[1] - p[1]],
      l = Math.hypot(...t2),
      inw = [(-t2[1] / l) * ccw, (t2[0] / l) * ccw],
      f = facts(x, y),
      t = unit(
        add(
          f.u.map((v) => v * t2[0]),
          f.v,
          t2[1],
        ),
      );
    let b = unit(cross(f.n, t));
    if (
      dot(
        b,
        add(
          f.u.map((v) => v * inw[0]),
          f.v,
          inw[1],
        ),
      ) < 0
    )
      b = b.map((v) => -v);
    const uu = dot(f.u, f.u),
      uv = dot(f.u, f.v),
      vv = dot(f.v, f.v),
      bu = dot(b, f.u),
      bv = dot(b, f.v),
      d = uu * vv - uv * uv,
      step = [(bu * vv - bv * uv) / d, (bv * uu - bu * uv) / d],
      r = R[i],
      a0 = Math.asin(clamp((T - r) / r, -1, 1)),
      deep = r + r * Math.cos(a0);
    return { ...f, b, inw, r, a0, foot: [x + step[0] * deep, y + step[1] * deep] };
  });
  // the points inside: columns of a honeycomb, so that one column runs down the middle
  const inner = from(rim.map((q) => q.foot)),
    pts = rim.map((q) => q.foot),
    h = size,
    w = (h * Math.sqrt(3)) / 2,
    xs = line.map((p) => p[0]),
    c0 = Math.ceil(Math.min(...xs) / w),
    c1 = Math.floor(Math.max(...xs) / w);
  for (let c = c0; c <= c1; c++)
    for (let y = Math.floor(low / h) * h + (c % 2 ? h / 2 : 0); y < high; y += h)
      if (inner(c * w, y) > 0.55 * h) pts.push([c * w, y]);
  const jit = pts.map(([x, y], i) => [
      x + 1e-7 * Math.sin(i * 12.9898),
      y + 1e-7 * Math.cos(i * 78.233),
    ]),
    tri = between(jit).filter(
      (t) =>
        inner(
          (pts[t[0]][0] + pts[t[1]][0] + pts[t[2]][0]) / 3,
          (pts[t[0]][1] + pts[t[1]][1] + pts[t[2]][1]) / 3,
        ) > 0,
    );
  const P = [],
    N = [],
    flat = [],
    chart = [],
    along = [],
    round = [],
    I = [],
    put = (p, n, f, c, x, y) => {
      P.push(...p);
      N.push(...n);
      flat.push(...f);
      chart.push(c);
      along.push(y);
      round.push(A(x));
      return P.length / 3 - 1;
    },
    flip = side > 0 ? (a, b, c) => I.push(a, b, c) : (a, b, c) => I.push(a, c, b);
  const at = pts.map(([x, y]) => facts(x, y)),
    outer = pts.map(([x, y], i) => put(add(at[i].p, at[i].n, T), at[i].n, [x, y], 0, x, y));
  for (const [a, b, c] of tri) flip(outer[a], outer[b], outer[c]);
  const ring = (k) =>
    rim.map((q, i) => {
      const a = q.a0 + ((1.5 * Math.PI - q.a0) * k) / NB,
        [c, s] = [Math.cos(a), Math.sin(a)],
        run = q.r * (a - q.a0);
      return put(
        add(add(q.p, q.b, q.r + q.r * c), q.n, q.r + q.r * s),
        unit(
          add(
            q.b.map((v) => v * c),
            q.n,
            s,
          ),
        ),
        [q.foot[0] - q.inw[0] * run, q.foot[1] - q.inw[1] * run],
        0,
        ...line[i],
      );
    });
  const bead = Array.from({ length: NB + 1 }, (_, k) => ring(k)),
    pair =
      ccw > 0
        ? (a, b, c, d) => {
            flip(a, c, d);
            flip(a, d, b);
          }
        : (a, b, c, d) => {
            flip(a, d, c);
            flip(a, b, d);
          };
  for (let k = 0; k < NB; k++)
    for (let i = 0; i < m; i++)
      pair(bead[k][i], bead[k][(i + 1) % m], bead[k + 1][i], bead[k + 1][(i + 1) % m]);
  const inn = new Map(),
    low3 = (i) => {
      if (inn.has(i)) return inn.get(i);
      const [x, y] = pts[i],
        q = rim[i],
        p = i < m ? add(q.p, q.b, q.r) : at[i].p,
        v = put(
          p,
          at[i].n.map((n) => -n),
          [-x, y],
          1,
          x,
          y,
        );
      inn.set(i, v);
      return v;
    };
  for (const [a, b, c] of tri)
    if (Math.min(...[a, b, c].map((i) => (i < m ? 0 : inner(...pts[i])))) < o.deep)
      flip(low3(a), low3(c), low3(b));
  // is every piece of the edge a side of a triangle? if not, the outline bends more sharply than its points can follow
  const sides = new Set(
    tri.flatMap(([a, b, c]) =>
      [
        [a, b],
        [b, c],
        [c, a],
      ].map(([p, q]) => (p < q ? p * 1e5 + q : q * 1e5 + p)),
    ),
  );
  let lost = 0;
  for (let i = 0; i < m; i++) {
    const j = (i + 1) % m;
    if (!sides.has(i < j ? i * 1e5 + j : j * 1e5 + i)) lost++;
  }
  const wide = Math.max(...xs) - Math.min(...xs),
    place = (share, deg) => {
      const f = facts(X(deg), share * long);
      return { p: add(f.p, f.n, T), n: f.n, way: unit(f.v) };
    };
  return {
    P: Float64Array.from(P),
    N: Float64Array.from(N),
    I: Int32Array.from(I),
    flat,
    chart,
    along,
    round,
    across: round.map((a) => X(a)),
    long,
    wide,
    lost,
    place,
    rim: (s, a) => away(X(a), s),
    thick: T,
    outside: outer.length,
    lower: 0,
    size,
  };
}
export { Bone, Place, spot, surfaceOf };
