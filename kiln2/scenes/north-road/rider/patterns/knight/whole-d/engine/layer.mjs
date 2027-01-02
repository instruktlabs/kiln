// layer(form, { off, thick, open, ... }, look): a garment cut from a form. It is one shell, so a sleeve grows out of the coat and hose have a seat. Here it is meshed, cut open, pulled taut, laid flat and given its thickness.
import {
  add,
  apply,
  Bone,
  cross,
  dot,
  Place,
  pose,
  spot,
  sub,
  swing,
  Thing,
  unit,
  way,
} from './base.mjs';
import { grow, slope3, within } from './forms.mjs';
import { even, levelSet, quick } from './mesh.mjs';

const KNOWN = [
  'off',
  'thick',
  'open',
  'slit',
  'on',
  'belt',
  'full',
  'pose',
  'detail',
  'seen',
  'armhole',
  'hem',
  'taut',
  'soft',
  'pressed',
  'slip',
  'close',
  'folds',
  'calm',
  'buckle',
  'gape',
  'over',
];
export class Layer extends Thing {
  constructor(form, o, look) {
    super('layer');
    for (const k of Object.keys(o))
      if (!KNOWN.includes(k)) throw new Error(`layer takes ${KNOWN.join(', ')}, not "${k}"`);
    if (!form?.isForm)
      throw new Error(
        'layer: needs a form first, such as layer(blend(0.03, torso, arms), { ... }, linen)',
      );
    if (!(o.thick > 0)) throw new Error('layer: needs `thick`, in metres');
    if (!look?.isLook) throw new Error('layer: needs a look last');
    Object.assign(this, {
      form,
      o: { off: 0.004, open: [], detail: 0.012, seen: '+z', hem: 0.03, taut: 60, full: [], ...o },
      look,
    });
  }
}
export const layer = (form, o, look) => new Layer(form, o, look);

