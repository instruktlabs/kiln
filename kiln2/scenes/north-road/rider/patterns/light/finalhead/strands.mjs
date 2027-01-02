// Fewer and wider strands that hide as much of the skin as before. A strand is a ribbon: pairs of points and one tip.
import * as THREE from 'three';
import { only, pieces } from './lib.mjs';
import { tree } from './measure.mjs';

const hash = (i) => {
  let x = ((i + 1) * 2654435761) >>> 0;
  x ^= x >>> 15;
  x = Math.imul(x, 2246822519) >>> 0;
  x ^= x >>> 13;
  return (x >>> 0) / 4294967296;
};
/** How many points a strand has: the strands are shells of the same size, one after the other. */
export function strandSize(p) {
  let m = 0;
  for (let t = 0; t < p.I.length; t += 3) {
    const lo = Math.min(p.I[t], p.I[t + 1], p.I[t + 2]),
      hi = Math.max(p.I[t], p.I[t + 1], p.I[t + 2]);
    if (m && lo >= m) break;
    m = Math.max(m, hi + 1);
  }
  return m;
}
/** share: how many strands stay. wide: times as wide. rings: how many pairs of points stay (the first always). Groups of near strands shrink to one of them, so thick places stay thick. */
export function fewer(p, share, wide, rings) {
  const m = strandSize(p),
    n = p.P.length / 3 / m,
    pairs = (m - 1) / 2,
    root = (s) => [0, 1, 2].map((k) => (p.P[s * m * 3 + k] + p.P[(s * m + 1) * 3 + k]) / 2),
    R = Array.from({ length: n }, (_, s) => root(s)),
    cell = 0.003,
    grid = new Map(),
    key = (q) => q.map((v) => Math.floor(v / cell)).join();
  R.forEach((q, s) => {
    const k = key(q);
    grid.get(k)?.push(s) ?? grid.set(k, [s]);
  });
  const order = Array.from({ length: n }, (_, s) => s).sort((a, b) => hash(a) - hash(b)),
    gone = new Uint8Array(n),
    stay = [];
  let debt = 0;
  const long = (s) => Math.hypot(...[0, 1, 2].map((k) => p.P[(s * m + m - 1) * 3 + k] - R[s][k]));
  for (const s of order) {
    if (gone[s]) continue;
    debt += 1 / share;
    const size = Math.max(1, Math.round(debt));
    debt -= size;
    const c = R[s].map((v) => Math.floor(v / cell)),
      near = [];
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (let k = -1; k <= 1; k++)
          for (const o of grid.get([c[0] + i, c[1] + j, c[2] + k].join()) ?? [])
            if (!gone[o] && o !== s) near.push([Math.hypot(...R[o].map((v, q) => v - R[s][q])), o]);
    near.sort((a, b) => a[0] - b[0]);
    const group = [s, ...near.slice(0, size - 1).map((x) => x[1])];
    for (const o of group) gone[o] = 1;
    group.sort((a, b) => long(a) - long(b));
    stay.push(group[Math.floor(group.length * 0.6)]);
  }
  stay.sort((a, b) => a - b);
  const keep = [];
  for (let i = 0; i < pairs; i++)
    if (
      rings >= pairs ||
      i === 0 ||
      Math.round((i * rings) / pairs) !== Math.round(((i - 1) * rings) / pairs)
    )
      keep.push(i);
  while (keep.length > rings) keep.splice(1, 1);
  const I = [];
  for (const s of stay) {
    const b = s * m;
    for (let i = 0; i < keep.length; i++) {
      const a = b + keep[i] * 2;
      if (i < keep.length - 1) {
        const c = b + keep[i + 1] * 2;
        I.push(a, c, a + 1, a + 1, c, c + 1);
      } else I.push(a, b + m - 1, a + 1);
    }
  }
  // the same side to the front as before
  const q = only({ ...p, P: widen(p, m, wide) }, Uint32Array.from(I));
  return { ...q, strands: stay.length };
}
function widen(p, m, k) {
  const P = Float32Array.from(p.P);
  for (let i = 0; i < P.length / 3; i += m)
    for (let j = 0; j < m - 1; j += 2)
      for (let c = 0; c < 3; c++) {
        const a = P[(i + j) * 3 + c],
          b = P[(i + j + 1) * 3 + c],
          h = (a + b) / 2;
        P[(i + j) * 3 + c] = h + (a - h) * k;
        P[(i + j + 1) * 3 + c] = h + (b - h) * k;
      }
  return P;
}
/** Part of the lines from in front and from the sides that meet a strand before the skin, over the field where the full hair grows. */
export function cover(
  p,
  skin,
  full,
  {
    step = 0.00037,
    ways = [
      [0, 0, 1],
      [0.7, 0, 0.7],
      [-0.9, -0.2, 0.4],
    ],
  } = {},
) {
  const S = tree(skin.P, skin.I),
    H = tree(p.P, p.I),
    F = tree(full.P, full.I),
    ray = new THREE.Ray(),
    box = new THREE.Box3().setFromArray(full.P),
    c = box.getCenter(new THREE.Vector3()),
    r = box.getSize(new THREE.Vector3()).length() / 2,
    out = [];
  for (const w of ways) {
    const d = new THREE.Vector3(...w).normalize(),
      x = new THREE.Vector3(0, 1, 0).cross(d).normalize(),
      y = d.clone().cross(x);
    let a = 0,
      n = 0;
    for (let u = -r; u <= r; u += step * 2.3)
      for (let v = -r; v <= r; v += step * 2.3) {
        ray.origin.copy(c).addScaledVector(x, u).addScaledVector(y, v).addScaledVector(d, 0.4);
        ray.direction.copy(d).negate();
        const s = S.raycastFirst(ray, THREE.FrontSide);
        if (!s)
          continue; /* inside the field: a strand of the full hair lies within 1 mm of the line's end */
        q.copy(s.point);
        if (!F.closestPointToPoint(q, near, 0, 0.0012)) continue;
        n++;
        const h = H.raycastFirst(ray, THREE.DoubleSide);
        if (h && h.distance < s.distance) a++;
      }
    out.push(a / n);
  }
  return out;
}
const q = new THREE.Vector3(),
  near = {};
/** The width at which fewer strands hide as much as all did. */
export function match(p, skin, share, rings, log = () => {}) {
  const want = cover(p, skin, p),
    mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  let lo = 1,
    hi = 1.6 / share,
    k = 0,
    c;
  for (let i = 0; i < 7; i++) {
    k = (lo + hi) / 2;
    c = cover(fewer(p, share, k, rings), skin, p);
    if (mean(c) < mean(want)) lo = k;
    else hi = k;
  }
  log(
    `hides ${want.map((v) => v.toFixed(3))} before, ${c.map((v) => v.toFixed(3))} with ${k.toFixed(2)} times the width`,
  );
  return { wide: k, want, got: c };
}
