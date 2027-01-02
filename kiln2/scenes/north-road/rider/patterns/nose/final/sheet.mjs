// One picture sheet for a skin that is already laid flat: packs the charts, then asks the skin's own function what every texel looks like.
// Works in bands, so that a 4096 sheet does not need a gigabyte.

import * as THREE from 'three';
import { potpack } from 'three/examples/jsm/libs/potpack.module.js';

const h3 = (x, y, z) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export const hash = h3;
/** Smooth noise from 0 to 1, the same bits everywhere. */
export const noise = (x, y, z) => {
  const X = Math.floor(x),
    Y = Math.floor(y),
    Z = Math.floor(z),
    a = x - X,
    b = y - Y,
    c = z - Z,
    u = a * a * (3 - 2 * a),
    v = b * b * (3 - 2 * b),
    w = c * c * (3 - 2 * c),
    l = (p, q, t) => p + (q - p) * t;
  return l(
    l(l(h3(X, Y, Z), h3(X + 1, Y, Z), u), l(h3(X, Y + 1, Z), h3(X + 1, Y + 1, Z), u), v),
    l(l(h3(X, Y, Z + 1), h3(X + 1, Y, Z + 1), u), l(h3(X, Y + 1, Z + 1), h3(X + 1, Y + 1, Z + 1), u), v),
    w,
  );
};
/** Distance to the nearest of scattered points, one in each cell, and that point's own number. */
export const dots = (x, y, z) => {
  const X = Math.floor(x),
    Y = Math.floor(y),
    Z = Math.floor(z);
  let best = 9,
    id = 0;
  for (let k = -1; k <= 1; k++)
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) {
        const a = X + i,
          b = Y + j,
          c = Z + k,
          dx = a + h3(a, b, c) - x,
          dy = b + h3(a + 71, b, c) - y,
          dz = c + h3(a, b + 53, c) - z,
          d = dx * dx + dy * dy + dz * dz;
        if (d < best) {
          best = d;
          id = h3(a, b, c + 31);
        }
      }
  return [Math.sqrt(best), id];
};
const srgb = (v) =>
  Math.round(
    255 * (v <= 0.0031308 ? 12.92 * Math.max(0, v) : 1.055 * Math.min(1, v) ** (1 / 2.4) - 0.055),
  );