/** Where it ends: a place on a bone cuts straight across that bone; [place, '-y'] leaves out what lies that way from the place. */
function openings(list, q) {
  return list.map((v) => {
    const [p, d] =
        Array.isArray(v) && (v[0] instanceof Place || Array.isArray(v[0]))
          ? [v[0], way(v[1])]
          : [v, undefined],
      b = p instanceof Place && p.of instanceof Bone ? p.of : undefined,
      M = b && q(b, p.share, p.part ?? 1),
      c = M ? apply(M, spot(p)) : spot(p),
      to = d ?? unit(swing(M, b.way)),
      near = d ? 9 : 0.13;
    return {
      c,
      to,
      past: (x, y, z) => {
        const e = [x - c[0], y - c[1], z - c[2]],
          s = dot(e, to);
        return near < 9 &&
          Math.hypot(
            ...sub(
              e,
              to.map((k) => k * s),
            ),
          ) > near
          ? -1
          : s;
      },
    };
  });
}
/** Cuts a skin along f = 0 and keeps what lies below 0. Points near the line go onto it, longer sides are divided, so the new edge is clean. */
export function slice(P, I, f) {
  const X = Array.from(P),
    F = Array.from({ length: P.length / 3 }, (_, i) => f(P[i * 3], P[i * 3 + 1], P[i * 3 + 2])),
    near = Array.from({ length: F.length }, () => new Set());
  for (let t = 0; t < I.length; t += 3)
    for (let k = 0; k < 3; k++) {
      near[I[t + k]].add(I[t + ((k + 1) % 3)]);
      near[I[t + k]].add(I[t + ((k + 2) % 3)]);
    }
  const rim = (i) => P[i * 3] === 0;
  for (let i = 0; i < near.length; i++) {
    let best = 0.42,
      to = -1;
    for (const j of near[i])
      if (F[i] * F[j] < 0 && (!rim(i) || rim(j))) {
        const t = F[i] / (F[i] - F[j]);
        if (t < best) {
          best = t;
          to = j;
        }
      }
    if (to >= 0) {
      for (let c = 0; c < 3; c++) X[i * 3 + c] += (X[to * 3 + c] - X[i * 3 + c]) * best;
      F[i] = 0;
    }
  }
  const mid = new Map(),
    n = F.length,
    cut = (a, b) => {
      const k = a < b ? a * n + b : b * n + a;
      if (!mid.has(k)) {
        const t = F[a] / (F[a] - F[b]);
        mid.set(k, F.length);
        for (let c = 0; c < 3; c++) X.push(X[a * 3 + c] + (X[b * 3 + c] - X[a * 3 + c]) * t);
        F.push(0);
      }
      return mid.get(k);
    },
    out = [];
  for (let t = 0; t < I.length; t += 3) {
    let v = [I[t], I[t + 1], I[t + 2]];
    const up = v.filter((i) => F[i] > 0).length,
      down = v.filter((i) => F[i] < 0).length;
    if (!down) continue;
    if (!up) {
      out.push(...v);
      continue;
    }
    if (up + down === 2) {
      while (F[v[0]] !== 0) v = [v[1], v[2], v[0]];
      const m = cut(v[1], v[2]);
      out.push(...(F[v[1]] < 0 ? [v[0], v[1], m] : [v[0], m, v[2]]));
      continue;
    }
    const one = up === 1 ? 1 : -1;
    while (Math.sign(F[v[0]]) !== one) v = [v[1], v[2], v[0]];
    const p = cut(v[0], v[1]),
      q = cut(v[2], v[0]);
    if (one < 0) out.push(v[0], p, q);
    else out.push(p, v[1], v[2], p, v[2], q);
  }
  const id = new Map(),
    Q = [],
    J = out.map((i) => {
      if (!id.has(i)) {
        id.set(i, id.size);
        Q.push(X[i * 3], X[i * 3 + 1], X[i * 3 + 2]);
      }
      return id.get(i);
    });
  return { P: Float64Array.from(Q), I: Int32Array.from(J) };
}
export const ringsOf = (I, n) => {
  const s = Array.from({ length: n }, () => new Set());
  for (let t = 0; t < I.length; t += 3)
    for (let k = 0; k < 3; k++) {
      s[I[t + k]].add(I[t + ((k + 1) % 3)]);
      s[I[t + k]].add(I[t + ((k + 2) % 3)]);
    }
  return s.map((v) => Int32Array.from(v));
};
/** The sides that only one triangle has, as they run round it: [a, b, a, b, ...]. */
export function edgesOpen(I, n) {
  const e = new Map();
  for (let t = 0; t < I.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = I[t + k],
        b = I[t + ((k + 1) % 3)],
        key = a < b ? a * n + b : b * n + a;
      e.has(key) ? e.set(key, 0) : e.set(key, [a, b]);
    }
  return [...e.values()].filter(Boolean).flat();
}
export function smooth(P, I) {
  const N = new Float64Array(P.length);
  for (let t = 0; t < I.length; t += 3) {
    const [a, b, c] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3],
      ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2],
      x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx;
    for (const v of [a, b, c]) {
      N[v] += x;
      N[v + 1] += y;
      N[v + 2] += z;
    }
  }
  for (let i = 0; i < N.length; i += 3) {
    const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1;
    N[i] /= l;
    N[i + 1] /= l;
    N[i + 2] /= l;
  }
  return N;
}

