// Forms: a distance to a surface, below 0 inside. They are kept as plain pieces, so the engine can pose them, thin them out and lay them flat.
import {
  add,
  apply,
  Bone,
  cross,
  dot,
  facing,
  len,
  Place,
  roundOf,
  spot,
  sub,
  swing,
  unit,
  way,
} from './base.mjs';

const around = (places, r) => ({
  min: [0, 1, 2].map((i) => Math.min(...places.map((p, j) => p[i] - r[j]))),
  max: [0, 1, 2].map((i) => Math.max(...places.map((p, j) => p[i] + r[j]))),
});
const make = (distance, more) =>
  Object.assign(distance, more, {
    surface: (from, toward) => surfaceOf(distance, from, toward),
    line: (places, toward) => lineOn(distance, places, toward),
    isForm: true,
  });
const boneOf = (v) => (v instanceof Place && v.of instanceof Bone ? v.of : undefined);
/** Where a place is in a pose. */
const posed = (v, at) => {
  const b = boneOf(v);
  return b ? apply(at(b, v.share, v.part), spot(v)) : spot(v);
};

/** A limb from a to b, half as thick as `ra` at one end and `rb` at the other. */
export const limb = (from, to, ra, rb = ra) =>
  strandOf([
    [from, ra],
    [to, rb],
  ]);
/** A limb through several places: strand([[place, r], ...]). Between bones it shortens and swells when they bend. */
export const strand = (rows) => strandOf(rows);
function strandOf(rows, at) {
  let P = rows.map(([p]) => (at ? posed(p, at) : spot(p))),
    r = rows.map(([, q]) => q),
    own = rows.map(([p]) => boneOf(p));
  const long = (Q) => Q.slice(1).reduce((s, p, i) => s + len(sub(p, Q[i])), 0);
  if (at) {
    const k = Math.min(
      1.3,
      Math.max(0.8, Math.sqrt(long(rows.map(([p]) => spot(p))) / Math.max(1e-6, long(P)))),
    );
    r = r.map((q, i) => (i === 0 || i === r.length - 1 ? q : q * k));
  }
  if (P.length > 2) [P, r, own] = curve(P, r, own);
  const n = P.length - 1,
    S = new Float64Array(n * ROW); // start, way times length, radius at the start, change of radius, 1 over length squared, and how far the lean of the side moves the nearest ball
  for (let i = 0; i < n; i++) {
    const d = sub(P[i + 1], P[i]),
      g = r[i + 1] - r[i],
      l2 = dot(d, d) || 1,
      lean = 1 - (g * g) / l2;
    S.set(
      [...P[i], ...d, r[i], g, 1 / l2, lean > 0.02 ? g / (l2 * Math.sqrt(lean)) : 1e9 * Math.sign(g)],
      i * ROW,
    );
  }
  return make(tube(S), {
    leaf: true,
    box: around(P, r),
    bones: [...new Set(rows.map(([p]) => boneOf(p)).filter(Boolean))],
    limbs: P.slice(1).map((b, i) => ({ a: P[i], b, ra: r[i], rb: r[i + 1], bone: own[i] })),
    pose: (q) => strandOf(rows, q),
    near: (x, y, z, q) => {
      const d = Array.from({ length: n }, (_, i) => one(S, x, y, z, i * ROW)),
        lim = Math.min(...d) + 2.3 * q,
        keep = d.flatMap((v, i) => (v <= lim ? [...S.subarray(i * ROW, i * ROW + ROW)] : []));
      return tube(Float64Array.from(keep));
    },
  });
}
/** One piece: every ball between two balls. Neighbours share a ball, so the surface has no ridge where they meet. */
const ROW = 10,
  one = (S, x, y, z, o) => {
    const qx = x - S[o],
      qy = y - S[o + 1],
      qz = z - S[o + 2],
      w = qx * S[o + 3] + qy * S[o + 4] + qz * S[o + 5];
    let t = w * S[o + 8];
    if (S[o + 7]) t += S[o + 9] * Math.sqrt(Math.max(0, qx * qx + qy * qy + qz * qz - w * t));
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = qx - S[o + 3] * t,
      ey = qy - S[o + 4] * t,
      ez = qz - S[o + 5] * t;
    return Math.sqrt(ex * ex + ey * ey + ez * ez) - S[o + 6] - S[o + 7] * t;
  };
