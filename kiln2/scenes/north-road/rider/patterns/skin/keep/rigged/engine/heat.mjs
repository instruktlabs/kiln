// Heat weights (Baran and Popovic 2007): (L + M H) w_b = M H p_b. L cotangent stiffness, M area/3 per point, H = shares/d^2.
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
export const boneDistance = (P, i, { from: a, to: b }) => {
  const ax = b[0] - a[0],
    ay = b[1] - a[1],
    az = b[2] - a[2],
    x = P[3 * i] - a[0],
    y = P[3 * i + 1] - a[1],
    z = P[3 * i + 2] - a[2];
  const t = Math.max(0, Math.min(1, (x * ax + y * ay + z * az) / (ax * ax + ay * ay + az * az || 1)));
  const dx = t * ax - x,
    dy = t * ay - y,
    dz = t * az - z;
  return [Math.hypot(dx, dy, dz), dx, dy, dz];
};
// heat source per point: { H, share: [[bone,...]] }; visible = the straight line to the bone does not cross the skin
export function sources(P, I, bones, { visible = true } = {}) {
  const n = P.length / 3,
    H = new Float64Array(n),
    near = [];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(Float64Array.from(P), 3));
  g.setIndex(new THREE.BufferAttribute(Uint32Array.from(I), 1));
  const bvh = visible && new MeshBVH(g),
    ray = new THREE.Ray();
  const sees = (i, [d, x, y, z]) => {
    if (!visible || d < 2e-4) return true;
    ray.direction.set(x / d, y / d, z / d);
    ray.origin.set(P[3 * i], P[3 * i + 1], P[3 * i + 2]).addScaledVector(ray.direction, 1e-4);
    return !bvh.raycastFirst(ray, THREE.DoubleSide, 0, d - 1e-4);
  };
  for (let i = 0; i < n; i++) {
    const c = bones
      .map((b, k) => [boneDistance(P, i, b), k])
      .sort((a, b) => a[0][0] - b[0][0] || a[1] - b[1]);
    const first = c.find(([d]) => sees(i, d));
    near[i] = first
      ? c
          .filter(([d]) => d[0] >= first[0][0] && d[0] <= first[0][0] * (1 + 1e-4) + 1e-12)
          .map((x) => x[1])
      : [];
    if (first) H[i] = near[i].length / Math.max(first[0][0], 1e-4) ** 2;
  }
  return { H, near };
}
// upper-triangle sums, once per pair: Map-free via per-row objects
export function laplacian(P, I) {
  const n = P.length / 3,
    M = new Float64Array(n),
    diag = new Float64Array(n),
    rows = Array.from({ length: n }, () => new Map());
  for (let t = 0; t < I.length; t += 3)
    for (let e = 0; e < 3; e++) {
      const o = I[t + e],
        a = I[t + ((e + 1) % 3)],
        b = I[t + ((e + 2) % 3)];
      const ux = P[3 * a] - P[3 * o],
        uy = P[3 * a + 1] - P[3 * o + 1],
        uz = P[3 * a + 2] - P[3 * o + 2],
        vx = P[3 * b] - P[3 * o],
        vy = P[3 * b + 1] - P[3 * o + 1],
        vz = P[3 * b + 2] - P[3 * o + 2];
      const twice = Math.max(Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx), 1e-14),
        w = (ux * vx + uy * vy + uz * vz) / twice / 2;
      M[o] += twice / 6;
      diag[a] += w;
      diag[b] += w;
      const r = rows[Math.min(a, b)],
        k = Math.max(a, b);
      r.set(k, (r.get(k) ?? 0) - w);
    }
  return { n, M, diag, rows };
}
export function neighbours({ n, rows }) {
  const N = Array.from({ length: n }, () => []);
  rows.forEach((r, i) => {
    for (const j of r.keys()) {
      N[i].push(j);
      N[j].push(i);
    }
  });
  return N;
}
// fill-reducing order: halve the points along the longest side, put the points on the cut last
export function dissect(P, N) {
  const order = [],
    side = new Int32Array(N.length);
  let mark = 0;
  (function go(ids) {
    if (ids.length < 48) {
      order.push(...ids);
      return;
    }
    const lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    for (const i of ids)
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k], P[3 * i + k]);
        hi[k] = Math.max(hi[k], P[3 * i + k]);
      }
    const s = hi.map((h, k) => h - lo[k]),
      ax = s.indexOf(Math.max(...s));
    ids.sort((a, b) => P[3 * a + ax] - P[3 * b + ax] || a - b);
    const h = ids.length >> 1,
      right = ids.slice(h),
      m = ++mark;
    for (const i of right) side[i] = m;
    const left = [],
      cut = [];
    for (const i of ids.slice(0, h)) (N[i].some((j) => side[j] === m) ? cut : left).push(i);
    go(left);
    go(right);
    order.push(...cut);
  })([...N.keys()]);
  return order;
}
export function rcm(N) {
  const seen = new Uint8Array(N.length),
    out = [];
  for (const s of [...N.keys()].sort((a, b) => N[a].length - N[b].length)) {
    if (seen[s]) continue;
    seen[s] = 1;
    const q = [s];
    for (let h = 0; h < q.length; h++)
      for (const j of N[q[h]].slice().sort((a, b) => N[a].length - N[b].length))
        if (!seen[j]) {
          seen[j] = 1;
          q.push(j);
        }
    for (const i of q) out.push(i);
  }
  return out.reverse();
}
export function matrix(L, H) {
  const T = [];
  for (let i = 0; i < L.n; i++) {
    T.push([i, i, L.diag[i] + L.M[i] * H[i]]);
    for (const [j, v] of L.rows[i]) T.push([i, j, v]);
  }
  return T;
}
// own factorisation: up-looking L D L^T on typed arrays, same method as the package
export function ldl(T, n, order) {
  const inv = new Int32Array(n);
  order.forEach((o, i) => {
    inv[o] = i;
  });
  const Ap = new Int32Array(n + 1);
  for (const [i, j] of T) Ap[Math.max(inv[i], inv[j]) + 1]++;
  for (let i = 0; i < n; i++) Ap[i + 1] += Ap[i];
  const at = Ap.slice(),
    Ai = new Int32Array(T.length),
    Ax = new Float64Array(T.length);
  for (const [i, j, v] of T) {
    const a = inv[i],
      b = inv[j],
      p = at[Math.max(a, b)]++;
    Ai[p] = Math.min(a, b);
    Ax[p] = v;
  }
  const parent = new Int32Array(n).fill(-1),
    flag = new Int32Array(n).fill(-1),
    Lp = new Int32Array(n + 1),
    cnt = new Int32Array(n);
  for (let k = 0; k < n; k++) {
    flag[k] = k;
    for (let p = Ap[k]; p < Ap[k + 1]; p++)
      for (let i = Ai[p]; flag[i] !== k; i = parent[i]) {
        if (parent[i] < 0) parent[i] = k;
        cnt[i]++;
        flag[i] = k;
      }
  }
  for (let k = 0; k < n; k++) Lp[k + 1] = Lp[k] + cnt[k];
  const Li = new Int32Array(Lp[n]),
    Lx = new Float64Array(Lp[n]),
    D = new Float64Array(n),
    Y = new Float64Array(n),
    pat = new Int32Array(n),
    stack = new Int32Array(n);
  cnt.fill(0);
  flag.fill(-1);
  let small = Infinity;
  for (let k = 0; k < n; k++) {
    let top = n,
      scale = 0;
    flag[k] = k;
    for (let p = Ap[k]; p < Ap[k + 1]; p++) {
      let i = Ai[p],
        len = 0;
      Y[i] += Ax[p];
      if (i === k) scale = Ax[p];
      for (; flag[i] !== k; i = parent[i]) {
        stack[len++] = i;
        flag[i] = k;
      }
      while (len) pat[--top] = stack[--len];
    }
    let d = Y[k];
    Y[k] = 0;
    for (; top < n; top++) {
      const i = pat[top],
        y = Y[i],
        e = Lp[i] + cnt[i];
      Y[i] = 0;
      for (let p = Lp[i]; p < e; p++) Y[Li[p]] -= Lx[p] * y;
      const l = y / D[i];
      d -= l * y;
      Li[e] = k;
      Lx[e] = l;
      cnt[i]++;
    }
    D[k] = d;
    small = Math.min(small, d / scale);
  }
  const solve = (b) => {
    const x = Float64Array.from(order, (o) => b[o]);
    for (let j = 0; j < n; j++) for (let p = Lp[j]; p < Lp[j + 1]; p++) x[Li[p]] -= Lx[p] * x[j];
    for (let j = n - 1; j >= 0; j--) {
      let v = x[j] / D[j];
      for (let p = Lp[j]; p < Lp[j + 1]; p++) v -= Lx[p] * x[Li[p]];
      x[j] = v;
    }
    const r = new Float64Array(n);
    order.forEach((o, i) => {
      r[o] = x[i];
    });
    return r;
  };
  return { solve, fill: Lp[n], small };
}
// loose pieces: which piece each point belongs to
export function pieces(N) {
  const id = new Int32Array(N.length).fill(-1);
  let c = 0;
  for (let s = 0; s < N.length; s++)
    if (id[s] < 0) {
      const q = [s];
      id[s] = c;
      while (q.length)
        for (const j of N[q.pop()])
          if (id[j] < 0) {
            id[j] = c;
            q.push(j);
          }
      c++;
    }
  return { id, count: c };
}
export function heatWeights(P, I, bones, { rescue = true, clock = {} } = {}) {
  let t = performance.now();
  const lap = (k) => {
    const u = performance.now();
    clock[k] = u - t;
    t = u;
  };
  const { H, near } = sources(P, I, bones);
  lap('sources');
  const L = laplacian(P, I),
    N = neighbours(L);
  lap('laplacian');
  const pc = pieces(N),
    fed = new Uint8Array(pc.count);
  H.forEach((h, i) => {
    if (h) fed[pc.id[i]] = 1;
  });
  const cold = [...fed].filter((f) => !f).length;
  if (rescue && cold) {
    const open = sources(P, I, bones, { visible: false });
    for (let i = 0; i < L.n; i++)
      if (!fed[pc.id[i]]) {
        H[i] = open.H[i];
        near[i] = open.near[i];
      }
  }
  lap('pieces');
  const order = dissect(P, N);
  lap('order');
  const T = matrix(L, H);
  const info = ldl(T, L.n, order),
    solve = info.solve;
  lap('factor');
  const W = bones.map((_, b) =>
    Float64Array.from(
      solve(Float64Array.from(H, (h, i) => (near[i].includes(b) ? (L.M[i] * h) / near[i].length : 0))),
    ),
  );
  lap('solves');
  return { W, H, near, L, N, order, T, pieces: pc.count, cold, fill: info.fill, small: info.small };
}
// keep the largest weights and make them add up to one; soft: first take the next one down off all of them, so no weight drops out with a jump
export function largest(W, keep = 4, soft = false) {
  const n = W[0].length,
    out = W.map(() => new Float64Array(n));
  for (let i = 0; i < n; i++) {
    const all = W.map((w, b) => [Math.max(0, w[i]), b]).sort((a, b) => b[0] - a[0] || a[1] - b[1]),
      cut = soft && all[keep] ? all[keep][0] : 0,
      k = all.slice(0, keep),
      s = k.reduce((a, x) => a + x[0] - cut, 0);
    for (const [w, b] of k) out[b][i] = s > 0 ? (w - cut) / s : 0;
  }
  return out;
}
export const distanceWeights = (P, bones, power = 2, soft = false) => {
  const n = P.length / 3;
  return largest(
    bones.map((b) =>
      Float64Array.from({ length: n }, (_, i) => Math.max(boneDistance(P, i, b)[0], 1e-4) ** -power),
    ),
    4,
    soft,
  );
};
