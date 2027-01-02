// How good is a flat layout? Overlap, stretch and seams, per piece, in numbers.
import * as THREE from 'three';
import { unwrapUVs } from 'three/examples/jsm/utils/unwrapUVs.js';

const key = (p, i) =>
  `${Math.round(p[i * 3] * 1e5)},${Math.round(p[i * 3 + 1] * 1e5)},${Math.round(p[i * 3 + 2] * 1e5)}`;
export const pct = (list, q) => {
  const l = [...list].sort((a, b) => a[0] - b[0]);
  const all = l.reduce((n, x) => n + x[1], 0);
  let s = 0;
  for (const [v, w] of l) {
    s += w;
    if (s >= q * all) return v;
  }
  return l.at(-1)?.[0];
};
/** the layout that three.js makes, as metres and a chart number for each point */
export function byThree(geometry) {
  const m = new THREE.Mesh(geometry);
  const R = 8192;
  const r = unwrapUVs(m, { attribute: 'uv', mode: 'normal', resolution: R, padding: 1 });
  if (!r) throw new Error('no layout');
  const g = m.geometry,
    uv = g.attributes.uv,
    flat = [];
  for (let i = 0; i < uv.count; i++)
    flat.push((uv.getX(i) * R) / r.texelsPerUnit, (uv.getY(i) * R) / r.texelsPerUnit);
  const chart = new Array(uv.count).fill(-1),
    index = g.index.array;
  r.meshes[0].faceCharts.forEach((c, t) => {
    for (let k = 0; k < 3; k++) chart[index[t * 3 + k]] = Math.max(0, c);
  });
  return { geometry: g, flat, chart: chart.map((c) => Math.max(0, c)), left: r.warnings };
}
export function judge(geometry, flat, chart) {
  const P = geometry.attributes.position.array,
    I = geometry.index.array,
    size = [],
    odd = [],
    edges = new Map();
  let area = 0,
    over = 0,
    turned = 0;
  const cover = new Map();
  const res = 0.002;
  for (let t = 0; t < I.length; t += 3) {
    const [a, b, c] = [I[t], I[t + 1], I[t + 2]],
      u = [0, 1, 2].map((q) => P[b * 3 + q] - P[a * 3 + q]),
      v = [0, 1, 2].map((q) => P[c * 3 + q] - P[a * 3 + q]);
    const L = Math.hypot(...u),
      x = u.map((q) => q / L),
      n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]],
      A = Math.hypot(...n) / 2;
    if (!(A > 1e-12)) continue;
    const vx = v[0] * x[0] + v[1] * x[1] + v[2] * x[2],
      vy = (2 * A) / L,
      d1 = [flat[b * 2] - flat[a * 2], flat[b * 2 + 1] - flat[a * 2 + 1]],
      d2 = [flat[c * 2] - flat[a * 2], flat[c * 2 + 1] - flat[a * 2 + 1]];
    const j = [d1[0] / L, (d2[0] - (d1[0] / L) * vx) / vy, d1[1] / L, (d2[1] - (d1[1] / L) * vx) / vy],
      det = j[0] * j[3] - j[1] * j[2],
      s = j[0] ** 2 + j[1] ** 2 + j[2] ** 2 + j[3] ** 2,
      q = Math.sqrt(Math.max(0, s * s - 4 * det * det)),
      s1 = Math.sqrt((s + q) / 2),
      s2 = Math.sqrt(Math.max(0, (s - q) / 2));
    area += A;
    size.push([Math.sqrt(Math.abs(det)), A]);
    odd.push([s1 / Math.max(s2, 1e-9), A]);
    if (det <= 0) turned += A;
    for (const [p, r] of [
      [a, b],
      [b, c],
      [c, a],
    ]) {
      const [k1, k2] = [key(P, p), key(P, r)],
        k = k1 < k2 ? `${k1}|${k2}` : `${k2}|${k1}`;
      const e = edges.get(k) ?? {
        n: [],
        l: Math.hypot(P[p * 3] - P[r * 3], P[p * 3 + 1] - P[r * 3 + 1], P[p * 3 + 2] - P[r * 3 + 2]),
      };
      e.n.push(k1 < k2 ? [p, r] : [r, p]);
      edges.set(k, e);
    }
    // overlap inside one chart, on a 2 mm grid
    const q3 = [a, b, c].map((i) => [flat[i * 2] / res, flat[i * 2 + 1] / res]),
      D = (q3[1][1] - q3[2][1]) * (q3[0][0] - q3[2][0]) + (q3[2][0] - q3[1][0]) * (q3[0][1] - q3[2][1]);
    if (Math.abs(D) < 1e-12) continue;
    for (
      let y = Math.floor(Math.min(...q3.map((p) => p[1])));
      y <= Math.max(...q3.map((p) => p[1]));
      y++
    )
      for (
        let xx = Math.floor(Math.min(...q3.map((p) => p[0])));
        xx <= Math.max(...q3.map((p) => p[0]));
        xx++
      ) {
        const e =
            ((q3[1][1] - q3[2][1]) * (xx + 0.5 - q3[2][0]) +
              (q3[2][0] - q3[1][0]) * (y + 0.5 - q3[2][1])) /
            D,
          f =
            ((q3[2][1] - q3[0][1]) * (xx + 0.5 - q3[2][0]) +
              (q3[0][0] - q3[2][0]) * (y + 0.5 - q3[2][1])) /
            D;
        if (e < 1e-6 || f < 1e-6 || 1 - e - f < 1e-6) continue;
        const id = `${chart[a]}:${xx}:${y}`;
        if (cover.has(id)) over++;
        else cover.set(id, t);
      }
  }
  let seam = 0;
  for (const e of edges.values()) {
    if (e.n.length !== 2) continue;
    const [[a, b], [c, d]] = e.n;
    if (
      chart[a] !== chart[c] ||
      Math.hypot(flat[a * 2] - flat[c * 2], flat[a * 2 + 1] - flat[c * 2 + 1]) > 1e-5 ||
      Math.hypot(flat[b * 2] - flat[d * 2], flat[b * 2 + 1] - flat[d * 2 + 1]) > 1e-5
    )
      seam += e.l;
  }
  const mid = pct(size, 0.5);
  return {
    triangles: I.length / 3,
    charts: new Set(chart).size,
    overlap: +((100 * over) / Math.max(1, cover.size)).toFixed(2),
    turned: +((100 * turned) / area).toFixed(2),
    size5: +(pct(size, 0.05) / mid).toFixed(2),
    size95: +(pct(size, 0.95) / mid).toFixed(2),
    odd50: +pct(odd, 0.5).toFixed(2),
    odd95: +pct(odd, 0.95).toFixed(2),
    seam: +(seam / Math.sqrt(area)).toFixed(1),
  };
}