/** The shell of a layer, its left half: meshed on the form, cut open, and pulled taut over the hollows of the form, as cloth lies. */
export function cutOut(L, note = () => {}) {
  const { o } = L,
    q = pose(o.pose ?? []),
    form = L.form.pose(q),
    ends = openings(o.open, q),
    grown = grow(form, o.off + o.thick / 2),
    lo = Math.max(-9, ...ends.filter((e) => e.to[1] < -0.9).map((e) => e.c[1] - 0.02)),
    hi = Math.min(9, ...ends.filter((e) => e.to[1] > 0.9).map((e) => e.c[1] + 0.02)),
    box = {
      min: [-0.03, Math.max(lo, grown.box.min[1]) - 0.02, grown.box.min[2] - 0.02],
      max: [grown.box.max[0] + 0.02, Math.min(hi, grown.box.max[1]) + 0.02, grown.box.max[2] + 0.02],
    },
    middle = Object.assign(quick(grown, box, Math.max(0.004, o.detail * 0.45)), {
      box,
      isForm: true,
      bones: [],
      limbs: [],
    }),
    part = within(middle, { y: [lo, hi] });
  const raw = levelSet(part, Math.max(0.005, o.detail * 0.7), true),
    e = even(raw, raw.f, () => o.detail, { half: true, rounds: 5 });
  let { P, I } = e;
  for (const c of ends) ({ P, I } = slice(P, I, c.past));
  const n = P.length / 3,
    near = ringsOf(I, n),
    open = edgesOpen(I, n),
    isRim = (i) => P[i * 3] === 0,
    edge = new Map();
  for (let k = 0; k < open.length; k += 2) {
    const [a, b] = [open[k], open[k + 1]];
    if (isRim(a) && isRim(b)) continue;
    for (const [i, j] of [
      [a, b],
      [b, a],
    ])
      edge.set(i, [...(edge.get(i) ?? []), j]);
  }
  const plane = new Map(
    [...edge.keys()].map((i) => {
      const p = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
      return [i, ends.toSorted((a, b) => Math.abs(a.past(...p)) - Math.abs(b.past(...p)))[0]];
    }),
  );
  const floor = (x, y, z) => middle(x, y, z),
    step = 0.5; // it may stand off the form, never sink into it
  for (let r = 0; r < o.taut; r++) {
    const Q = P.slice();
    for (let i = 0; i < n; i++) {
      const own = edge.get(i),
        list = own ?? near[i];
      let x = 0,
        y = 0,
        z = 0,
        w = 0;
      for (const j of list) {
        const k = isRim(i) && !isRim(j) ? 2 : 1;
        x += k * Q[j * 3];
        y += k * Q[j * 3 + 1];
        z += k * Q[j * 3 + 2];
        w += k;
      }
      let p = [
        Q[i * 3] + step * (x / w - Q[i * 3]),
        Q[i * 3 + 1] + step * (y / w - Q[i * 3 + 1]),
        Q[i * 3 + 2] + step * (z / w - Q[i * 3 + 2]),
      ];
      if (isRim(i)) p[0] = 0;
      const v = floor(...p);
      if (v < 0) {
        const g = slope3(floor, ...p, v);
        let d = [g[0], g[1], g[2]];
        if (own) {
          const c = plane.get(i).to;
          d = add(d, c, -dot(d, c));
        }
        if (isRim(i)) d[0] = 0;
        p = add(p, d, -v / Math.max(0.4, g[3]));
      }
      if (own) {
        const c = plane.get(i),
          s = dot(sub(p, c.c), c.to);
        p = add(p, c.to, -s);
      }
      if (!isRim(i) && p[0] < 2e-4) p[0] = 2e-4;
      P.set(p, i * 3);
    }
  }
  note({ points: n, triangles: I.length / 3, 'open sides': open.length / 2 });
  return { P, I, q, form, ends };
}