const tube = (S) =>
  S.length === ROW
    ? (x, y, z) => one(S, x, y, z, 0)
    : (x, y, z) => {
        let d = Infinity;
        for (let o = 0; o < S.length; o += ROW) {
          const v = one(S, x, y, z, o);
          if (v < d) d = v;
        }
        return d;
      };
/** A smooth line through places, with the thickness following as smoothly. */
function curve(P, r, own, steps = 10) {
  const Q = [],
    q = [],
    o = [],
    n = P.length,
    pick = (i) => Math.min(n - 1, Math.max(0, i));
  for (let i = 0; i < n - 1; i++) {
    const a = i ? P[i - 1] : add(P[0], sub(P[1], P[0]), -1),
      b = P[i],
      c = P[i + 1],
      d = i < n - 2 ? P[i + 2] : add(c, sub(c, b)),
      lb = len(sub(c, b)),
      la = len(sub(b, a)) || lb,
      lc = len(sub(d, c)) || lb;
    for (let k = 0; k < steps; k++) {
      const t = k / steps,
        t2 = t * t,
        t3 = t2 * t,
        h0 = 2 * t3 - 3 * t2 + 1,
        h1 = t3 - 2 * t2 + t,
        h2 = -2 * t3 + 3 * t2,
        h3 = t3 - t2;
      const tan = (u, v, w, lu, lv) => (((v - u) / lu) * lv + ((w - v) / lv) * lu) / (lu + lv); // slope at the middle one, per metre
      Q.push(
        [0, 1, 2].map(
          (j) =>
            h0 * b[j] +
            h1 * lb * tan(a[j], b[j], c[j], la, lb) +
            h2 * c[j] +
            h3 * lb * tan(b[j], c[j], d[j], lb, lc),
        ),
      );
      const ra = r[pick(i - 1)],
        rb = r[i],
        rc = r[i + 1],
        rd = r[pick(i + 2)],
        flat = (u, v, w) => ((v - u) * (w - v) <= 0 ? 0 : 1);
      q.push(
        h0 * rb +
          h1 * lb * (i ? tan(ra, rb, rc, la, lb) * flat(ra, rb, rc) : (rc - rb) / lb) +
          h2 * rc +
          h3 * lb * (i < n - 2 ? tan(rb, rc, rd, lb, lc) * flat(rb, rc, rd) : (rc - rb) / lb),
      );
      o.push(own[i]);
    }
  }
  Q.push(P.at(-1));
  q.push(r.at(-1));
  o.push(own.at(-1));
  return [Q, q, o];
}
/** A smooth line through places, laid on the surface that lies `toward` from each of them, close enough together to follow it. */
function lineOn(what, places, toward) {
  const P = places.map((p) => spot(p)),
    [Q] =
      P.length > 2
        ? curve(
            P,
            P.map(() => 1),
            P,
          )
        : [P],
    all = [];
  for (let i = 0; i + 1 < Q.length; i++) {
    const n = Math.max(1, Math.round(len(sub(Q[i + 1], Q[i])) / 0.003));
    for (let k = 0; k < n; k++) all.push(add(Q[i], sub(Q[i + 1], Q[i]), k / n));
  }
  all.push(Q.at(-1));
  return all.map((p) => surfaceOf(what, p, toward));
}
/** An egg: half its size along x, y and z. On a bone: along it, the way the place faces, and across. */
export const egg = (place, half) => eggOf(place, half);
function eggOf(place, half, at) {
  const b = boneOf(place);
  let axes = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  if (b) {
    const f = unit(
      sub(
        place.facing,
        b.way.map((n) => n * dot(place.facing, b.way)),
      ),
    );
    axes = [b.way, f, cross(b.way, f)];
  }
  let c = spot(place, 'egg');
  if (b && at) {
    const M = at(b, place.share, place.part);
    axes = axes.map((v) => swing(M, v));
    c = apply(M, c);
  }
  const [u, v, w] = axes,
    [a, h, d] = half,
    reach = [0, 1, 2].map((i) => Math.hypot(u[i] * a, v[i] * h, w[i] * d));
  const distance = (x, y, z) => {
    const qx = x - c[0],
      qy = y - c[1],
      qz = z - c[2];
    const p = (qx * u[0] + qy * u[1] + qz * u[2]) / a,
      q = (qx * v[0] + qy * v[1] + qz * v[2]) / h,
      r = (qx * w[0] + qy * w[1] + qz * w[2]) / d;
    const k0 = Math.sqrt(p * p + q * q + r * r);
    if (k0 < 1e-6) return -Math.min(a, h, d);
    const k1 = Math.sqrt((p / a) ** 2 + (q / h) ** 2 + (r / d) ** 2);
    return (k0 * (k0 - 1)) / k1;
  };
  const order = [0, 1, 2].sort((i, j) => half[j] - half[i]),
    side = (half[order[1]] + half[order[2]]) / 2,
    along = Math.max(half[order[0]] - side, 1e-4),
    e = axes[order[0]];
  return make(distance, {
    leaf: true,
    box: { min: c.map((n, i) => n - reach[i]), max: c.map((n, i) => n + reach[i]) },
    bones: b ? [b] : [],
    limbs: [{ a: add(c, e, -along), b: add(c, e, along), ra: side, rb: side, bone: b, egg: true }],
    pose: (q) => eggOf(place, half, q),
  });
}
/** A trunk or a limb by its sections: loft([[place, wide, front, back], ...]). `wide` is half its width at the place, `front` and `back` how far the skin lies before and behind it. The sections lead into each other and never overshoot. `square` 2 makes ellipses, 3 nearly boxes. `ends` is how far it is round past the first and the last place. */
export const loft = (rows, { square = 2.2, ends = [0.03, 0.03] } = {}) => loftOf(rows, square, ends);
const undo = (M) => {
  const [a, b, c, d, e, f, g, h, i, x, y, z] = M;
  return [
    a,
    d,
    g,
    b,
    e,
    h,
    c,
    f,
    i,
    -(a * x + d * y + g * z),
    -(b * x + e * y + h * z),
    -(c * x + f * y + i * z),
  ];
};
function loftOf(rows, n, ends, at) {
  const P = rows.map(([p]) => spot(p)),
    A = P[0],
    m = P.length,
    long = len(sub(P[m - 1], A)),
    d = unit(sub(P[m - 1], A)),
    f = facing(d, 0),
    s = cross(d, f),
    T = P.map((p) => dot(sub(p, A), d)),
    own = rows.map(([p]) => boneOf(p));
  const C = [
    P.map((p) => dot(sub(p, A), s)),
    P.map((p) => dot(sub(p, A), f)),
    ...[1, 2, 3].map((k) => rows.map((r) => r[k] ?? r[k - 1])),
  ]; // sideways, forward, half width, front, back
  const S = C.map((c) =>
    c.map((_, i) => {
      const a = i ? (c[i] - c[i - 1]) / (T[i] - T[i - 1]) : undefined,
        b = i < m - 1 ? (c[i + 1] - c[i]) / (T[i + 1] - T[i]) : undefined;
      if (a === undefined) return b;
      if (b === undefined) return a;
      return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
    }),
  );
  const flat = (x, y, z) => {
    const q0 = x - A[0],
      q1 = y - A[1],
      q2 = z - A[2],
      t = q0 * d[0] + q1 * d[1] + q2 * d[2],
      u = q0 * s[0] + q1 * s[1] + q2 * s[2],
      v = q0 * f[0] + q1 * f[1] + q2 * f[2],
      over = t < 0 ? -t : t > long ? t - long : 0,
      c = t < 0 ? 0 : t > long ? long : t;
    let i = 0;
    while (i < m - 2 && c > T[i + 1]) i++;
    const l = T[i + 1] - T[i],
      k = (c - T[i]) / l,
      k2 = k * k,
      k3 = k2 * k,
      h0 = 2 * k3 - 3 * k2 + 1,
      h1 = (k3 - 2 * k2 + k) * l,
      h2 = 3 * k2 - 2 * k3,
      h3 = (k3 - k2) * l,
      pick = (j) => h0 * C[j][i] + h1 * S[j][i] + h2 * C[j][i + 1] + h3 * S[j][i + 1];
    const w = pick(2),
      fore = v - pick(1),
      r = fore >= 0 ? pick(3) : pick(4),
      e = ends[t < 0 ? 0 : 1],
      X = Math.abs(u - pick(0)) / w,
      Z = Math.abs(fore) / r,
      E = over / e,
      sum = X ** n + Z ** n + (E ? E ** n : 0),
      small = Math.min(w, r);
    if (sum < 1e-4) return -small;
    const k0 = sum ** (1 / n),
      g = Math.hypot(X ** (n - 1) / w, Z ** (n - 1) / r, E ? E ** (n - 1) / e : 0) * k0 ** (1 - n);
    return Math.max(-small, (k0 - 1) / g);
  };
  const Ms = at ? rows.map(([p], i) => (own[i] ? at(own[i], p.share, p.part) : undefined)) : [],
    same = !at || Ms.every((M) => M && M.every((v, k) => Math.abs(v - Ms[0][k]) < 1e-9)),
    B = at ? Ms.map((M) => (M ? undo(M) : undefined)) : [],
    put = (p, i) => (Ms[i] ? apply(Ms[i], p) : p);
  let distance = flat;
  if (at && same) {
    const M = B[0];
    distance = (x, y, z) =>
      flat(
        M[0] * x + M[1] * y + M[2] * z + M[9],
        M[3] * x + M[4] * y + M[5] * z + M[10],
        M[6] * x + M[7] * y + M[8] * z + M[11],
      );
  } else if (at)
    distance = (x, y, z) => {
      let a = 0,
        b = 0,
        c = 0,
        w = 0;
      for (let i = 0; i < m; i++) {
        const M = B[i],
          px = M ? M[0] * x + M[1] * y + M[2] * z + M[9] : x,
          py = M ? M[3] * x + M[4] * y + M[5] * z + M[10] : y,
          pz = M ? M[6] * x + M[7] * y + M[8] * z + M[11] : z,
          t = (px - A[0]) * d[0] + (py - A[1]) * d[1] + (pz - A[2]) * d[2],
          e = t - T[i],
          h = Math.max(
            1e-6,
            1 - (e < 0 ? (i ? -e / (T[i] - T[i - 1]) : 0) : i < m - 1 ? e / (T[i + 1] - T[i]) : 0),
          ),
          k = h * h * (3 - 2 * h);
        a += k * px;
        b += k * py;
        c += k * pz;
        w += k;
      }
      return flat(a / w, b / w, c / w);
    };
  const mid = P.map((p, i) => put(p, i)),
    R = rows.map((r) => 1.05 * Math.max(r[1], r[2], r[3] ?? r[2]) + 0.01),
    thick = rows.map((r) => Math.min(r[1], ((r[2] ?? r[1]) + (r[3] ?? r[2])) / 2)),
    side = rows.map((r, i) => Math.max(0, r[1] - thick[i]));
  const limbs = P.slice(1).flatMap((_, i) =>
    [-1, 1].map((w) => ({
      a: put(add(P[i], s, w * side[i]), i),
      b: put(add(P[i + 1], s, w * side[i + 1]), i + 1),
      ra: thick[i],
      rb: thick[i + 1],
      bone: own[i] ?? own[i + 1],
    })),
  );
  return make(distance, {
    leaf: true,
    box: around(
      [
        ...mid,
        add(mid[0], sub(mid[0], mid[1]), ends[0] / (T[1] - T[0])),
        add(mid[m - 1], sub(mid[m - 1], mid[m - 2]), ends[1] / (T[m - 1] - T[m - 2])),
      ],
      [...R, R[0], R[m - 1]],
    ),
    bones: [...new Set(own.filter(Boolean))],
    limbs,
    pose: (q) => loftOf(rows, n, ends, q),
  });
}
/** Forms that flow into each other over `soft` metres. Forms in a list flow into the rest, but not into each other. */
export function blend(soft, ...given) {
  const melt = given.filter((f) => !Array.isArray(f)),
    apart = given.filter(Array.isArray).flat(),
    all = [...melt, ...apart],
    grown = soft / 4;
  for (const f of all)
    if (!f?.isForm)
      throw new Error('blend: takes how softly, in metres, and then forms or lists of forms');
  return make(joined(soft, melt, apart), {
    box: {
      min: [0, 1, 2].map((i) => Math.min(...all.map((f) => f.box.min[i])) - grown),
      max: [0, 1, 2].map((i) => Math.max(...all.map((f) => f.box.max[i])) + grown),
    },
    bones: [...new Set(all.flatMap((f) => f.bones))],
    limbs: all.flatMap((f) => f.limbs),
    pose: (q) =>
      blend(soft, ...melt.map((f) => f.pose(q)), ...(apart.length ? [apart.map((f) => f.pose(q))] : [])),
    /** Only the pieces that hang on these bones. */
    only: (bones) => {
      const pick = (list) =>
        list
          .map((f) => (f.leaf ? (f.bones.some((b) => bones.has(b)) ? f : undefined) : f.only(bones)))
          .filter(Boolean);
      const m = pick(melt),
        a = pick(apart);
      return m.length + a.length ? blend(soft, ...m, ...(a.length ? [a] : [])) : undefined;
    },
  });
}
/** The distance alone. `near` gives a shorter one that answers the same within `r` of a place. */
function joined(soft, melt, apart) {
  const join = (a, b) => {
    const h = soft - Math.abs(a - b);
    return h > 0 ? Math.min(a, b) - (h * h) / (4 * soft) : Math.min(a, b);
  };
  const f = (x, y, z) => {
    let d = Infinity;
    for (let i = 0; i < melt.length; i++) d = join(d, melt[i](x, y, z));
    if (!apart.length) return d;
    let best = d;
    for (let i = 0; i < apart.length; i++) {
      const e = join(d, apart[i](x, y, z));
      if (e < best) best = e;
    }
    return best;
  };
  f.near = (x, y, z, r) => {
    const d = [...melt, ...apart].map((g) => g(x, y, z)),
      lim = Math.min(...d) + 2.3 * r + soft,
      keep = (list, o) =>
        list.filter((_, i) => d[o + i] <= lim).map((g) => (g.near ? g.near(x, y, z, r) : g));
    const m = keep(melt, 0),
      a = keep(apart, melt.length);
    return m.length + a.length === 1 ? (m[0] ?? a[0]) : joined(soft, m, a);
  };
  return f;
}
/** The same form that much thicker. */
export const grow = (f, by, share) => {
  const more = share ? (x, y, z) => by * share(x, y, z) : () => by;
  return make((x, y, z) => f(x, y, z) - more(x, y, z), {
    box: { min: f.box.min.map((v) => v - by), max: f.box.max.map((v) => v + by) },
    bones: f.bones,
    limbs: f.limbs.map((l) => ({ ...l, ra: l.ra + by, rb: l.rb + by })),
    near:
      f.near &&
      ((x, y, z, r) => {
        const g = f.near(x, y, z, r);
        return (a, b, c) => g(a, b, c) - more(a, b, c);
      }),
    pose: (q) => grow(f.pose(q), by, share),
  });
};
/** Only what lies between two heights. */
export const within = (f, { y: [lo, hi] = [-9, 9], x: [left, right] = [-9, 9] }) =>
  make((x, y, z) => Math.max(f(x, y, z), lo - y, y - hi, left - x, x - right), {
    box: {
      min: [Math.max(left, f.box.min[0]), Math.max(lo, f.box.min[1]), f.box.min[2]],
      max: [Math.min(right, f.box.max[0]), Math.min(hi, f.box.max[1]), f.box.max[2]],
    },
    bones: f.bones,
    limbs: f.limbs,
    near:
      f.near &&
      ((x, y, z, r) => {
        const g = f.near(x, y, z, r);
        return (a, b, c) => Math.max(g(a, b, c), lo - b, b - hi, left - a, a - right);
      }),
    pose: () => {
      throw new Error('within: a cut form cannot be bent, bend its skin');
    },
  });
