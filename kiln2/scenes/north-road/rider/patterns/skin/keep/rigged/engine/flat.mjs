// Lays a closed skin flat: it is cut into regions, each region into the side you see from above and the side you see from below.

import * as THREE from 'three';
import { judge } from '../../../look/layout.mjs';
import { relax } from '../../../look/relax.mjs';
import { cross, dot, unit } from './base.mjs';

/** region(t) says which region triangle t is in; ups[region] is the way to look at it from. */
export function halves(P, I, region, ups, { density = [], rounds = 14, steps = 60 } = {}) {
  const T = I.length / 3,
    of = new Int32Array(T),
    n = P.length / 3,
    edge = new Map(),
    nb = Array.from({ length: T }, () => []),
    N = [];
  for (let t = 0; t < T; t++) {
    const [a, b, c] = [0, 1, 2].map((k) => I[t * 3 + k] * 3),
      u = [0, 1, 2].map((k) => P[b + k] - P[a + k]),
      v = [0, 1, 2].map((k) => P[c + k] - P[a + k]);
    N.push(unit(cross(u, v)));
    const r = region(t);
    of[t] = r * 2 + (dot(N[t], ups[r]) >= 0 ? 0 : 1);
    for (let k = 0; k < 3; k++) {
      const p = I[t * 3 + k],
        q = I[t * 3 + ((k + 1) % 3)],
        id = p < q ? p * n + q : q * n + p;
      if (edge.has(id)) {
        const o = edge.get(id);
        nb[t].push(o);
        nb[o].push(t);
      } else edge.set(id, t);
    }
  }
  const own = new Int32Array(T).fill(-1);
  let pieces = 0;
  for (let s = 0; s < T; s++) {
    if (own[s] >= 0) continue;
    const g = [s];
    own[s] = pieces;
    for (let q = 0; q < g.length; q++)
      for (const o of nb[g[q]])
        if (own[o] < 0) {
          own[o] = pieces;
          g.push(o);
        }
    pieces++;
  }
  // smooth the cuts: a triangle goes with two of its neighbours; pieces that are cut off go with what they touch most
  for (let pass = 0; pass < 12; pass++) {
    let moved = 0;
    for (let t = 0; t < T; t++) {
      const [a, b, c] = nb[t].map((o) => of[o]);
      const to = a === b || a === c ? a : b === c ? b : of[t];
      if (to !== of[t]) {
        of[t] = to;
        moved++;
      }
    }
    if (!moved) break;
  }
  for (let pass = 0; pass < 4; pass++) {
    const seen = new Int32Array(T).fill(-1),
      groups = [];
    for (let s = 0; s < T; s++) {
      if (seen[s] >= 0) continue;
      const g = [s];
      seen[s] = groups.length;
      for (let q = 0; q < g.length; q++)
        for (const o of nb[g[q]])
          if (seen[o] < 0 && of[o] === of[s]) {
            seen[o] = groups.length;
            g.push(o);
          }
      groups.push(g);
    }
    const big = new Map();
    groups.forEach((g) => {
      const k = of[g[0]] + 64 * own[g[0]];
      if (!big.has(k) || big.get(k).length < g.length) big.set(k, g);
    });
    let moved = 0;
    for (const g of groups) {
      if (big.get(of[g[0]] + 64 * own[g[0]]) === g) continue;
      const votes = new Map();
      for (const t of g)
        for (const o of nb[t]) if (of[o] !== of[t]) votes.set(of[o], (votes.get(of[o]) ?? 0) + 1);
      const best = [...votes].sort((a, b) => b[1] - a[1])[0];
      if (best) {
        for (const t of g) of[t] = best[0];
        moved++;
      }
    }
    if (!moved) break;
  }
  const from = [],
    flat = [],
    chart = [],
    idx = new Int32Array(I.length),
    made = new Map(),
    names = [...new Set(of)].sort((a, b) => a - b);
  for (let t = 0; t < T; t++)
    for (let k = 0; k < 3; k++) {
      const v = I[t * 3 + k],
        id = v * 64 + of[t];
      let m = made.get(id);
      if (m === undefined) {
        m = from.length;
        made.set(id, m);
        from.push(v);
        const r = of[t] >> 1,
          up = ups[r].map((q) => (of[t] & 1 ? -q : q)),
          x = unit(cross(Math.abs(up[0]) > 0.9 ? [0, 0, 1] : [1, 0, 0], up)),
          y = cross(up, x),
          p = [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]];
        flat.push(dot(p, x), dot(p, y));
        chart.push(names.indexOf(of[t]));
      }
      idx[t * 3 + k] = m;
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute(
    'position',
    new THREE.BufferAttribute(
      Float32Array.from(from.flatMap((v) => [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]])),
      3,
    ),
  );
  g.setIndex(new THREE.BufferAttribute(Uint32Array.from(idx), 1));
  const eased = relax(g, flat, chart, { rounds, steps }),
    facts = judge(g, eased.flat, chart);
  const thick = names.map((k) => density[k >> 1] ?? 1);
  return {
    from: Int32Array.from(from),
    I: idx,
    flat: eased.flat.map((v, i) => v * thick[chart[i >> 1]]),
    chart,
    facts,
  };
}