/** How much the cloth faces the side a pattern is seen from, evened out. Where this is 0 front and back meet. */
export function facing({ P, I }, seen, rounds = 14) {
  const N = smooth(P, I),
    ax = way(seen),
    near = ringsOf(I, P.length / 3);
  const F = Float64Array.from(
    { length: P.length / 3 },
    (_, i) => N[i * 3] * ax[0] + N[i * 3 + 1] * ax[1] + N[i * 3 + 2] * ax[2],
  );
  for (let r = 0; r < rounds; r++) {
    const o = F.slice();
    for (let i = 0; i < F.length; i++) {
      let q = 2 * o[i];
      for (const j of near[i]) q += o[j];
      F[i] = q / (near[i].length + 2);
    }
  }
  return F;
}
/** Puts points where F is 0, so that a seam runs along sides of triangles and is no zigzag: near points move onto it, other sides get a new point. */
export function seamed({ P, I }, F, close = 0.3) {
  const n = P.length / 3,
    edge = new Uint8Array(n);
  {
    const e = edgesOpen(I, n);
    for (const i of e) edge[i] = 1;
  }
  for (let i = 0; i < n; i++) if (P[i * 3] === 0) edge[i] = 1;
  const Q = Array.from(P),
    G = Array.from(F),
    best = new Float64Array(n).fill(close),
    to = new Int32Array(n).fill(-1);
  for (let t = 0; t < I.length; t++) {
    const i = I[t],
      j = I[t - (t % 3) + ((t + 1) % 3)];
    for (const [a, b] of [
      [i, j],
      [j, i],
    ]) {
      if (F[a] * F[b] >= 0 || (edge[a] && !edge[b])) continue;
      const k = F[a] / (F[a] - F[b]);
      if (k < best[a]) {
        best[a] = k;
        to[a] = b;
      }
    }
  }
  for (let i = 0; i < n; i++)
    if (to[i] >= 0 && to[to[i]] !== i) {
      for (let c = 0; c < 3; c++)
        Q[i * 3 + c] = P[i * 3 + c] + best[i] * (P[to[i] * 3 + c] - P[i * 3 + c]);
      G[i] = 0;
    }
  const made = new Map(),
    cross2 = (i, j) => {
      const key = i < j ? i * n + j : j * n + i;
      if (!made.has(key)) {
        const k = G[i] / (G[i] - G[j]);
        made.set(key, G.length);
        for (let c = 0; c < 3; c++) Q.push(Q[i * 3 + c] + k * (Q[j * 3 + c] - Q[i * 3 + c]));
        G.push(0);
      }
      return made.get(key);
    },
    J = [];
  for (let t = 0; t < I.length; t += 3) {
    const v = [I[t], I[t + 1], I[t + 2]],
      cut = [0, 1, 2].map((k) => G[v[k]] * G[v[(k + 1) % 3]] < 0),
      many = cut.filter(Boolean).length;
    if (!many) {
      J.push(...v);
      continue;
    }
    if (many === 1) {
      const k = cut.indexOf(true),
        [a, b, c] = [v[k], v[(k + 1) % 3], v[(k + 2) % 3]],
        m = cross2(a, b);
      J.push(a, m, c, m, b, c);
      continue;
    }
    const k = (cut.indexOf(false) + 2) % 3,
      [a, b, c] = [v[k], v[(k + 1) % 3], v[(k + 2) % 3]],
      m = cross2(a, b),
      o = cross2(c, a);
    J.push(a, m, o, m, b, o, b, c, o);
  }
  return { P: Float64Array.from(Q), I: Int32Array.from(J), F: Float64Array.from(G) };
}
/** Lays the half flat: front and back (or inside and outside of a leg) are two cloths that meet along the seams. u runs sideways, v up, both in metres and the same on both sides of a seam. So a pattern drawn on them runs on over it. */
export function pattern({ P, I }, Rest, seen, armhole, F) {
  const n = P.length / 3,
    T = I.length / 3,
    N = smooth(P, I),
    ax = way(seen),
    side = new Int8Array(T),
    nb = Array.from({ length: T }, () => []),
    E = new Map(),
    flat = Math.abs(ax[2]) > 0.5 ? [0, 1] : [2, 1];
  for (let t = 0; t < T; t++) {
    let s = 0;
    for (let k = 0; k < 3; k++) {
      const i = I[t * 3 + k],
        j = I[t * 3 + ((k + 1) % 3)],
        key = i < j ? i * n + j : j * n + i;
      s += N[i * 3] * ax[0] + N[i * 3 + 1] * ax[1] + N[i * 3 + 2] * ax[2];
      if (E.has(key)) {
        nb[t].push(E.get(key));
        nb[E.get(key)].push(t);
      } else E.set(key, t);
    }
    side[t] = (F ? F[I[t * 3]] + F[I[t * 3 + 1]] + F[I[t * 3 + 2]] : s) >= 0 ? 1 : -1;
  }
  for (let r = 0; r < (F ? 0 : 14); r++) {
    let moved = 0;
    for (let t = 0; t < T; t++) {
      let s = 0;
      for (const o of nb[t]) s += side[o];
      if (nb[t].length > 1 && s * side[t] < 0) {
        side[t] *= -1;
        moved++;
      }
    }
    if (!moved) break;
  }
  {
    const seenT = new Uint8Array(T),
      groups = [];
    for (let s = 0; s < T; s++) {
      if (seenT[s]) continue;
      const g = [s];
      seenT[s] = 1;
      for (let q = 0; q < g.length; q++)
        for (const o of nb[g[q]])
          if (!seenT[o] && side[o] === side[s]) {
            seenT[o] = 1;
            g.push(o);
          }
      groups.push(g);
    }
    for (const g of groups) if (g.length < 0.04 * T) for (const t of g) side[t] *= -1;
  } // small islands go with what is round them
  const W = new Float64Array(T * 3),
    A = new Float64Array(T * 3),
    B = new Float64Array(T * 3),
    D = new Float64Array(n); // for each side of a triangle: its stiffness, and how far u and v should go along it
  const hand = Math.sign(ax[0] + ax[1] + ax[2]) * (flat[0] === 0 ? 1 : -1);
  for (let t = 0; t < T; t++) {
    const v = [0, 1, 2].map((k) => I[t * 3 + k]),
      p = v.map((i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]),
      f = v.map((i) => [Rest[i * 3 + flat[0]], Rest[i * 3 + flat[1]]]),
      e = sub(p[1], p[0]),
      d = sub(p[2], p[0]),
      l = Math.hypot(...e) || 1e-9,
      e1 = unit(e),
      nn = unit(cross(e, d)),
      e2 = cross(nn, e1),
      cx = dot(d, e1),
      cy = dot(d, e2) || 1e-9,
      c2 = [
        [0, 0],
        [l, 0],
        [cx, cy],
      ];
    const grad = (k) => {
        const g1 = (f[1][k] - f[0][k]) / l;
        return [g1, (f[2][k] - f[0][k] - g1 * cx) / cy];
      },
      [gx, gy] = [grad(0), grad(1)],
      s = side[t] * hand,
      a = s > 0 ? Math.atan2(gy[0] - gx[1], gx[0] + gy[1]) : Math.atan2(gx[1] + gy[0], gx[0] - gy[1]),
      [c, q] = [Math.cos(a), Math.sin(a)],
      U = s > 0 ? [c, -q] : [c, q],
      V = s > 0 ? [q, c] : [q, -c];
    for (let k = 0; k < 3; k++) {
      const [i, j, o] = [k, (k + 1) % 3, (k + 2) % 3],
        x = [c2[j][0] - c2[i][0], c2[j][1] - c2[i][1]],
        m = [c2[i][0] - c2[o][0], c2[i][1] - c2[o][1]],
        r = [c2[j][0] - c2[o][0], c2[j][1] - c2[o][1]],
        w = Math.min(
          8,
          Math.max(
            0.05,
            (m[0] * r[0] + m[1] * r[1]) / Math.max(1e-12, Math.abs(m[0] * r[1] - m[1] * r[0])),
          ),
        );
      W[t * 3 + k] = w;
      A[t * 3 + k] = U[0] * x[0] + U[1] * x[1];
      B[t * 3 + k] = V[0] * x[0] + V[1] * x[1];
      D[v[i]] += w;
      D[v[j]] += w;
    }
  }
  const solve = (G, fixed) => {
    const x = new Float64Array(n),
      b = new Float64Array(n),
      eps = 1e-6;
    for (let t = 0; t < T; t++)
      for (let k = 0; k < 3; k++) {
        const i = I[t * 3 + k],
          j = I[t * 3 + ((k + 1) % 3)],
          w = W[t * 3 + k] * G[t * 3 + k];
        b[i] -= w;
        b[j] += w;
      }
    const mul = (v, o) => {
        o.fill(0);
        for (let t = 0; t < T; t++)
          for (let k = 0; k < 3; k++) {
            const i = I[t * 3 + k],
              j = I[t * 3 + ((k + 1) % 3)],
              d = (v[i] - v[j]) * W[t * 3 + k];
            o[i] += d;
            o[j] -= d;
          }
        for (let i = 0; i < n; i++) {
          o[i] += eps * v[i];
          if (fixed?.(i)) o[i] = v[i];
        }
      },
      r = Float64Array.from(b, (v, i) => (fixed?.(i) ? 0 : v)),
      z = r.map((v, i) => v / (D[i] || 1)),
      p = z.slice(),
      Ap = new Float64Array(n);
    let rz = r.reduce((s, v, i) => s + v * z[i], 0);
    for (let k = 0; k < 900 && rz > 1e-14; k++) {
      mul(p, Ap);
      const al = rz / p.reduce((s, v, i) => s + v * Ap[i], 0);
      let nz = 0;
      for (let i = 0; i < n; i++) {
        x[i] += al * p[i];
        r[i] -= al * Ap[i];
        z[i] = r[i] / (D[i] || 1);
        nz += r[i] * z[i];
      }
      const be = nz / rz;
      rz = nz;
      for (let i = 0; i < n; i++) p[i] = z[i] + be * p[i];
    }
    return x;
  };
  const rim = (i) => P[i * 3] === 0,
    any = Array.from({ length: n }, (_, i) => i).some(rim),
    u = solve(A, any ? rim : undefined),
    v = solve(B);
  // how true it is: length of each side on the pattern against its length on the cloth
  let off = 0,
    most = 0;
  for (let t = 0; t < T; t++)
    for (let k = 0; k < 3; k++) {
      const i = I[t * 3 + k],
        j = I[t * 3 + ((k + 1) % 3)],
        l = Math.hypot(...[0, 1, 2].map((c) => P[i * 3 + c] - P[j * 3 + c])),
        s = Math.abs(Math.hypot(u[i] - u[j], v[i] - v[j]) / l - 1);
      off += s / T / 3;
      most = Math.max(most, s);
    }
  const seams = [];
  for (const [key, t] of E) {
    const [i, j] = [Math.floor(key / n), key % n];
    const two = nb[t].find(
      (o) =>
        [0, 1, 2].filter((k) => I[o * 3 + k] === i || I[o * 3 + k] === j).length === 2 &&
        side[o] !== side[t],
    );
    if (two !== undefined) seams.push(i, j);
  }
  const arm = armhole
      ? Uint8Array.from({ length: T }, (_, t) =>
          [0, 1, 2].reduce((s, k) => s + armhole([0, 1, 2].map((c) => Rest[I[t * 3 + k] * 3 + c])), 0) >
          0
            ? 1
            : 0,
        )
      : new Uint8Array(T),
    sewn = [];
  if (armhole)
    for (const [key, t] of E) {
      const [i, j] = [Math.floor(key / n), key % n],
        two = nb[t].find(
          (o) =>
            [0, 1, 2].filter((k) => I[o * 3 + k] === i || I[o * 3 + k] === j).length === 2 &&
            arm[o] !== arm[t],
        );
      if (two !== undefined) sewn.push(i, j);
    }
  const _near = ringsOf(I, n),
    signed = (F) => {
      const G = new Float64Array(n),
        A = new Float64Array(n);
      for (let t = 0; t < T; t++) {
        const v = [0, 1, 2].map((k) => I[t * 3 + k]),
          p = v.map((i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]),
          e = sub(p[1], p[0]),
          d = sub(p[2], p[0]),
          m = cross(e, d),
          a2 = Math.hypot(...m) || 1e-12,
          nn = m.map((c) => c / a2),
          g = [0, 0, 0];
        for (let k = 0; k < 3; k++) {
          const o = cross(nn, sub(p[(k + 2) % 3], p[(k + 1) % 3]));
          for (let c = 0; c < 3; c++) g[c] += (F[v[k]] * o[c]) / a2;
        }
        const l = Math.hypot(...g);
        for (const i of v) {
          G[i] += l * a2;
          A[i] += a2;
        }
      }
      return F.map((f, i) => Math.max(-0.08, Math.min(0.08, f / Math.max(0.5, G[i] / A[i]))));
    };
  const turn = signed(F ?? facing({ P, I }, seen));
  if (Math.abs(ax[0]) > 0.5) for (let i = 0; i < n; i++) if (N[i * 3 + 2] > 0) turn[i] = 0.08; // hose and boots are sewn behind only
  const sleeve = armhole
    ? Float64Array.from({ length: n }, (_, i) =>
        armhole([Rest[i * 3], Rest[i * 3 + 1], Rest[i * 3 + 2]]),
      )
    : new Float64Array(n).fill(1);
  return {
    u,
    v,
    chart: Uint8Array.from(side, (s, t) => (s > 0 ? 0 : 1) + 2 * arm[t]),
    seams,
    sewn,
    turn,
    sleeve,
    facts: { 'stretch mean %': +(100 * off).toFixed(1), 'most %': +(100 * most).toFixed(0) },
  };
}
/** How far each point is from the nearest of some sides, at most `far`. */
export function toLines(P, lines, far = 0.08) {
  const o = new Float64Array(P.length / 3).fill(far);
  for (let i = 0; i < o.length; i++) {
    const x = P[i * 3],
      y = P[i * 3 + 1],
      z = P[i * 3 + 2];
    let best = far * far;
    for (let k = 0; k < lines.length; k += 2) {
      const a = lines[k] * 3,
        b = lines[k + 1] * 3,
        ex = x - P[a],
        ey = y - P[a + 1],
        ez = z - P[a + 2];
      if (ex * ex + ey * ey + ez * ez > 4 * far * far) continue;
      const dx = P[b] - P[a],
        dy = P[b + 1] - P[a + 1],
        dz = P[b + 2] - P[a + 2],
        t = Math.min(1, Math.max(0, (ex * dx + ey * dy + ez * dz) / (dx * dx + dy * dy + dz * dz || 1))),
        d = (ex - dx * t) ** 2 + (ey - dy * t) ** 2 + (ez - dz * t) ** 2;
      if (d < best) best = d;
    }
    o[i] = Math.sqrt(best);
  }
  return o;
}