export const slope = (what, x, y, z, e = 1e-5) => {
  const g = [
    what(x + e, y, z) - what(x - e, y, z),
    what(x, y + e, z) - what(x, y - e, z),
    what(x, y, z + e) - what(x, y, z - e),
  ];
  const l = Math.hypot(g[0], g[1], g[2]) || 1;
  return [g[0] / l, g[1] / l, g[2] / l, l / (2 * e)];
};
/** The same from a value already known: three more questions instead of six. */
export const slope3 = (what, x, y, z, v, e = 2e-5) => {
  const a = what(x + e, y, z) - v,
    b = what(x, y + e, z) - v,
    c = what(x, y, z + e) - v,
    l = Math.sqrt(a * a + b * b + c * c) || 1;
  return [a / l, b / l, c / l, l / e];
};
/** Where the surface is, going `toward` from a place inside. */
export function surfaceOf(what, from, toward) {
  const o = spot(from),
    d = way(toward),
    far = len(sub(what.box.max, what.box.min)) + len(sub(o, what.box.min));
  let inside;
  for (let t = 0; t <= far; ) {
    const v = what(o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t);
    if (v <= 0) inside = t;
    else if (inside !== undefined) {
      let [a, b] = [inside, t];
      for (let k = 0; k < 30; k++) {
        const m = (a + b) / 2;
        if (what(o[0] + d[0] * m, o[1] + d[1] * m, o[2] + d[2] * m) <= 0) a = m;
        else b = m;
      }
      const p = add(o, d, a);
      return new Place(p, slope(what, ...p).slice(0, 3), undefined);
    }
    t += Math.max(Math.abs(v) * 0.9, 0.0002);
  }
  throw new Error(`the form has no surface that way from ${o.map((n) => Math.round(n * 1000) / 1000)}`);
}
export { facing, roundOf };
