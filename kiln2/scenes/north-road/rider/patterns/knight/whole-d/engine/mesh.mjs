// A closed skin from a form, with even triangles whose width follows the thickness of the form, finer where it bends.
import Module from 'manifold-rider';
import { slope3 } from './forms.mjs';

const wasm = await Module();
wasm.setup();

/** The form for a mesher that asks everywhere: each small block only looks at the pieces that can matter in it. */
export function quick(what, box, cell) {
  const B = 4 * cell,
    r = (B * Math.sqrt(3)) / 2 + cell;
  const [x0, y0, z0] = box.min,
    [nx, ny, nz] = box.max.map((m, i) => Math.ceil((m - box.min[i]) / B) + 1);
  const seen = new Array(nx * ny * nz);
  return (x, y, z) => {
    const i = Math.floor((x - x0) / B),
      j = Math.floor((y - y0) / B),
      k = Math.floor((z - z0) / B);
    if (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz) return what(x, y, z);
    const c = i + nx * (j + ny * k);
    let f = seen[c];
    if (f === undefined) {
      const m = [x0 + (i + 0.5) * B, y0 + (j + 0.5) * B, z0 + (k + 0.5) * B],
        v = what(...m);
      f = seen[c] = Math.abs(v) > 1.3 * r ? v : what.near ? what.near(...m, r) : what;
    }
    return typeof f === 'number' ? f : f(x, y, z);
  };
}
/** `half`: only what lies at x >= 0, open along x = 0, for a body that is the same on both sides. */
export function levelSet(what, cell, half) {
  const box = {
    min: what.box.min.map((n, i) => (half && !i ? -4 * cell : n - 2 * cell)),
    max: what.box.max.map((n) => n + 2 * cell),
  };
  const f = quick(what, box, cell);
  const whole = wasm.Manifold.levelSet((p) => -f(p[0], p[1], p[2]), box, cell),
    mesh = (half ? whole.trimByPlane([1, 0, 0], 0) : whole).getMesh();
  if (half) {
    const P = Float64Array.from(mesh.vertProperties),
      I = [];
    for (let i = 0; i < P.length; i += 3) if (P[i] < 1e-6) P[i] = 0;
    for (let t = 0; t < mesh.triVerts.length; t += 3) {
      const v = [0, 1, 2].map((k) => mesh.triVerts[t + k]);
      if (v.some((i) => P[i * 3] > 0)) I.push(...v);
    }
    return { P, I: Int32Array.from(I), f };
  }
  return { P: Float64Array.from(mesh.vertProperties), I: Int32Array.from(mesh.triVerts), f };
}

/** How wide triangles should be at a place: a share of the thickness there, and finer near a joint. Worked out on a 4 mm grid, once a corner. */
export function sizeBy(what, joints, { round = 20, least = 0.0022, most = 0.011, grid = 0.004 } = {}) {
  const L = what.limbs.map((l) => {
    const d = l.b.map((n, i) => n - l.a[i]);
    return { ...l, d, l2: d[0] ** 2 + d[1] ** 2 + d[2] ** 2 || 1 };
  });
  const size = (x, y, z) => {
    let best = Infinity,
      thick = 0.02;
    for (const l of L) {
      const qx = x - l.a[0],
        qy = y - l.a[1],
        qz = z - l.a[2],
        t = Math.min(1, Math.max(0, (qx * l.d[0] + qy * l.d[1] + qz * l.d[2]) / l.l2)),
        r = l.ra + (l.rb - l.ra) * t,
        e = Math.sqrt((qx - l.d[0] * t) ** 2 + (qy - l.d[1] * t) ** 2 + (qz - l.d[2] * t) ** 2) - r;
      if (e < best) {
        best = e;
        thick = r;
      }
    }
    let s = (2 * Math.PI * thick) / round;
    for (const j of joints) {
      const e = Math.hypot(x - j.at[0], y - j.at[1], z - j.at[2]) / j.r;
      if (e < 2.2)
        s = Math.min(
          s,
          ((2 * Math.PI * j.r) / round) * (j.finer + (1 - j.finer) * Math.max(0, e - 1.2)),
        );
    }
    return Math.min(most, Math.max(least, s));
  };
  const box = what.box,
    n = [0, 1, 2].map((i) => Math.ceil((box.max[i] - box.min[i]) / grid) + 6),
    known = new Float32Array(n[0] * n[1] * n[2]);
  const corner = (i, j, k) => {
    const o = i + n[0] * (j + n[1] * k);
    if (!known[o])
      known[o] = size(
        box.min[0] + (i - 2) * grid,
        box.min[1] + (j - 2) * grid,
        box.min[2] + (k - 2) * grid,
      );
    return known[o];
  };
  return (x, y, z) => {
    const u = (x - box.min[0]) / grid + 2,
      v = (y - box.min[1]) / grid + 2,
      w = (z - box.min[2]) / grid + 2,
      i = Math.floor(u),
      j = Math.floor(v),
      k = Math.floor(w),
      a = u - i,
      b = v - j,
      c = w - k;
    if (i < 0 || j < 0 || k < 0 || i > n[0] - 2 || j > n[1] - 2 || k > n[2] - 2) return size(x, y, z);
    const row = (q, r) => corner(i, q, r) * (1 - a) + corner(i + 1, q, r) * a;
    return (
      (row(j, k) * (1 - b) + row(j + 1, k) * b) * (1 - c) +
      (row(j, k + 1) * (1 - b) + row(j + 1, k + 1) * b) * c
    );
  };
}