/** Both halves from one. Points on the middle line are shared, but not in front below `slit`: there the cloth is open. */
export function double({ P, I }, slit) {
  const n = P.length / 3,
    twin = new Int32Array(n),
    Q = Array.from(P),
    apart = (i) => slit !== undefined && P[i * 3 + 2] > 0 && P[i * 3 + 1] < slit - 1e-6;
  let c = n;
  for (let i = 0; i < n; i++) {
    if (P[i * 3] === 0 && !apart(i)) twin[i] = i;
    else {
      twin[i] = c++;
      Q.push(-P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
    }
  }
  const J = Array.from(I);
  for (let t = 0; t < I.length; t += 3) J.push(twin[I[t]], twin[I[t + 2]], twin[I[t + 1]]);
  const from = new Int32Array(c),
    right = new Uint8Array(c),
    all = new Int32Array(c);
  for (let i = 0; i < n; i++) {
    from[i] = i;
    from[twin[i]] = i;
    if (twin[i] !== i) right[twin[i]] = 1;
    all[i] = twin[i];
    all[twin[i]] = i;
  }
  return { P: Float64Array.from(Q), I: Int32Array.from(J), from, right, twin: all, half: I.length };
}

/**
 * Thickness: the outside, a round edge at every opening, and `hem` metres of cloth turned in behind it.
 * Each point of the result hangs on one point of the shell, so every pose of the shell gives a pose of the cloth.
 */
export function raise({ P: X, I, chart, rim }, { thick: T, hem, step }) {
  const n = X.length / 3,
    list = [],
    J = [],
    id = new Map(),
    put = (node, c, way, kind) => {
      const key = `${node} ${c} ${way}`;
      if (!id.has(key)) {
        id.set(key, list.length);
        list.push({ node, chart: c, way, kind });
      }
      return id.get(key);
    }; // way: degrees from the outside (0) over the edge (90) to the inside (180)
  for (let t = 0; t < I.length; t += 3)
    J.push(...[0, 1, 2].map((k) => put(I[t + k], chart[t / 3], 0, 0)));
  const of = new Map();
  for (let t = 0; t < I.length; t += 3)
    for (let k = 0; k < 3; k++) of.set(I[t + k] * n + I[t + ((k + 1) % 3)], chart[t / 3]);
  const open = edgesOpen(I, n),
    at = T > 0.004 ? [0, 60, 120, 180] : [0, 90, 180];
  for (let k = 0; k < open.length; k += 2) {
    const [a, b] = [open[k], open[k + 1]],
      c = of.get(a * n + b);
    for (let r = 0; r + 1 < at.length; r++) {
      const [p, q, s, u] = [
        put(a, c, at[r], 1),
        put(b, c, at[r], 1),
        put(b, c, at[r + 1], 1),
        put(a, c, at[r + 1], 1),
      ];
      J.push(q, p, u, q, u, s);
    }
  }
  for (let t = 0; t < I.length; t += 3) {
    const v = [I[t], I[t + 1], I[t + 2]];
    if (v.every((i) => rim[i] < hem))
      J.push(...[v[0], v[2], v[1]].map((i) => put(i, chart[t / 3], 180, 2)));
  }
  // the way out of the cloth at each open point
  const pairs = [];
  for (let k = 0; k < open.length; k += 2) pairs.push([open[k], open[k + 1]]);
  const near = ringsOf(I, n),
    links = [];
  near.forEach((r, i) => {
    for (const j of r) if (j > i) links.push(i, j);
  });
  const pose = (Y, N = smooth(Y, I), lift) => {
    const E = new Float64Array(n * 3);
    for (const [a, b] of pairs) {
      const d = [0, 1, 2].map((c) => Y[b * 3 + c] - Y[a * 3 + c]);
      for (const i of [a, b]) {
        const m = [N[i * 3], N[i * 3 + 1], N[i * 3 + 2]],
          o = cross(d, m);
        for (let c = 0; c < 3; c++) E[i * 3 + c] += o[c];
      }
    }
    for (const [a] of pairs) {
      const l = Math.hypot(E[a * 3], E[a * 3 + 1], E[a * 3 + 2]) || 1;
      for (let c = 0; c < 3; c++) E[a * 3 + c] /= l;
    }
    const room = new Float64Array(n).fill(1);
    for (let q = 0; q < links.length; q += 2) {
      const a = links[q] * 3,
        b = links[q + 1] * 3,
        d = [0, 1, 2].map((c) => Y[b + c] - Y[a + c]),
        l2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2,
        closer = d.reduce((t, v, c) => t + v * (N[b + c] - N[a + c]), 0);
      if (closer < 0) {
        const fits = (0.8 * l2) / (-closer * (T / 2));
        if (fits < 1) {
          room[a / 3] = Math.min(room[a / 3], Math.max(0.2, fits));
          room[b / 3] = Math.min(room[b / 3], Math.max(0.2, fits));
        }
      }
    } // in a tight fold the outside would cross over itself
    const Po = new Float64Array(list.length * 3),
      No = new Float64Array(list.length * 3);
    list.forEach((q, i) => {
      const k = q.node * 3,
        a = (q.way * Math.PI) / 180,
        [c0, s0] = [Math.cos(a), Math.sin(a)],
        in0 = q.kind === 2 && rim[q.node] > hem - step ? T - 0.0012 : 0;
      const h =
        (T / 2) * c0 * (c0 > 0 ? room[q.node] : 1) +
        in0 +
        (q.way === 0 && lift ? lift[i] * room[q.node] : 0);
      for (let c = 0; c < 3; c++) {
        Po[i * 3 + c] = Y[k + c] + N[k + c] * h + E[k + c] * (T / 2) * s0;
        No[i * 3 + c] = N[k + c] * c0 + E[k + c] * s0;
      }
    });
    return { P: Po, N: No };
  };
  return { list, I: Int32Array.from(J), pose };
}
