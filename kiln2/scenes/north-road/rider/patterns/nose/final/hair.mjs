// Hair as tapered ribbons that grow out of the skin. Brows, lashes, beard and head hair are one word with other numbers.

import { clamp, mix, step } from './field.mjs';
import { EYE } from './head.mjs';
import { hash } from './sheet.mjs';

const unit = (v) => {
    const l = Math.hypot(...v) || 1;
    return v.map((q) => q / l);
  },
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k],
  num = (v, ...a) => (typeof v === 'function' ? v(...a) : v);
const slope = (f, p, e = 0.3) =>
  unit(
    [0, 1, 2].map(
      (k) => f(...p.map((v, i) => (i === k ? v + e : v))) - f(...p.map((v, i) => (i === k ? v - e : v))),
    ),
  );
/** Roots strewn over a skin: as many as asked, thicker where `where` is high, never closer than `gap`. */
export function scatter(
  { positions: P, normals: N, indices: I, standard: S = P },
  where,
  { count, gap = 0.5, seed = 1 },
) {
  const n = P.length / 3,
    W = new Float32Array(n);
  for (let i = 0; i < n; i++) W[i] = where(S[i * 3], S[i * 3 + 1], S[i * 3 + 2]);
  const sum = [0],
    tri = [];
  let total = 0;
  for (let t = 0; t < I.length; t += 3) {
    const [a, b, c] = [I[t], I[t + 1], I[t + 2]],
      w = (W[a] + W[b] + W[c]) / 3;
    if (w <= 0.01) continue;
    const u = [0, 1, 2].map((k) => P[b * 3 + k] - P[a * 3 + k]),
      v = [0, 1, 2].map((k) => P[c * 3 + k] - P[a * 3 + k]);
    total += (Math.hypot(...cross(u, v)) / 2) * w;
    sum.push(total);
    tri.push(t);
  }
  const grid = new Map(),
    key = (p) => p.map((v) => Math.floor(v / gap)).join(),
    out = [];
  let tries = 0;
  while (out.length < count && tries < count * 6) {
    const k = tries++,
      r = hash(k, seed, 1) * total;
    let lo = 0,
      hi = tri.length;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (sum[m] <= r) lo = m;
      else hi = m;
    }
    const t = tri[lo];
    let u = hash(k, seed, 2),
      v = hash(k, seed, 3);
    if (u + v > 1) {
      u = 1 - u;
      v = 1 - v;
    }
    const at = (A) =>
        [0, 1, 2].map(
          (c) => A[I[t] * 3 + c] * (1 - u - v) + A[I[t + 1] * 3 + c] * u + A[I[t + 2] * 3 + c] * v,
        ),
      p = at(P),
      c = p.map((q) => Math.floor(q / gap));
    let free = true;
    for (let i = -1; i <= 1 && free; i++)
      for (let j = -1; j <= 1 && free; j++)
        for (let l = -1; l <= 1 && free; l++)
          for (const q of grid.get(`${c[0] + i},${c[1] + j},${c[2] + l}`) ?? [])
            if (Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) < gap) {
              free = false;
              break;
            }
    if (!free) continue;
    const id = key(p);
    grid.has(id) ? grid.get(id).push(p) : grid.set(id, [p]);
    out.push({ p, n: unit(at(N)), k, own: S === P ? undefined : { p, std: at(S) } });
  }
  return { roots: out, tries, area: total };
}
/** One ribbon from each root. comb: which way it lies; lift: degrees off the skin; long and wide in mm; curl: how much it wanders. */
export function grow(
  field,
  roots,
  {
    comb,
    lift = 30,
    long = 8,
    wide = 0.2,
    parts = 2,
    curl = 0.25,
    colour,
    over = 0.35,
    droop = 0.35,
    seed = 1,
    free = false,
    tipWide = 0.12,
    clump = 0,
    tuft = 5,
  },
) {
  // strands of one tuft lean towards its middle, more so at their tips: hair without this looks like fur
  const heart = (p) => {
    const c = p.map((v) => Math.floor(v / tuft));
    return c.map((v, i) => (v + 0.15 + 0.7 * hash(c[0], c[1] * 7 + c[2], i + seed)) * tuft);
  };
  const pos = [],
    nor = [],
    col = [],
    idx = [],
    root = [];
  for (const { p, n, k, own } of roots) {
    const h = (c) => hash(k, seed + 17, c),
      L = num(long, p, n, own) * (0.72 + 0.5 * h(1)),
      w0 = num(wide, p) * (0.75 + 0.5 * h(2)),
      up = (num(lift, p, own) * (0.7 + 0.6 * h(3)) * Math.PI) / 180;
    let q = p,
      m = n,
      dir = unit(own?.dir ?? comb(p, n, own)),
      a = up;
    const base = pos.length / 3,
      tint = colour(h(4), h(5), p),
      turnBy = (h(6) - 0.5) * 2 * curl,
      twist = (h(7) - 0.5) * 1.1,
      mine = clump ? heart(p) : null;
    for (let s = 0; s <= parts; s++) {
      const t = s / parts;
      if (own?.path) {
        dir = unit(own.path(t, h));
      } else {
        const c = s ? comb(q, m, own) : dir;
        let flat = unit(add(c, m, -dot(c, m)));
        if (mine && s) {
          const to = add(mine, q, -1),
            d2 = add(to, m, -dot(to, m)),
            l2 = Math.hypot(...d2);
          if (l2 > 0.05) flat = unit(add(flat, d2, (clump * (s / parts)) / Math.max(l2, 1)));
        }
        const side = cross(m, flat);
        flat = unit(add(flat, side, turnBy * (1 + 1.3 * t) + curl * (hash(k, s, 9) - 0.5)));
        dir = unit([0, 1, 2].map((i) => flat[i] * Math.cos(a) + m[i] * Math.sin(a)));
      }
      const across = unit(cross(dir, own?.path ? [0, 0, 1] : m)),
        face = unit([0, 1, 2].map((i) => m[i] * 0.85 + across[i] * twist + dir[i] * 0.12)),
        w = s === parts ? 0 : w0 * mix(1, tipWide * 2, t * t),
        shade = 0.62 + 0.38 * Math.min(1, t * 1.6),
        c = tint.map((v) => v * shade);
      if (w) {
        pos.push(...add(q, across, w / 2), ...add(q, across, -w / 2));
        nor.push(...face, ...face);
        col.push(...c, ...c);
        root.push(p, p);
      } else {
        pos.push(...q);
        nor.push(...face);
        col.push(...c);
        root.push(p);
      }
      if (s < parts) {
        q = add(q, dir, L / parts);
        if (!free) {
          const d = field(...q),
            g = slope(field, q);
          m = g;
          const want = over * (1 + s);
          if (d < want) q = add(q, g, want - d);
        }
        a *= 1 - droop;
      }
    }
    for (let s = 0; s < parts; s++) {
      const b = base + s * 2;
      if (s === parts - 1) idx.push(b, b + 2, b + 1);
      else idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
    } // the side that is wound outwards must be the side the normals point to: a two-sided material turns the normals of the other one
  }
  for (let t = 0; t < idx.length; t += 3) {
    const [i, j, k] = [idx[t], idx[t + 1], idx[t + 2]],
      at = (L, v) => L.slice(v * 3, v * 3 + 3),
      f = cross(add(at(pos, j), at(pos, i), -1), add(at(pos, k), at(pos, i), -1));
    if (dot(f, add(add(at(nor, i), at(nor, j)), at(nor, k))) < 0) {
      idx[t + 1] = k;
      idx[t + 2] = j;
    }
  }
  return {
    positions: Float32Array.from(pos),
    normals: Float32Array.from(nor),
    colours: Float32Array.from(col),
    indices: Uint32Array.from(idx),
    roots: root,
    count: roots.length,
  };
}
/** Roots along the edge of a lid, each with its own curved way: out, then up (or down for the lower lid). */
export function lashes(head, side, upper) {
  const N = upper ? 96 : 46,
    G = upper ? 4 : 3,
    out = [];
  for (let i = 0; i < N; i++) {
    const t = (i + 0.5 + 1.3 * (hash(i, 3, side + 2) - 0.5)) / N,
      gx = upper ? mix(-10.5, 13.2, t) : mix(-8, 12.6, t),
      row = hash(i, 5, side + 2),
      v = upper ? head.upperLid(gx) + 0.15 + 0.5 * row : head.lowerLid(gx) - 0.35 - 0.4 * row,
      r = 13.5,
      z = Math.sqrt(Math.max(1, r * r - gx * gx - v * v));
    let p = head.straight([side * (EYE.at[0] + gx), EYE.at[1] + v, EYE.at[2] + z]);
    for (let k = 0; k < 4; k++) {
      const d = head.field(...p),
        g = slope(head.field, p, 0.05);
      p = add(p, g, -d);
    }
    const fan = clamp(gx / 13, -1, 1),
      group = Math.floor((i + 1.5 * hash(i, 11, side + 2)) / G),
      mid = upper ? mix(-10.5, 13.2, ((group + 0.5) * G) / N) : mix(-8, 12.6, ((group + 0.5) * G) / N),
      lean = 0.36 * fan + 0.34 * (hash(group, 1, side + 2) - 0.5) + 0.08 * (hash(i, 7, 1) - 0.5),
      pull = (upper ? 0.2 : 0.34) * (mid - gx),
      droop = 0.3 * (hash(group, 2, side + 2) - 0.5),
      long =
        (upper ? mix(5.4, 8.8, step(-8, 9, gx)) : mix(2.6, 4.4, step(-6, 9, gx))) *
        (0.62 + 0.5 * hash(i, 9, side + 3)) *
        (hash(group, 4, side + 2) > 0.8 ? 0.75 : 1);
    out.push({
      p,
      n: [(side * gx) / r, v / r, z / r],
      k: i + 400 * (side + 1) + (upper ? 0 : 200),
      own: {
        long,
        dir: [0, 0, 1],
        path: (s) =>
          upper
            ? [
                side * (lean * (0.5 + 0.9 * s) + pull * (0.3 + s)),
                mix(-0.5, 1.3, s) + droop,
                mix(1, 0.4, s),
              ]
            : [
                side * (lean * (0.5 + 1.1 * s) + pull * (0.3 + s)),
                mix(-0.95, 0.15, s) + droop,
                mix(0.7, 1, s),
              ],
      },
    });
  }
  return out;
}
/** Hair follows the skin: where the root goes and how the skin turns there, the whole strand goes too. */
export function follow(move, { positions: P, roots }) {
  const seen = new Map(),
    d = new Float32Array(P.length),
    e = 0.3;
  for (let i = 0; i < roots.length; i++) {
    const r = roots[i];
    let f = seen.get(r);
    if (!f) {
      const o = move(...r),
        J = [0, 1, 2].map((k) =>
          unit(move(...r.map((v, j) => (j === k ? v + e : v))).map((v, j) => v - o[j])),
        );
      const a = J[0],
        b = unit(add(J[1], a, -dot(J[1], a))),
        c = cross(a, b);
      f = { o, a, b, c, still: Math.hypot(o[0] - r[0], o[1] - r[1], o[2] - r[2]) < 1e-3 };
      seen.set(r, f);
    }
    if (f.still) continue;
    const v = [P[i * 3] - r[0], P[i * 3 + 1] - r[1], P[i * 3 + 2] - r[2]];
    for (let c = 0; c < 3; c++)
      d[i * 3 + c] = f.o[c] + f.a[c] * v[0] + f.b[c] * v[1] + f.c[c] * v[2] - P[i * 3 + c];
  }
  return d;
}