/** Split long edges, collapse short ones, turn edges that leave corners uneven, smooth, and put every point back on the form. */
/** With `half`, points at x = 0 stay there and the rim along x = 0 stays one line. */
export function even({ P, I }, what, size, { rounds = 7, half = false, log = () => {} } = {}) {
  let X = Array.from({ length: P.length / 3 }, (_, i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]);
  let T = Array.from({ length: I.length / 3 }, (_, i) => [I[i * 3], I[i * 3 + 1], I[i * 3 + 2]]);
  const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const put = (q, steps = 2) => {
    let p = q;
    const rim = half && p[0] === 0;
    for (let k = 0; k < steps; k++) {
      const v = what(p[0], p[1], p[2]);
      if (Math.abs(v) < 1e-7) break;
      const g = slope3(what, p[0], p[1], p[2], v);
      const s = v / Math.max(0.4, g[3]);
      p = [rim ? 0 : p[0] - g[0] * s, p[1] - g[1] * s, p[2] - g[2] * s];
    }
    if (half && !rim && p[0] < 2e-4) p[0] = 2e-4;
    return p;
  };
  const normal = (a, b, c) => {
    const ux = b[0] - a[0],
      uy = b[1] - a[1],
      uz = b[2] - a[2],
      vx = c[0] - a[0],
      vy = c[1] - a[1],
      vz = c[2] - a[2];
    return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
  };
  let S = X.map((p) => size(...p));
  for (let round = 0; round < rounds; round++) {
    // 1. split: every edge longer than 4/3 of what it should be gets a middle, all at once
    for (let pass = 0; pass < (round ? 1 : 2); pass++) {
      const mid = new Map(),
        n = X.length;
      const cut = (a, b) => {
        const k = a < b ? a * n + b : b * n + a;
        if (mid.has(k)) return mid.get(k);
        const long = far(X[a], X[b]) > (4 / 3) * 0.5 * (S[a] + S[b]);
        let m = -1;
        if (long) {
          m = X.length;
          const p = put(
            [0, 1, 2].map((i) => (X[a][i] + X[b][i]) / 2),
            1,
          );
          X.push(p);
          S.push(size(...p));
        }
        mid.set(k, m);
        return m;
      };
      const next = [];
      for (const [a, b, c] of T) {
        const ab = cut(a, b),
          bc = cut(b, c),
          ca = cut(c, a),
          k = (ab >= 0) + (bc >= 0) + (ca >= 0);
        if (!k) next.push([a, b, c]);
        else if (k === 3) next.push([a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]);
        else if (k === 1) {
          if (ab >= 0) next.push([a, ab, c], [ab, b, c]);
          else if (bc >= 0) next.push([b, bc, a], [bc, c, a]);
          else next.push([c, ca, b], [ca, a, b]);
        } else {
          const [p, q, r, x, y] =
            ab < 0 ? [c, a, b, ca, bc] : bc < 0 ? [a, b, c, ab, ca] : [b, c, a, bc, ab]; // x on pq, y on rp
          next.push([p, x, y]);
          if (far(X[x], X[r]) < far(X[y], X[q])) next.push([x, q, r], [x, r, y]);
          else next.push([x, q, y], [q, r, y]);
        }
      }
      T = next;
    }
    // 2. collapse: short edges, shortest first, never so that a triangle turns over or an edge gets too long
    const of = Array.from({ length: X.length }, () => []);
    T.forEach((t, i) => {
      for (const v of t) of[v].push(i);
    });
    const dead = new Uint8Array(T.length),
      gone = new Uint8Array(X.length),
      list = [];
    for (const [a, b, c] of T)
      for (const [p, q] of [
        [a, b],
        [b, c],
        [c, a],
      ])
        if (p < q) {
          const l = far(X[p], X[q]),
            s = 0.5 * (S[p] + S[q]);
          if (l < 0.8 * s) list.push([l / s, p, q]);
        }
    list.sort((u, v) => u[0] - v[0]);
    const ring = (v) => {
      const r = new Set();
      for (const t of of[v]) if (!dead[t]) for (const w of T[t]) if (w !== v) r.add(w);
      return r;
    };
    for (const [, a, b] of list) {
      if (gone[a] || gone[b]) continue;
      if (far(X[a], X[b]) >= 0.8 * 0.5 * (S[a] + S[b])) continue;
      const ra = ring(a),
        rb = ring(b);
      let both = 0;
      for (const v of ra) if (rb.has(v)) both++;
      const ea = half && X[a][0] === 0,
        eb = half && X[b][0] === 0;
      if (!ra.has(b) || both !== (ea && eb ? 1 : 2)) continue;
      const m =
          ea !== eb
            ? [...X[ea ? a : b]]
            : put(
                [0, 1, 2].map((i) => (X[a][i] + X[b][i]) / 2),
                1,
              ),
        s = size(...m);
      let ok = true;
      for (const v of [...ra, ...rb])
        if (v !== a && v !== b && far(m, X[v]) > (4 / 3) * 0.5 * (s + S[v])) {
          ok = false;
          break;
        }
      if (!ok) continue;
      for (const v of [a, b])
        for (const t of of[v]) {
          if (dead[t]) continue;
          const q = T[t];
          if (q.includes(a) && q.includes(b)) continue;
          const o = normal(X[q[0]], X[q[1]], X[q[2]]),
            w = normal(...q.map((i) => (i === v ? m : X[i])));
          if (o[0] * w[0] + o[1] * w[1] + o[2] * w[2] <= 0.3 * Math.hypot(...o) * Math.hypot(...w)) {
            ok = false;
            break;
          }
        }
      if (!ok) continue;
      for (const t of of[b]) {
        if (dead[t]) continue;
        if (T[t].includes(a)) {
          dead[t] = 1;
          continue;
        }
        T[t] = T[t].map((v) => (v === b ? a : v));
        of[a].push(t);
      }
      X[a] = m;
      S[a] = s;
      gone[b] = 1;
      of[b] = [];
    }
    T = T.filter((_, i) => !dead[i]);
    const id = new Int32Array(X.length).fill(-1),
      keep = [];
    for (const t of T)
      for (let k = 0; k < 3; k++) {
        if (id[t[k]] < 0) {
          id[t[k]] = keep.length;
          keep.push(t[k]);
        }
        t[k] = id[t[k]];
      }
    X = keep.map((i) => X[i]);
    S = keep.map((i) => S[i]);
    // 3. turn edges so that corners have about six triangles
    for (let pass = 0; pass < 2; pass++) {
      const n = X.length,
        edge = new Map(),
        deg = new Int32Array(n),
        near = Array.from({ length: n }, () => new Set());
      T.forEach(([a, b, c], i) => {
        for (const [p, q] of [
          [a, b],
          [b, c],
          [c, a],
        ]) {
          edge.set(p * n + q, i);
          near[p].add(q);
          near[q].add(p);
        }
      });
      for (let i = 0; i < n; i++) deg[i] = near[i].size;
      const touched = new Uint8Array(T.length);
      for (const [k, i] of edge) {
        const p = Math.floor(k / n),
          q = k % n;
        if (p > q) continue;
        const j = edge.get(q * n + p);
        if (j === undefined || touched[i] || touched[j]) continue;
        const c = T[i].find((v) => v !== p && v !== q),
          d = T[j].find((v) => v !== p && v !== q);
        if (near[c].has(d) || (half && X[c][0] === 0 && X[d][0] === 0)) continue;
        const off = (v, e) => (deg[v] + e - (half && X[v][0] === 0 ? 4 : 6)) ** 2,
          gain =
            off(p, 0) +
            off(q, 0) +
            off(c, 0) +
            off(d, 0) -
            off(p, -1) -
            off(q, -1) -
            off(c, 1) -
            off(d, 1);
        if (gain <= 0) continue;
        const n1 = normal(X[p], X[q], X[c]),
          n2 = normal(X[q], X[p], X[d]),
          m1 = normal(X[c], X[d], X[q]),
          m2 = normal(X[d], X[c], X[p]),
          o = [n1[0] + n2[0], n1[1] + n2[1], n1[2] + n2[2]],
          lo = Math.hypot(...o);
        if (
          m1[0] * o[0] + m1[1] * o[1] + m1[2] * o[2] < 0.5 * lo * Math.hypot(...m1) ||
          m2[0] * o[0] + m2[1] * o[1] + m2[2] * o[2] < 0.5 * lo * Math.hypot(...m2)
        )
          continue;
        T[i] = [c, d, q];
        T[j] = [d, c, p];
        touched[i] = touched[j] = 1;
        deg[p]--;
        deg[q]--;
        deg[c]++;
        deg[d]++;
        near[p].delete(q);
        near[q].delete(p);
        near[c].add(d);
        near[d].add(c);
      }
    }
    // 4. move points to the middle of their neighbours along the surface, then back onto the form
    for (let pass = 0; pass < (round === rounds - 1 ? 4 : 2); pass++) {
      const sum = X.map(() => [0, 0, 0, 0]),
        N = X.map(() => [0, 0, 0]);
      for (const [a, b, c] of T) {
        const w = normal(X[a], X[b], X[c]),
          area = Math.hypot(...w) / 2;
        const s = (S[a] + S[b] + S[c]) / 3,
          k = area / (s * s),
          m = [0, 1, 2].map((i) => (X[a][i] + X[b][i] + X[c][i]) / 3);
        for (const v of [a, b, c]) {
          const u = sum[v];
          u[0] += m[0] * k;
          u[1] += m[1] * k;
          u[2] += m[2] * k;
          u[3] += k;
          const q = N[v];
          q[0] += w[0];
          q[1] += w[1];
          q[2] += w[2];
        }
      }
      for (let i = 0; i < X.length; i++) {
        const u = sum[i];
        if (!u[3]) continue;
        const rim = half && X[i][0] === 0,
          q = N[i];
        if (rim) {
          q[0] = 0;
          u[0] = 0;
        }
        const l = Math.hypot(...q) || 1,
          d = [u[0] / u[3] - X[i][0], u[1] / u[3] - X[i][1], u[2] / u[3] - X[i][2]],
          k = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / (l * l);
        X[i] = put([X[i][0] + d[0] - q[0] * k, X[i][1] + d[1] - q[1] * k, X[i][2] + d[2] - q[2] * k], 1);
        S[i] = size(...X[i]);
      }
    }
    log(`  round ${round + 1}: ${T.length} triangles`);
  }
  X = X.map((p) => put(p, 4));
  return { P: Float64Array.from(X.flat()), I: Int32Array.from(T.flat()) };
}
export function smoothNormals(P, I) {
  const N = new Float64Array(P.length);
  for (let t = 0; t < I.length; t += 3) {
    const [a, b, c] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3],
      ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2],
      n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (const v of [a, b, c]) for (let k = 0; k < 3; k++) N[v + k] += n[k];
  }
  for (let i = 0; i < N.length; i += 3) {
    const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1;
    for (let k = 0; k < 3; k++) N[i + k] /= l;
  }
  return N;
}
/** Numbers on a closed mesh: holes, handles, edge lengths, and how close triangles are to even. */
export function facts(P, I) {
  const n = P.length / 3,
    edge = new Map(),
    L = (a, b) =>
      Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]);
  let thin = 0;
  const q = [];
  for (let t = 0; t < I.length; t += 3) {
    const v = [I[t], I[t + 1], I[t + 2]],
      l = [L(v[0], v[1]), L(v[1], v[2]), L(v[2], v[0])],
      s = (l[0] + l[1] + l[2]) / 2,
      A = Math.sqrt(Math.max(0, s * (s - l[0]) * (s - l[1]) * (s - l[2]))),
      e = (4 * Math.sqrt(3) * A) / (l[0] ** 2 + l[1] ** 2 + l[2] ** 2);
    q.push(e);
    if (e < 0.5) thin++;
    for (let k = 0; k < 3; k++) {
      const a = v[k],
        b = v[(k + 1) % 3],
        id = a < b ? a * n + b : b * n + a;
      edge.set(id, (edge.get(id) ?? 0) + 1);
    }
  }
  const long = [...edge.keys()].map((k) => L(Math.floor(k / n), k % n)).sort((a, b) => a - b);
  q.sort((a, b) => a - b);
  return {
    points: n,
    triangles: I.length / 3,
    open: [...edge.values()].filter((c) => c !== 2).length,
    handles: 1 - (n - edge.size + I.length / 3) / 2,
    edge_mm: [0, 0.5, 0.95, 1].map(
      (s) => +(1000 * long[Math.min(long.length - 1, Math.floor(s * long.length))]).toFixed(1),
    ),
    even_mean: +(q.reduce((a, b) => a + b, 0) / q.length).toFixed(3),
    even_worst5: +q[Math.floor(0.05 * q.length)].toFixed(3),
    thin,
  };
}
