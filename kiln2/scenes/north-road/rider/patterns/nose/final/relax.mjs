// Takes a layout that does not overlap and lets every triangle pull towards its true shape (as rigid as possible), a few rounds.
import * as THREE from 'three';
export function relax(geometry, flat, chart, { rounds = 8, steps = 40, spare = 0, hold } = {}) {
  const P = geometry.attributes.position.array,
    I = geometry.index.array,
    n = flat.length / 2,
    T = I.length / 3,
    L = new Float64Array(T * 6),
    W = new Float64Array(T * 3);
  const u = Float64Array.from(flat);
  const u0 = u.slice(),
    M = hold ?? new Float64Array(n);
  for (let t = 0; t < T; t++) {
    const [a, b, c] = [I[t * 3], I[t * 3 + 1], I[t * 3 + 2]],
      e = [0, 1, 2].map((q) => P[b * 3 + q] - P[a * 3 + q]),
      f = [0, 1, 2].map((q) => P[c * 3 + q] - P[a * 3 + q]),
      l = Math.hypot(...e) || 1e-9,
      x = (e[0] * f[0] + e[1] * f[1] + e[2] * f[2]) / l,
      y = Math.sqrt(Math.max(1e-18, f[0] ** 2 + f[1] ** 2 + f[2] ** 2 - x * x));
    L.set([0, 0, l, 0, x, y], t * 6);
    const cot = (i, j, k) => {
      const A = [L[t * 6 + i * 2], L[t * 6 + i * 2 + 1]],
        B = [L[t * 6 + j * 2], L[t * 6 + j * 2 + 1]],
        C = [L[t * 6 + k * 2], L[t * 6 + k * 2 + 1]],
        p = [B[0] - A[0], B[1] - A[1]],
        q = [C[0] - A[0], C[1] - A[1]];
      return Math.min(
        8,
        Math.max(
          0.02,
          (p[0] * q[0] + p[1] * q[1]) / Math.max(1e-12, Math.abs(p[0] * q[1] - p[1] * q[0])),
        ),
      );
    };
    W[t * 3] = cot(2, 0, 1);
    W[t * 3 + 1] = cot(0, 1, 2);
    W[t * 3 + 2] = cot(1, 2, 0);
  } // weight of the sides ab, bc, ca
  const D = new Float64Array(n);
  for (let t = 0; t < T; t++)
    for (let k = 0; k < 3; k++) {
      D[I[t * 3 + k]] += W[t * 3 + k];
      D[I[t * 3 + ((k + 1) % 3)]] += W[t * 3 + k];
    }
  const mul = (v, out) => {
    out.fill(0);
    for (let t = 0; t < T; t++)
      for (let k = 0; k < 3; k++) {
        const i = I[t * 3 + k],
          j = I[t * 3 + ((k + 1) % 3)],
          w = W[t * 3 + k],
          dx = (v[i * 2] - v[j * 2]) * w,
          dy = (v[i * 2 + 1] - v[j * 2 + 1]) * w;
        out[i * 2] += dx;
        out[i * 2 + 1] += dy;
        out[j * 2] -= dx;
        out[j * 2 + 1] -= dy;
      }
    for (let i = 0; i < n * 2; i++) out[i] += (1e-7 + M[i >> 1]) * v[i];
  };
  const R = new Float64Array(n * 2),
    Z = new Float64Array(n * 2),
    Q = new Float64Array(n * 2),
    A = new Float64Array(n * 2),
    B = new Float64Array(n * 2);
  let kept = u.slice(),
    best = bad(u);
  function bad(v) {
    let s = 0;
    for (let t = 0; t < T; t++) {
      const a = I[t * 3] * 2,
        b = I[t * 3 + 1] * 2,
        c = I[t * 3 + 2] * 2;
      if ((v[b] - v[a]) * (v[c + 1] - v[a + 1]) - (v[b + 1] - v[a + 1]) * (v[c] - v[a]) <= 0) s++;
    }
    return s;
  }
  for (let r = 0; r < rounds; r++) {
    B.fill(0);
    for (let t = 0; t < T; t++) {
      let c = 0,
        s = 0;
      for (let k = 0; k < 3; k++) {
        const i = I[t * 3 + k],
          j = I[t * 3 + ((k + 1) % 3)],
          w = W[t * 3 + k],
          ex = L[t * 6 + ((k + 1) % 3) * 2] - L[t * 6 + k * 2],
          ey = L[t * 6 + ((k + 1) % 3) * 2 + 1] - L[t * 6 + k * 2 + 1],
          fx = u[j * 2] - u[i * 2],
          fy = u[j * 2 + 1] - u[i * 2 + 1];
        c += w * (ex * fx + ey * fy);
        s += w * (ex * fy - ey * fx);
      }
      const m = Math.hypot(c, s) || 1;
      c /= m;
      s /= m;
      for (let k = 0; k < 3; k++) {
        const i = I[t * 3 + k],
          j = I[t * 3 + ((k + 1) % 3)],
          w = W[t * 3 + k],
          ex = L[t * 6 + k * 2] - L[t * 6 + ((k + 1) % 3) * 2],
          ey = L[t * 6 + k * 2 + 1] - L[t * 6 + ((k + 1) % 3) * 2 + 1],
          x = w * (c * ex - s * ey),
          y = w * (s * ex + c * ey);
        B[i * 2] += x;
        B[i * 2 + 1] += y;
        B[j * 2] -= x;
        B[j * 2 + 1] -= y;
      }
    }
    // conjugate gradients from where we are
    mul(u, A);
    let rz = 0;
    for (let i = 0; i < n * 2; i++) {
      R[i] = B[i] + 1e-7 * u[i] + M[i >> 1] * u0[i] - A[i];
      Z[i] = R[i] / (D[i >> 1] + M[i >> 1] || 1);
      Q[i] = Z[i];
      rz += R[i] * Z[i];
    }
    for (let k = 0; k < steps && rz > 1e-18; k++) {
      mul(Q, A);
      let qa = 0;
      for (let i = 0; i < n * 2; i++) qa += Q[i] * A[i];
      const al = rz / qa;
      let nz = 0;
      for (let i = 0; i < n * 2; i++) {
        u[i] += al * Q[i];
        R[i] -= al * A[i];
        Z[i] = R[i] / (D[i >> 1] + M[i >> 1] || 1);
        nz += R[i] * Z[i];
      }
      const be = nz / rz;
      rz = nz;
      for (let i = 0; i < n * 2; i++) Q[i] = Z[i] + be * Q[i];
    }
    const b = bad(u);
    if (b <= Math.max(best, spare * T)) {
      best = b;
      kept = u.slice();
    }
    if (globalThis.SAY) console.log('round', r, 'turned over', b);
  }
  return { flat: Array.from(kept), turned: best };
}
