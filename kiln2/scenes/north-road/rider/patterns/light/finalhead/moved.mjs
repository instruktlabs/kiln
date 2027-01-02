// The best way found: points are left out, and the ones that stay may move a little, off the skin if that keeps the form. Every pose counts like the place at rest.
// Places, normals and places in the picture come from the library; weights and bent shapes from the nearest place of the fine skin, so nothing new is invented.
import { MeshoptSimplifier as M } from 'meshoptimizer';
import * as THREE from 'three';
import { only } from './lib.mjs';
import { tree } from './measure.mjs';
import { areaOf, flatArea } from './thin.mjs';

await M.ready;
const q = new THREE.Vector3(),
  hit = { point: new THREE.Vector3() },
  A = new THREE.Vector3(),
  B = new THREE.Vector3(),
  C = new THREE.Vector3(),
  W = new THREE.Vector3();
/** poses: places of all points in poses ([x, y, z, ...]), at most nine. normal: weight of the normals, 1 for skin, 2 for bright metal. lock: 1 for points that must stay. */
export function moved(_g, p, want, { normal = 1, slide = 0.3, poses = [], bent = 1, lock = null } = {}) {
  const n = p.P.length / 3,
    area = areaOf(p.P, p.I),
    side = Math.sqrt((6 * area) / want),
    cols = [],
    put = (X, k, w) => {
      const at = cols.length;
      for (let c = 0; c < k; c++) cols.push([X, k, c, w]);
      return at;
    };
  const nAt = p.N ? put(p.N, 3, normal) : -1,
    uAt = p.U ? put(p.U, 2, slide / (Math.sqrt(flatArea(p.U, p.I) / area) * side)) : -1;
  for (const X of poses) put(X, 3, bent / side);
  const k = cols.length,
    L = new Float32Array(n * k),
    P = Float32Array.from(p.P),
    I = Uint32Array.from(p.I);
  cols.forEach(([X, s, c], j) => {
    for (let i = 0; i < n; i++) L[i * k + j] = X[i * s + c];
  });
  const [count] = M.simplifyWithUpdate(
      I,
      P,
      3,
      L,
      k,
      cols.map((c) => c[3]),
      lock,
      want * 3,
      1,
      ['Prune'],
    ),
    o = only(p, I.slice(0, count)),
    T = tree(p.P, p.I);
  let far = 0;
  o.from.forEach((v, i) => {
    for (let c = 0; c < 3; c++) o.P[i * 3 + c] = P[v * 3 + c];
    if (uAt >= 0) for (let c = 0; c < 2; c++) o.U[i * 2 + c] = L[v * k + uAt + c];
    if (nAt >= 0) {
      const m = [0, 1, 2].map((c) => L[v * k + nAt + c]),
        l = Math.hypot(...m) || 1;
      for (let c = 0; c < 3; c++) o.N[i * 3 + c] = m[c] / l;
      if (o.T) {
        const t = [0, 1, 2].map((c) => o.T[i * 4 + c]),
          d = (t[0] * m[0] + t[1] * m[1] + t[2] * m[2]) / (l * l),
          u = t.map((x, c) => x - m[c] * d),
          r = Math.hypot(...u) || 1;
        for (let c = 0; c < 3; c++) o.T[i * 4 + c] = u[c] / r;
      }
    }
    q.set(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
    T.closestPointToPoint(q, hit);
    far = Math.max(far, hit.distance);
    if (!o.J && !o.targets.length) return;
    const h = [0, 1, 2].map((e) => p.I[hit.faceIndex * 3 + e]);
    A.fromArray(p.P, h[0] * 3);
    B.fromArray(p.P, h[1] * 3);
    C.fromArray(p.P, h[2] * 3);
    THREE.Triangle.getBarycoord(hit.point, A, B, C, W);
    const w = [W.x, W.y, W.z].map((x) => Math.min(1, Math.max(0, x)));
    if (o.J) {
      const s = new Map();
      for (let e = 0; e < 3; e++)
        for (let c = 0; c < 4; c++) {
          const x = w[e] * p.V[h[e] * 4 + c];
          if (x > 0) s.set(p.J[h[e] * 4 + c], (s.get(p.J[h[e] * 4 + c]) ?? 0) + x);
        }
      const top = [...s].sort((a, b) => b[1] - a[1]).slice(0, 4),
        sum = top.reduce((a, b) => a + b[1], 0) || 1;
      for (let c = 0; c < 4; c++) {
        o.J[i * 4 + c] = top[c]?.[0] ?? 0;
        o.V[i * 4 + c] = (top[c]?.[1] ?? 0) / sum;
      }
    }
    o.targets.forEach((t, e) => {
      for (const key of ['P', 'N'])
        if (t[key])
          for (let c = 0; c < 3; c++) {
            const x = h.reduce((s, a, j) => s + p.targets[e][key][a * 3 + c] * w[j], 0);
            t[key][i * 3 + c] = Math.abs(x) < 1e-7 ? 0 : x;
          }
    });
  });
  return { ...o, far };
}
