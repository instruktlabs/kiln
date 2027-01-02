// An expression says where places on the face go. Everything that sits on the skin asks the same function, so lashes, beard and tears follow.

import { clamp, mix, step } from './field.mjs';
import { EYE, PANE } from './head.mjs';

const R = (_dx, _dy, dz) => {
  const s = 1 - dz * dz,
    t = PANE.r ** 2 - PANE.out ** 2 * s;
  return Math.max(EYE.r, t > 0 ? PANE.out * dz + Math.sqrt(t) : 0);
};
/** Lids: every place turns round the eye's own cross axis, and rides over the clear window on its way. side: -1, 1 or 0 for both.
 *  The fold above the upper lid unrolls: in thin slices the outline of the skin is followed from the lid's edge into the fold, out again and
 *  up to the brow, and laid evenly along the smooth outline of a shut lid. */
export function blink(head, side = 0) {
  const K = 96,
    X0 = -19,
    X1 = 19,
    SLICE = 0.5,
    f0 = (gx, gy, gz) => head.field(...head.straight([EYE.at[0] + gx, EYE.at[1] + gy, EYE.at[2] + gz]));
  const march = (p, d, from) => {
    let r = from;
    for (let i = 0; i < 80; i++) {
      const v = f0(p[0] + d[0] * r, p[1] + d[1] * r, p[2] + d[2] * r);
      if (v < 0.004) break;
      r -= Math.max(0.01, v * 0.85);
      if (r < 1) break;
    }
    return r;
  };
  const slope = (gx, y, z, h = 0.04) => {
    const a = f0(gx, y + h, z) - f0(gx, y - h, z),
      b = f0(gx, y, z + h) - f0(gx, y, z - h),
      l = Math.hypot(a, b) || 1;
    return [a / l, b / l, l / (2 * h)];
  };
  const rows = [];
  for (let gx = X0; gx <= X1 + 1e-9; gx += SLICE) {
    const q = clamp(gx, -14.8, 14.4),
      u = head.upperLid(q),
      l = head.lowerLid(q),
      up = Math.atan2(u, march([gx, u + 0.8, 0], [0, 0, 1], 30)),
      low = Math.atan2(l, march([gx, l - 0.8, 0], [0, 0, 1], 30)),
      a0 = up + 0.045,
      r0 = march([gx, 0, 0], [0, Math.sin(a0), Math.cos(a0)], 32);
    let y = r0 * Math.sin(a0),
      z = r0 * Math.cos(a0),
      dy = 1,
      dz = 0,
      run = 0;
    const line = [{ y, z, run: 0 }];
    for (let i = 0; i < 260 && run < 40; i++) {
      let [ny, nz] = slope(gx, y, z),
        ty = -nz,
        tz = ny;
      if (ty * dy + tz * dz < 0) {
        ty = -ty;
        tz = -tz;
      }
      y += ty * 0.18;
      z += tz * 0.18;
      for (let k = 0; k < 2; k++) {
        const v = f0(gx, y, z),
          g = slope(gx, y, z);
        y -= (g[0] * v) / Math.max(0.5, g[2]);
        z -= (g[1] * v) / Math.max(0.5, g[2]);
      }
      const was = line[line.length - 1];
      dy = ty;
      dz = tz;
      run += Math.hypot(y - was.y, z - was.z);
      line.push({ y, z, run });
      if (run > 12.5) break;
    }
    // what the fold covers, seen from in front; the skin that shows keeps its size when the lid comes down, and the fold gives the rest
    const shut = step(0.02, 0.2, up - low),
      to = low + 0.24 * (up - low) - 0.05 * shut * (1 + step(4, 9, gx)),
      last = line[line.length - 1],
      rho = Math.hypot(line[0].y, line[0].z),
      ride = (b) => {
        const d = Math.hypot(gx, rho);
        return R(gx / d, (rho * Math.sin(b)) / d, (rho * Math.cos(b)) / d);
      };
    const r00 = rho + ride(to) - ride(up) + 0.75 * shut,
      b0 = to + 0.045,
      back = line[Math.max(0, line.length - 6)],
      ey = last.y - back.y,
      ez = last.z - back.z,
      el = Math.hypot(ey, ez) || 1,
      A0 = [r00 * Math.sin(b0), r00 * Math.cos(b0)],
      gap = Math.hypot(last.y - A0[0], last.z - A0[1]),
      A1 = [A0[0] + Math.cos(b0) * gap * 0.38, A0[1] - Math.sin(b0) * gap * 0.38],
      A2 = [last.y - (ey / el) * gap * 0.3, last.z - (ez / el) * gap * 0.3],
      smooth = [];
    for (let i = 0; i <= 80; i++) {
      const t = i / 80,
        v = 1 - t,
        k = [v * v * v, 3 * v * v * t, 3 * v * t * t, t * t * t];
      let y1 = A0[0] * k[0] + A1[0] * k[1] + A2[0] * k[2] + last.y * k[3],
        z1 = A0[1] * k[0] + A1[1] * k[1] + A2[1] * k[2] + last.z * k[3];
      const g = Math.hypot(y1, z1),
        least = (rho - ride(up) + 0.75 * shut + ride(Math.atan2(y1, z1))) * (1 - t * t),
        push = g < least ? least / g : 1;
      y1 *= push;
      z1 *= push;
      const w = smooth[i - 1];
      smooth.push({ y: y1, z: z1, run: w ? w.run + Math.hypot(y1 - w.y, z1 - w.z) : 0 });
    }
    const full = smooth[80].run,
      under = line.map((o) => line.some((q) => Math.abs(q.y - o.y) < 0.12 && q.z > o.z + 0.3));
    let shown = 0,
      hidden = 0;
    for (let i = 1; i < line.length; i++) {
      const d = line[i].run - line[i - 1].run;
      if (under[i]) hidden += d;
      else shown += d;
    }
    const give = hidden > 0.5 ? clamp((full - shown) / hidden, 0.06, 1.5) : 1,
      sum = shown + give * hidden;
    line[0].at = 0;
    for (let i = 1; i < line.length; i++)
      line[i].at = line[i - 1].at + ((line[i].run - line[i - 1].run) * (under[i] ? give : 1)) / sum;
    const P = [];
    let j = 0;
    const Q = [];
    let m = 0;
    for (let i = 0; i <= K; i++) {
      const want = (run * i) / K;
      while (j < line.length - 2 && line[j + 1].run < want) j++;
      const A = line[j],
        B = line[j + 1] ?? A,
        t = B.run > A.run ? (want - A.run) / (B.run - A.run) : 0,
        yy = mix(A.y, B.y, t),
        zz = mix(A.z, B.z, t),
        n = slope(gx, yy, zz);
      P.push([yy, zz, n[0], n[1]]);
      const e = mix(A.at, B.at, t) * full;
      while (m < 79 && smooth[m + 1].run < e) m++;
      const C = smooth[m],
        D = smooth[m + 1],
        u2 = (e - C.run) / (D.run - C.run || 1);
      Q.push([mix(C.y, D.y, u2), mix(C.z, D.z, u2)]);
    }
    rows.push({ up, low, P, Q, run, shown, hidden, give });
  }
  const at = (gx) => {
      const u = clamp((gx - X0) / SLICE, 0, rows.length - 1 - 1e-6),
        i = Math.floor(u);
      return [rows[i], rows[i + 1], u - i];
    },
    near = (gx, pick) => {
      const [a, b, t] = at(gx);
      return mix(pick(a), pick(b), t);
    };
  const find = (row, y, z, n) => {
    let best = 1e9,
      k = 0;
    for (let i = 0; i <= K; i++) {
      const p = row.P[i],
        d = (p[0] - y) ** 2 + (p[1] - z) ** 2 + 0.6 * (1 - p[2] * n[0] - p[3] * n[1]);
      if (d < best) {
        best = d;
        k = i;
      }
    }
    let t = k;
    for (const o of [k - 1, k + 1]) {
      if (o < 0 || o > K) continue;
      const p = row.P[k],
        q = row.P[o],
        ey = q[0] - p[0],
        ez = q[1] - p[1],
        f = ((y - p[0]) * ey + (z - p[1]) * ez) / (ey * ey + ez * ez || 1);
      if (f > 0) {
        t = k + (o - k) * Math.min(1, f);
        break;
      }
    }
    return [t / K, Math.sqrt(best)];
  };
  const move = (X, Y, Z) => {
    const [lx, y, z] = head.lean(X, Y, Z),
      s = Math.sign(lx) || 1,
      x = Math.abs(lx);
    if (side && s !== side) return [X, Y, Z];
    const gx = x - EYE.at[0],
      gy = y - EYE.at[1],
      gz = z - EYE.at[2],
      ball = Math.hypot(gx, gy, gz);
    if (ball > 24 || gz < -2 || Math.abs(gx) > 18.5) return [X, Y, Z];
    const up = near(gx, (r) => r.up),
      low = near(gx, (r) => r.low),
      meet = low + 0.24 * (up - low),
      rho = Math.hypot(gy, gz),
      a = Math.atan2(gy, gz),
      upper = a > (up + low) / 2,
      fade = step(23, 17, ball) * step(18.5, 16, Math.abs(gx)),
      ride = (b) => {
        const l = Math.hypot(gx, rho);
        return R(gx / l, (rho * Math.sin(b)) / l, (rho * Math.cos(b)) / l);
      };
    const shut = step(0.02, 0.2, up - low),
      to = meet - 0.05 * shut * (1 + step(4, 9, gx)),
      w = (upper ? step(up + 0.62, up + 0.06, a) : step(low - 0.5, low - 0.02, a)) * fade;
    const a2 = a + w * shut * (upper ? to - up : meet - low + 0.05),
      r2 = rho + (ride(a2) - ride(a) + (upper ? 0.75 : 0.2) * w * shut) * (rho / ball);
    if (upper && a > up - 0.05) {
      // the outer skin of the upper lid
      const edge = step(-17.5, -13, gx) * step(18.5, 13, gx);
      if (edge > 0) {
        const n = slope(gx, gy, gz),
          [A, B, m] = at(gx),
          [ta, da] = find(A, gy, gz, n),
          [tb, db] = find(B, gy, gz, n),
          t = mix(ta, tb, m),
          done = ta >= 1 && tb >= 1,
          outer = done ? edge : edge * step(1.1, 0.55, mix(da, db, m)) * step(0, 0.03, t);
        if (outer > 0) {
          const pick = (row, v) => {
              const j = clamp(v * K, 0, K - 1e-6),
                k = Math.floor(j);
              return [0, 1].map((c) => mix(row.Q[k][c], row.Q[k + 1][c], j - k));
            },
            qa = done ? [gy, gz] : pick(A, ta),
            qb = done ? qa : pick(B, tb),
            q = [
              mix(r2 * Math.sin(a2), mix(qa[0], qb[0], m), outer),
              mix(r2 * Math.cos(a2), mix(qa[1], qb[1], m), outer),
            ];
          return head.straight([s * (EYE.at[0] + gx), EYE.at[1] + q[0], EYE.at[2] + q[1]]);
        }
      }
    }
    return a2 === a && r2 === rho
      ? [X, Y, Z]
      : head.straight([
          s * (EYE.at[0] + gx),
          EYE.at[1] + r2 * Math.sin(a2),
          EYE.at[2] + r2 * Math.cos(a2),
        ]);
  };
  move.rows = rows;
  return move;
}
/** Places that go somewhere, and places that stay: what lies between follows like a stiff sheet. list: [x, y, z, dx, dy, dz], one half. */
export function shift(head, list, { more = [1, 1], wide = false } = {}) {
  const pts = list.flatMap((p) =>
      Math.abs(p[0]) < 0.01 ? [p] : [p, [-p[0], p[1], p[2], -p[3], p[4], p[5]]],
    ),
    n = pts.length,
    r = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const M = pts.map((p, _i) => [...pts.map((q) => r(p, q)), ...p.slice(3)]);
  for (let i = 0; i < n; i++) M[i][i] -= 2; // a little give, so that the sheet does not kink at a place
  for (let c = 0; c < n; c++) {
    let b = c;
    for (let i = c + 1; i < n; i++) if (Math.abs(M[i][c]) > Math.abs(M[b][c])) b = i;
    [M[c], M[b]] = [M[b], M[c]];
    for (let i = 0; i < n; i++) {
      if (i === c) continue;
      const f = M[i][c] / M[c][c];
      if (f) for (let k = c; k < n + 3; k++) M[i][k] -= f * M[c][k];
    }
  }
  const W = M.map((row, i) => row.slice(n).map((v) => v / row[i]));
  return (X, Y, Z) => {
    const l = head.lean(X, Y, Z);
    if (!wide && l[2] < 10) return [X, Y, Z];
    const d = [0, 0, 0];
    for (let i = 0; i < n; i++) {
      const k = r(l, pts[i]);
      for (let c = 0; c < 3; c++) d[c] += W[i][c] * k;
    }
    const f = wide
      ? 1
      : step(10, 32, l[2]) * step(-128, -112, l[1]) * step(48, 30, l[1]) * (X > 0 ? more[1] : more[0]);
    return [X + d[0] * f, Y + d[1] * f, Z + d[2] * f];
  };
}
export const SMILE = [
  [26.5, -70.6, 92.5, 7, 6, -4.5],
  [14, -70, 99, 3, 2.2, -2.2],
  [0, -70, 101.5, 0, 0.6, -1.4],
  [0, -61, 103, 0, 0.9, -1],
  [13, -62, 100, 2.4, 2.4, -1.4],
  [0, -81, 100, 0, 0.3, -1],
  [14, -79, 97, 2.6, 1.6, -2],
  [33, -62, 86, 5, 5, -0.5],
  [33, -80, 80, 3.4, 3.6, -1.5],
  [24, -48, 93, 3, 3.4, 0.4],
  [38, -28, 84, 1.4, 4.4, 1.8],
  [52, -24, 74, 0.8, 3.4, 1.4],
  [46, -46, 76, 2, 4, 0.8],
  [30, -14, 84, 0, 1.5, 0.6],
  [17, -40, 97, 1.4, 0.8, -0.4],
  [0, -36, 120, 0, -0.6, -0.4],
  [0, -104, 101, 0, 0.6, 0],
  [20, -104, 92, 0.6, 1, 0],
  [52, -70, 52, 1, 0.8, 0],
  [66, -20, 36, 0, 0, 0],
  [62, -60, 22, 0, 0, 0],
  [40, -104, 60, 0, 0, 0],
  [0, -119, 75, 0, 0, 0],
  [18, -2, 82, 0, 0.2, 0],
  [31, -6.5, 86, 0, 0.9, 0.2],
  [31, 4, 87, 0, 0, 0],
  [46, 1, 75, 0, 0.4, 0],
  [56, 2, 60, 0.3, 0.8, 0],
  [0, 4, 91, 0, 0, 0],
  [0, -18, 98, 0, 0, 0],
  [20, 18, 97, 0, 0, 0],
  [44, 17, 86, 0, 0, 0],
  [0, 40, 95, 0, 0, 0],
  [50, 45, 66, 0, 0, 0],
];
/** The change of a skin as a shape target: how far each point goes, and how its normal turns. */
export function target(move, positions, normals, indices) {
  const n = positions.length / 3,
    d = new Float32Array(n * 3),
    to = new Float32Array(n * 3),
    dn = new Float32Array(n * 3);
  let most = 0,
    moved = 0;
  for (let i = 0; i < n; i++) {
    const p = [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]],
      q = move(...p);
    let l = 0;
    for (let c = 0; c < 3; c++) {
      let e = q[c] - p[c];
      if (Math.abs(e) < 1e-4) e = 0;
      d[i * 3 + c] = e;
      to[i * 3 + c] = p[c] + e;
      l += e * e;
    }
    if (l) moved++;
    most = Math.max(most, Math.sqrt(l));
  }
  if (!indices) return { d, most, moved };
  const face = (P) => {
    const N = new Float32Array(n * 3);
    for (let t = 0; t < indices.length; t += 3) {
      const [a, b, c] = [indices[t] * 3, indices[t + 1] * 3, indices[t + 2] * 3],
        u = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]],
        v = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]],
        m = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      for (const k of [a, b, c]) {
        N[k] += m[0];
        N[k + 1] += m[1];
        N[k + 2] += m[2];
      }
    }
    for (let i = 0; i < n; i++) {
      const l = Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) || 1;
      N[i * 3] /= l;
      N[i * 3 + 1] /= l;
      N[i * 3 + 2] /= l;
    }
    return N;
  };
  const A = face(positions),
    B = face(to);
  for (let i = 0; i < n; i++) {
    if (!d[i * 3] && !d[i * 3 + 1] && !d[i * 3 + 2]) continue;
    const m = [0, 1, 2].map((c) => normals[i * 3 + c] + B[i * 3 + c] - A[i * 3 + c]),
      l = Math.hypot(...m) || 1;
    for (let c = 0; c < 3; c++) dn[i * 3 + c] = m[c] / l - normals[i * 3 + c];
  }
  return { d, dn, most, moved };
}
