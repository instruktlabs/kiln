// The head laid flat: one sheet cut up the back, each ear front and back, and small patches for what no side can see (inside the
// nostrils, behind the lids). Lengths are millimetres on the skin; `face` then gives the front more room on the picture.
import * as THREE from 'three';
import { graph, step } from './field.mjs';
import { EYE } from './head.mjs';
import { byThree, judge } from './layout.mjs';
import { relax } from './relax.mjs';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  _dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** Takes away what can never be seen: the cut under the neck and the back of the eye sockets. */
export function trim(head, { positions: P, normals: N, indices: I }) {
  const n = P.length / 3,
    gone = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const [lx, y, z] = head.lean(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]),
      x = Math.abs(lx),
      gx = x - EYE.at[0],
      gy = y - EYE.at[1],
      gz = z - EYE.at[2],
      ball = Math.hypot(gx, gy, gz);
    if (P[i * 3 + 1] < -189.6 && N[i * 3 + 1] < -0.8) gone[i] = 1;
    if (
      ball < 12.9 &&
      Math.hypot(gx, gy) < 11.3 &&
      (gy > head.upperLid(gx) + 4 ||
        gy < head.lowerLid(gx) - 3.4 ||
        (Math.hypot(gx, gy) < 9.6 && gz < 4))
    )
      gone[i] = 1;
  }
  const id = new Int32Array(n).fill(-1),
    keep = [],
    T = [];
  for (let t = 0; t < I.length; t += 3) {
    const v = [I[t], I[t + 1], I[t + 2]];
    if (v.some((a) => gone[a])) continue;
    for (const a of v) {
      if (id[a] < 0) {
        id[a] = keep.length;
        keep.push(a);
      }
      T.push(id[a]);
    }
  }
  return {
    positions: Float32Array.from(keep.flatMap((i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]])),
    normals: Float32Array.from(keep.flatMap((i) => [N[i * 3], N[i * 3 + 1], N[i * 3 + 2]])),
    indices: Uint32Array.from(T),
  };
}
export function flatten(
  head,
  { positions: P, normals: N, indices: I },
  { log = console.log, rounds = 6, steps = 60, grip = 0.01, flatEnough = 0.03, tilt = 0.5, seen } = {},
) {
  const t0 = performance.now(),
    n = P.length / 3,
    TN = I.length / 3,
    at = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]],
    nor = (i) => [N[i * 3], N[i * 3 + 1], N[i * 3 + 2]];
  // whose is it: 0 the head, 1 and 2 front and back of the right ear, 3 and 4 of the left one
  const own = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const p = at(i),
      [lx, y, z] = head.lean(...p),
      x = Math.abs(lx);
    if (
      x > 62 &&
      y > -62 &&
      y < 32 &&
      z < 20 &&
      z > -52 &&
      head.ear(x, y, z) < head.main(x, y, z) - 2.2
    ) {
      const s = lx < 0 ? 2 : 0,
        o = head.earOut,
        m = nor(i),
        k = m[0] * Math.sign(lx) * o[0] + m[1] * o[1] + m[2] * o[2];
      own[i] = s + (k > -0.25 ? 1 : 2);
    }
  }
  const of = new Int16Array(TN);
  for (let t = 0; t < TN; t++) {
    const [a, b, c] = [own[I[t * 3]], own[I[t * 3 + 1]], own[I[t * 3 + 2]]];
    of[t] = a === b || a === c ? a : b;
  }
  const edge = new Map(),
    nb = Array.from({ length: TN }, () => []);
  for (let t = 0; t < TN; t++)
    for (let k = 0; k < 3; k++) {
      const a = I[t * 3 + k],
        b = I[t * 3 + ((k + 1) % 3)],
        id = a < b ? a * n + b : b * n + a;
      if (edge.has(id)) {
        const o = edge.get(id);
        nb[t].push(o);
        nb[o].push(t);
      } else edge.set(id, t);
    }
  const tidy = (small) => {
    for (let pass = 0; pass < 8; pass++) {
      const seen = new Int32Array(TN).fill(-1),
        groups = [];
      for (let s = 0; s < TN; s++) {
        if (seen[s] >= 0) continue;
        const g = { k: of[s], list: [s] };
        seen[s] = groups.length;
        for (let q = 0; q < g.list.length; q++)
          for (const o of nb[g.list[q]])
            if (seen[o] < 0 && of[o] === g.k) {
              seen[o] = groups.length;
              g.list.push(o);
            }
        groups.push(g);
      }
      const most = new Map();
      for (const g of groups)
        if (!most.has(g.k) || most.get(g.k).list.length < g.list.length) most.set(g.k, g);
      let moved = 0;
      for (const g of groups) {
        if (most.get(g.k) === g || g.list.length > small) continue;
        const votes = new Map();
        for (const t of g.list)
          for (const o of nb[t]) if (of[o] !== g.k) votes.set(of[o], (votes.get(of[o]) ?? 0) + 1);
        const best = [...votes].sort((a, b) => b[1] - a[1])[0];
        if (best) {
          for (const t of g.list) of[t] = best[0];
          moved++;
        }
      }
      if (!moved) break;
    }
  };
  tidy(1e9);
  // the head: round a line that runs up the neck and through the skull
  const line = [
      [-215, -47],
      [-190, -41],
      [-110, -24],
      [-40, 3],
      [20, 18],
      [70, 20],
      [135, 14],
    ],
    O = (v) => {
      let i = 0;
      while (i < line.length - 2 && v > line[i + 1][0]) i++;
      const [a, b] = [line[i], line[i + 1]],
        t = (v - a[0]) / (b[0] - a[0]);
      return [v, a[1] + (b[1] - a[1]) * t];
    },
    tiltAt = (v) => {
      const a = O(v - 30),
        b = O(v + 30),
        l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    };
  const sheet = (p) => {
    let a = -230,
      b = 150;
    for (let k = 0; k < 26; k++) {
      const m = (a + b) / 2,
        o = O(m),
        d = tiltAt(m);
      if ((p[1] - o[0]) * d[0] + (p[2] - o[1]) * d[1] > 0) a = m;
      else b = m;
    }
    const v = (a + b) / 2,
      o = O(v),
      d = tiltAt(v),
      f = -(p[1] - o[0]) * d[1] + (p[2] - o[1]) * d[0];
    return { v, w: Math.atan2(p[0], f), r: Math.hypot(p[0], f) };
  };
  const S = Array.from({ length: n }, (_, i) => (own[i] ? undefined : sheet(at(i)))),
    BINS = 90,
    v0 = -200,
    v1 = 125,
    sum = new Float64Array(BINS + 1),
    cnt = new Float64Array(BINS + 1);
  for (const s of S)
    if (s && Math.abs(s.w) < 2.2) {
      const q = Math.round(((s.v - v0) / (v1 - v0)) * BINS);
      if (q >= 0 && q <= BINS) {
        sum[q] += s.r;
        cnt[q]++;
      }
    }
  let rad = Array.from(sum, (v, i) => (cnt[i] ? v / cnt[i] : NaN));
  for (let i = 1; i <= BINS; i++) if (Number.isNaN(rad[i])) rad[i] = rad[i - 1];
  for (let i = BINS - 1; i >= 0; i--) if (Number.isNaN(rad[i])) rad[i] = rad[i + 1];
  for (let z = 0; z < 3; z++)
    rad = rad.map((v, i) => (rad[Math.max(0, i - 1)] + 2 * v + rad[Math.min(BINS, i + 1)]) / 4);
  const run = [0];
  for (let i = 1; i <= BINS; i++)
    run.push(run[i - 1] + Math.hypot((v1 - v0) / BINS, rad[i] - rad[i - 1]));
  const _zero = ((0 - v0) / (v1 - v0)) * BINS,
    on = (T, v) => {
      const f = Math.min(BINS - 1e-9, Math.max(0, ((v - v0) / (v1 - v0)) * BINS)),
        i = Math.floor(f);
      return T[i] + (T[i + 1] - T[i]) * (f - i);
    },
    mid = on(run, 0);
  const plane = graph([
      [-56, 104],
      [-46, 99.5],
      [-30, 90],
      [-12, 84.5],
      [3, 87],
      [12, 101],
    ]),
    lift = (i) => {
      const y = P[i * 3 + 1],
        z = P[i * 3 + 2],
        x = Math.abs(P[i * 3]);
      return z < 80 || x > 24 || y > 12 || y < -56
        ? 0
        : tilt * Math.max(0, z - plane(y)) * step(24, 17, x) * step(-55, -47, y) * step(12, 2, y);
    };
  const pos = [],
    out = [],
    idx = [],
    flat = [],
    chart = [],
    from = [],
    rest = [],
    charts = [];
  const put = (made, key, i, u, v, c) => {
    if (!made.has(key)) {
      made.set(key, from.length);
      from.push(i);
      pos.push(...at(i));
      out.push(...nor(i));
      flat.push(u, v);
      chart.push(c);
    }
    return made.get(key);
  };
  const area = (a, b, c) =>
    (flat[b * 2] - flat[a * 2]) * (flat[c * 2 + 1] - flat[a * 2 + 1]) -
    (flat[b * 2 + 1] - flat[a * 2 + 1]) * (flat[c * 2] - flat[a * 2]);
  for (const k of [0, 1, 2, 3, 4]) {
    const list = [];
    for (let t = 0; t < TN; t++) if (of[t] === k) list.push(t);
    if (!list.length) continue;
    const made = new Map(),
      c = charts.length;
    charts.push(
      ['the head', 'right ear, front', 'right ear, back', 'left ear, front', 'left ear, back'][k],
    );
    for (const t of list) {
      const v = [I[t * 3], I[t * 3 + 1], I[t * 3 + 2]];
      let uv;
      if (k === 0) {
        const s = v.map((i) => S[i] ?? sheet(at(i))),
          mean = Math.atan2(
            s.reduce((m, q) => m + Math.sin(q.w) * q.r, 0),
            s.reduce((m, q) => m + Math.cos(q.w) * q.r, 0),
          );
        uv = s.map((q) => {
          let w = q.w;
          while (w - mean > Math.PI) w -= 2 * Math.PI;
          while (w - mean < -Math.PI) w += 2 * Math.PI;
          return [w * on(rad, q.v), on(run, q.v) - mid, Math.round((w - q.w) / (2 * Math.PI))];
        });
        uv.forEach((q, j) => {
          q[1] += lift(v[j]);
        });
      } else {
        const s = k > 2 ? -1 : 1,
          back = k % 2 === 0 ? -1 : 1;
        uv = v.map((i) => {
          const [lx, y, z] = head.lean(...at(i)),
            [b, u] = head.earFrame(Math.abs(lx), y, z);
          return [b * s * back, u, 0];
        });
      }
      const A =
          (uv[1][0] - uv[0][0]) * (uv[2][1] - uv[0][1]) - (uv[1][1] - uv[0][1]) * (uv[2][0] - uv[0][0]),
        [p, q, r] = v.map(at),
        e = sub(q, p),
        f = sub(r, p),
        real = Math.hypot(
          e[1] * f[2] - e[2] * f[1],
          e[2] * f[0] - e[0] * f[2],
          e[0] * f[1] - e[1] * f[0],
        );
      if (A < real * flatEnough) {
        rest.push(t);
        continue;
      }
      v.forEach((i, q2) => {
        idx.push(put(made, `${i}|${uv[q2][2]}`, i, uv[q2][0], uv[q2][1], c));
      });
    }
  }
  // small islands that came loose go with the patches too; then every patch pulls towards its true shape
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  const hold = Float64Array.from(from, (i, q) =>
      chart[q]
        ? 0
        : grip *
          step(95, 70, Math.abs(P[i * 3])) *
          step(20, 55, P[i * 3 + 2]) *
          step(-135, -112, P[i * 3 + 1]) *
          step(75, 45, P[i * 3 + 1]),
    ),
    even = relax(g, flat, chart, { rounds, steps, spare: 0.01, hold });
  const bad = [];
  const keepIdx = [];
  flat.length = 0;
  for (const v of even.flat) flat.push(v);
  for (let t = 0; t < idx.length; t += 3) {
    const [a, b, c] = [idx[t], idx[t + 1], idx[t + 2]];
    if (area(a, b, c) <= 0) bad.push([from[a], from[b], from[c]]);
    else keepIdx.push(a, b, c);
  }
  const DPM = 12 /* points a mm: at 5, slivers from inside a nostril stayed on the strip under the tip and showed there as dark dashes */;
  let pushed = 0;
  for (let pass = 0; pass < 4; pass++) {
    const gone = new Uint8Array(keepIdx.length / 3),
      worth = (t) =>
        seen
          ? seen[from[keepIdx[t * 3]]] + seen[from[keepIdx[t * 3 + 1]]] + seen[from[keepIdx[t * 3 + 2]]]
          : t;
    let hit = 0;
    for (let c = 0; c < charts.length; c++) {
      let x0 = 1e9,
        y0 = 1e9,
        x1 = -1e9,
        y1 = -1e9;
      for (let i = 0; i < chart.length; i++)
        if (chart[i] === c) {
          x0 = Math.min(x0, flat[i * 2]);
          x1 = Math.max(x1, flat[i * 2]);
          y0 = Math.min(y0, flat[i * 2 + 1]);
          y1 = Math.max(y1, flat[i * 2 + 1]);
        }
      const w = Math.ceil((x1 - x0) * DPM) + 2,
        h = Math.ceil((y1 - y0) * DPM) + 2,
        own = new Int32Array(w * h).fill(-1);
      for (let t = 0; t < gone.length; t++) {
        const [a, b, d] = [keepIdx[t * 3], keepIdx[t * 3 + 1], keepIdx[t * 3 + 2]];
        if (chart[a] !== c || gone[t]) continue;
        const X = [a, b, d].map((i) => (flat[i * 2] - x0) * DPM),
          Y = [a, b, d].map((i) => (flat[i * 2 + 1] - y0) * DPM),
          D = (Y[1] - Y[2]) * (X[0] - X[2]) + (X[2] - X[1]) * (Y[0] - Y[2]);
        if (Math.abs(D) < 1e-9) continue;
        for (
          let y = Math.max(0, Math.floor(Math.min(...Y)));
          y <= Math.min(h - 1, Math.ceil(Math.max(...Y)));
          y++
        )
          for (
            let x = Math.max(0, Math.floor(Math.min(...X)));
            x <= Math.min(w - 1, Math.ceil(Math.max(...X)));
            x++
          ) {
            const u = ((Y[1] - Y[2]) * (x + 0.5 - X[2]) + (X[2] - X[1]) * (y + 0.5 - Y[2])) / D,
              v = ((Y[2] - Y[0]) * (x + 0.5 - X[2]) + (X[0] - X[2]) * (y + 0.5 - Y[2])) / D;
            if (u < 1e-3 || v < 1e-3 || u + v > 0.999) continue;
            const o = y * w + x,
              q = own[o];
            if (q < 0 || gone[q]) {
              own[o] = t;
              continue;
            }
            if (worth(q) < worth(t)) {
              gone[q] = 1;
              own[o] = t;
            } else gone[t] = 1;
            hit++;
            if (gone[t]) break;
          }
      }
    }
    if (!hit) break;
    const next = [];
    for (let t = 0; t < gone.length; t++) {
      const v = [keepIdx[t * 3], keepIdx[t * 3 + 1], keepIdx[t * 3 + 2]];
      if (gone[t]) {
        bad.push(v.map((i) => from[i]));
        pushed++;
      } else next.push(...v);
    }
    keepIdx.length = 0;
    for (const v of next) keepIdx.push(v);
  }
  const left = [...rest.map((t) => [I[t * 3], I[t * 3 + 1], I[t * 3 + 2]]), ...bad];
  const main = keepIdx.length / 3;
  if (left.length) {
    const used = new Map(),
      lp = [],
      ln = [],
      li = [],
      lf = [];
    for (const t of left)
      for (const i of t) {
        if (!used.has(i)) {
          used.set(i, lf.length);
          lf.push(i);
          lp.push(...at(i));
          ln.push(...nor(i));
        }
        li.push(used.get(i));
      }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
    lg.setAttribute('normal', new THREE.Float32BufferAttribute(ln, 3));
    lg.setIndex(li);
    lg.setAttribute('src', new THREE.Float32BufferAttribute(lf, 1));
    const u = byThree(lg),
      G = u.geometry,
      base = from.length,
      c0 = charts.length,
      src = G.attributes.src;
    for (let i = 0; i < src.count; i++) {
      from.push(src.getX(i));
      pos.push(...at(src.getX(i)));
      out.push(...nor(src.getX(i)));
      flat.push(u.flat[i * 2], u.flat[i * 2 + 1]);
      chart.push(c0 + u.chart[i]);
    }
    for (const i of G.index.array) keepIdx.push(base + i);
    for (let i = 0; i <= Math.max(...u.chart); i++) charts.push('patch');
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(out, 3));
  geometry.setIndex(keepIdx);
  log(
    `flat: ${charts.length} charts, ${main} triangles in the large ones, ${left.length} in patches (${pushed} because the sheet lay over itself), ${Math.round(performance.now() - t0)} ms`,
  );
  return { geometry, flat, chart, charts, from, S };
}
/** More room on the picture for the front of the face, less for what hair and collar hide. Works on the head's own chart only. */
export function favour({ flat, chart }, { behind = 0.38, neck = 0.4, crown = 0.35 } = {}) {
  const squeeze = (v, edge, soft, k) => {
    // slope 1 up to `edge`, then slowly down to slope k
    const s = Math.sign(v),
      a = Math.abs(v);
    if (a <= edge) return v;
    const d = a - edge;
    return s * (edge + k * d + (1 - k) * soft * (1 - Math.exp(-d / soft)));
  };
  return flat.map((v, i) => {
    if (chart[i >> 1] !== 0) return v * (chart[i >> 1] > 4 ? 0.9 : 0.8);
    return i % 2 === 0
      ? squeeze(v, 88, 30, behind)
      : v > 0
        ? squeeze(v, 62, 25, crown)
        : squeeze(v, 128, 20, neck);
  });
}
export { judge };