/** flat and chart say where every point lies; extra: numbers per point that the surface function wants, such as openness. */
export function sheet(
  { geometry, flat, chart, extra = {}, surface },
  { size = 2048, pad = 4, band = 256, log = console.log } = {},
) {
  const t0 = performance.now(),
    P = geometry.attributes.position.array,
    N = geometry.attributes.normal.array,
    I = geometry.index.array,
    n = P.length / 3,
    count = Math.max(...chart) + 1;
  const B = Array.from({ length: count }, () => ({ x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 }));
  for (let i = 0; i < n; i++) {
    const b = B[chart[i]],
      x = flat[i * 2],
      y = flat[i * 2 + 1];
    b.x0 = Math.min(b.x0, x);
    b.y0 = Math.min(b.y0, y);
    b.x1 = Math.max(b.x1, x);
    b.y1 = Math.max(b.y1, y);
  }
  let lo = 0.5,
    hi = 60,
    best;
  for (let t = 0; t < 20; t++) {
    const d = Math.sqrt(lo * hi);
    for (const b of B) {
      b.w = Math.ceil((b.x1 - b.x0) * d) + pad * 2;
      b.h = Math.ceil((b.y1 - b.y0) * d) + pad * 2;
    }
    const r = potpack([...B]); /* a copy: potpack puts its list in another order */
    if (Math.max(r.w, r.h) <= size) {
      lo = d;
      best = B.map((b) => [b.x, b.y]);
    } else hi = d;
  }
  const uv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const c = chart[i];
    uv[i * 2] = (best[c][0] + pad + (flat[i * 2] - B[c].x0) * lo) / size;
    uv[i * 2 + 1] = (best[c][1] + pad + (flat[i * 2 + 1] - B[c].y0) * lo) / size;
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  const color = new Uint8Array(size * size * 4),
    orm = new Uint8Array(size * size * 4),
    normal = new Uint8Array(size * size * 4),
    has = new Uint8Array(size * size),
    keys = Object.keys(extra),
    W = 6 + keys.length;
  let filled = 0;
  const tops = [];
  for (let t = 0; t < I.length; t += 3) {
    const y = [I[t], I[t + 1], I[t + 2]].map((i) => uv[i * 2 + 1] * size);
    tops.push([Math.floor(Math.min(...y)), Math.ceil(Math.max(...y)), t]);
  }
  for (let y0 = 0; y0 < size; y0 += band) {
    const a0 = Math.max(0, y0 - 1),
      a1 = Math.min(size, y0 + band + 1),
      rows = a1 - a0,
      A = new Float32Array(rows * size * W),
      own = new Int32Array(rows * size).fill(-1),
      sure = new Uint8Array(rows * size),
      H = new Float32Array(rows * size);
    for (const [ty0, ty1, t] of tops) {
      if (ty1 < a0 - 1 || ty0 > a1) continue;
      const [a, b, c] = [I[t], I[t + 1], I[t + 2]],
        ax = uv[a * 2] * size,
        ay = uv[a * 2 + 1] * size,
        bx = uv[b * 2] * size,
        by = uv[b * 2 + 1] * size,
        cx = uv[c * 2] * size,
        cy = uv[c * 2 + 1] * size,
        d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
      if (Math.abs(d) < 1e-9) continue;
      for (let y = Math.max(a0, ty0 - 1); y <= Math.min(a1 - 1, ty1 + 1); y++)
        for (
          let x = Math.max(0, Math.floor(Math.min(ax, bx, cx)) - 1);
          x <= Math.min(size - 1, Math.ceil(Math.max(ax, bx, cx)) + 1);
          x++
        ) {
          let u = ((by - cy) * (x + 0.5 - cx) + (cx - bx) * (y + 0.5 - cy)) / d,
            v = ((cy - ay) * (x + 0.5 - cx) + (ax - cx) * (y + 0.5 - cy)) / d,
            w = 1 - u - v;
          const inside = u >= -1e-4 && v >= -1e-4 && w >= -1e-4,
            o = (y - a0) * size + x;
          if (!inside) {
            if (sure[o] || own[o] >= 0) continue;
            u = Math.max(0, u);
            v = Math.max(0, v);
            w = Math.max(0, w);
            const sum = u + v + w;
            u /= sum;
            v /= sum;
            w /= sum;
            const qx = ax * u + bx * v + cx * w - x - 0.5,
              qy = ay * u + by * v + cy * w - y - 0.5;
            if (qx * qx + qy * qy > 1.1) continue;
          } else sure[o] = 1;
          own[o] = chart[a];
          const q = o * W;
          for (let k = 0; k < 3; k++) {
            A[q + k] = P[a * 3 + k] * u + P[b * 3 + k] * v + P[c * 3 + k] * w;
            A[q + 3 + k] = N[a * 3 + k] * u + N[b * 3 + k] * v + N[c * 3 + k] * w;
          }
          for (let k = 0; k < keys.length; k++) {
            const E = extra[keys[k]];
            A[q + 6 + k] = E[a] * u + E[b] * v + E[c] * w;
          }
        }
    }
    const at = {};
    for (let y = a0; y < a1; y++)
      for (let x = 0; x < size; x++) {
        const o = (y - a0) * size + x;
        if (own[o] < 0) continue;
        const q = o * W,
          l = Math.hypot(A[q + 3], A[q + 4], A[q + 5]) || 1;
        at.x = A[q];
        at.y = A[q + 1];
        at.z = A[q + 2];
        at.nx = A[q + 3] / l;
        at.ny = A[q + 4] / l;
        at.nz = A[q + 5] / l;
        for (let k = 0; k < keys.length; k++) at[keys[k]] = A[q + 6 + k];
        const s = surface(at);
        H[o] = s.height ?? 0;
        if (y < y0 || y >= y0 + band) continue;
        const g = (y * size + x) * 4;
        has[y * size + x] = 1;
        filled++;
        color[g] = srgb(s.color[0]);
        color[g + 1] = srgb(s.color[1]);
        color[g + 2] = srgb(s.color[2]);
        color[g + 3] = 255;
        orm[g] = 255 * Math.min(1, Math.max(0, s.open ?? at.open ?? 1));
        orm[g + 1] = 255 * Math.min(1, Math.max(0.04, s.rough));
        orm[g + 2] = 255 * (s.metal ?? 0);
        orm[g + 3] = 255;
      }
    for (let y = y0; y < Math.min(size, y0 + band); y++)
      for (let x = 0; x < size; x++) {
        const o = (y - a0) * size + x;
        if (own[o] < 0) continue;
        const side = (i, j) => {
            const X = x + i,
              Y = y + j - a0;
            if (X < 0 || X >= size || Y < 0 || Y >= rows) return o;
            const r = Y * size + X;
            return own[r] === own[o] ? r : o;
          },
          slope = (r, s) => {
            if (r === s) return 0;
            const d = Math.hypot(
              A[r * W] - A[s * W],
              A[r * W + 1] - A[s * W + 1],
              A[r * W + 2] - A[s * W + 2],
            );
            return d > 1e-5 ? (H[s] - H[r]) / Math.max(d, 0.02) : 0;
          };
        const du = slope(side(-1, 0), side(1, 0)),
          dv = slope(side(0, -1), side(0, 1)),
          m = Math.hypot(du, dv, 1),
          g = (y * size + x) * 4;
        normal[g] = 127.5 - (127.5 * du) / m;
        normal[g + 1] = 127.5 + (127.5 * dv) / m;
        normal[g + 2] = 127.5 + 127.5 / m;
        normal[g + 3] = 255;
      }
  }
  for (const [T, rest] of [
    [color, [150, 110, 95]],
    [orm, [255, 140, 0]],
    [normal, [128, 128, 255]],
  ])
    fill(T, has, size, rest);
  log(
    `sheet ${size}: ${((filled / size / size) * 100).toFixed(0)} % used, ${lo.toFixed(2)} texels a mm on the face, ${count} charts, ${Math.round(performance.now() - t0)} ms`,
  );
  return { color, orm, normal, size, perMm: lo, uv, used: filled / size / size };
}
function fill(T, has, size, rest) {
  let S = size,
    v = new Float32Array(S * S * 4);
  for (let o = 0; o < S * S; o++)
    if (has[o]) {
      v[o * 4] = T[o * 4];
      v[o * 4 + 1] = T[o * 4 + 1];
      v[o * 4 + 2] = T[o * 4 + 2];
      v[o * 4 + 3] = 1;
    }
  const stack = [[S, v]];
  while (S > 1) {
    const h = S >> 1,
      up = new Float32Array(h * h * 4);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < h; x++) {
        const o = (y * h + x) * 4;
        let w = 0;
        for (let k = 0; k < 4; k++) {
          const q = ((2 * y + (k >> 1)) * S + 2 * x + (k & 1)) * 4,
            m = v[q + 3];
          if (!m) continue;
          w += m;
          up[o] += v[q] * m;
          up[o + 1] += v[q + 1] * m;
          up[o + 2] += v[q + 2] * m;
        }
        if (w) {
          up[o] /= w;
          up[o + 1] /= w;
          up[o + 2] /= w;
          up[o + 3] = 1;
        }
      }
    S = h;
    v = up;
    stack.push([S, v]);
  }
  for (let n = stack.length - 2; n >= 0; n--) {
    const [a, A] = stack[n],
      [b, B] = stack[n + 1];
    for (let y = 0; y < a; y++)
      for (let x = 0; x < a; x++) {
        const o = (y * a + x) * 4;
        if (A[o + 3]) continue;
        const q = ((y >> 1) * b + (x >> 1)) * 4;
        for (let c = 0; c < 4; c++) A[o + c] = B[q + c];
      }
  }
  const F = stack[0][1];
  for (let o = 0; o < size * size; o++)
    if (!has[o]) {
      for (let c = 0; c < 3; c++) T[o * 4 + c] = F[o * 4 + 3] ? F[o * 4 + c] : rest[c];
      T[o * 4 + 3] = 255;
    }
}
