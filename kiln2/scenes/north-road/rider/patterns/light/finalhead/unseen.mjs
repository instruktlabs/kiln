// What nobody can ever see: from the middle of each triangle lines go out to its open side. If in no pose enough of them get away, the triangle is hidden.
import * as THREE from 'three';
import { pieces, weld } from './lib.mjs';
import { tree } from './measure.mjs';

const span = (P, a, b) =>
  Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]);
/** poses: functions that give the places of a piece; the first is the rest. blocks: which pieces hide others (no hair, no glass). test: which are asked.
 *  rays: lines a side. need: so many of them must get away before a place counts as seen; one alone only found a slit. floor: below this height nothing gets away within `round` of the middle (the cut of a neck).
 *  margin: this far along the skin beyond what can be seen everything stays. least: smaller hidden islands stay too. */
export function seen(
  g,
  poses,
  {
    blocks,
    test,
    rays = 48,
    need = 3,
    lift = 5e-5,
    margin = 0.006,
    least = 40,
    floor = -Infinity,
    round = 0.11,
    widest = 86,
    reach = 0.015,
    say = () => {},
  } = {},
) {
  const all = pieces(g),
    list = all.filter(test),
    lines = new Map(list.map((p) => [p.name, new Uint8Array(p.I.length / 3)])),
    t0 = performance.now(),
    ray = new THREE.Ray(),
    up = Math.cos((widest * Math.PI) / 180),
    rest = new Map();
  let shot = 0,
    number = 0;
  const dirs = Array.from({ length: rays }, (_, i) => {
      const z = 1 - ((i + 0.5) / rays) * (1 - up),
        r = Math.sqrt(1 - z * z),
        a = i * Math.PI * (3 - Math.sqrt(5));
      return [r * Math.cos(a), r * Math.sin(a), z];
    }),
    cell = (x, y, z) => `${Math.floor(x / reach)},${Math.floor(y / reach)},${Math.floor(z / reach)}`;
  for (const pose of poses) {
    number++;
    const P = [],
      I = [],
      at = new Map(),
      stirred = new Set();
    for (const p of all) {
      if (!blocks(p) && !test(p)) continue;
      const X = pose(p).P;
      at.set(p.name, X);
      // after the first pose only what lies near something that moved is asked again
      if (number === 1) rest.set(p.name, X);
      else {
        const Y = rest.get(p.name);
        for (let i = 0; i < X.length; i += 3)
          if (
            Math.abs(X[i] - Y[i]) + Math.abs(X[i + 1] - Y[i + 1]) + Math.abs(X[i + 2] - Y[i + 2]) >
            1e-4
          )
            for (let a = -1; a <= 1; a++)
              for (let b = -1; b <= 1; b++)
                for (let c = -1; c <= 1; c++)
                  stirred.add(cell(X[i] + a * reach, X[i + 1] + b * reach, X[i + 2] + c * reach));
      }
      if (blocks(p)) {
        const o = P.length / 3;
        for (const v of X) P.push(v);
        for (const v of p.I) I.push(v + o);
      }
    }
    const T = tree(P, I);
    say(`pose ${number}: ${Math.round(performance.now() - t0)} ms, ${shot} lines so far`);
    const away = (m, N, t) => {
      const q = Math.abs(N[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0],
        x = [q[1] * N[2] - q[2] * N[1], q[2] * N[0] - q[0] * N[2], q[0] * N[1] - q[1] * N[0]],
        l = Math.hypot(...x),
        e = x.map((v) => v / l),
        f = [N[1] * e[2] - N[2] * e[1], N[2] * e[0] - N[0] * e[2], N[0] * e[1] - N[1] * e[0]],
        turn = (((t * 2654435761) >>> 0) / 4294967296) * 6.2832,
        c = Math.cos(turn),
        s = Math.sin(turn);
      let got = 0;
      ray.origin.set(m[0] + N[0] * lift, m[1] + N[1] * lift, m[2] + N[2] * lift);
      for (const d of dirs) {
        const u = d[0] * c - d[1] * s,
          v = d[0] * s + d[1] * c;
        ray.direction.set(
          e[0] * u + f[0] * v + N[0] * d[2],
          e[1] * u + f[1] * v + N[1] * d[2],
          e[2] * u + f[2] * v + N[2] * d[2],
        );
        if (ray.direction.y < 0 && floor > -Infinity) {
          const k = (floor - ray.origin.y) / ray.direction.y;
          if (
            k > 0 &&
            Math.hypot(ray.origin.x + ray.direction.x * k, ray.origin.z + ray.direction.z * k) < round
          )
            continue;
        }
        shot++;
        if (!T.raycastFirst(ray, THREE.DoubleSide) && ++got >= 6) break;
      }
      return got;
    };
    for (const p of list) {
      const L = lines.get(p.name),
        X = at.get(p.name),
        both = g.json.materials[p.raw.material].doubleSided;
      for (let t = 0; t < L.length; t++) {
        if (L[t] >= 6) continue;
        const [a, b, c] = [p.I[t * 3] * 3, p.I[t * 3 + 1] * 3, p.I[t * 3 + 2] * 3],
          m = [0, 1, 2].map((k) => (X[a + k] + X[b + k] + X[c + k]) / 3);
        if (number > 1 && !stirred.has(cell(...m))) continue;
        const u = [0, 1, 2].map((k) => X[b + k] - X[a + k]),
          v = [0, 1, 2].map((k) => X[c + k] - X[a + k]),
          n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]],
          l = Math.hypot(...n) || 1;
        for (const s of both ? [1, -1] : [1])
          L[t] = Math.max(
            L[t],
            away(
              m,
              n.map((w) => (s * w) / l),
              t,
            ),
          );
      }
    }
  }
  say(`${shot} lines in ${Math.round(performance.now() - t0)} ms`);
  return { lines, shot, ...settle(list, lines, { need, margin, least }) };
}
/** From counted lines to what stays: the margin along the skin, and no small holes. */
export function settle(list, lines, { need = 3, margin = 0.006, least = 40 } = {}) {
  const keep = new Map(),
    facts = {};
  for (const p of list) {
    const L = lines.get(p.name),
      K = Uint8Array.from(L, (v) => (v >= need ? 1 : 0)),
      id = weld(p.P),
      n = id.length,
      was = K.reduce((a, b) => a + b, 0),
      sides = () => {
        const near = Array.from({ length: n }, () => []);
        for (let t = 0; t < K.length; t++)
          for (let k = 0; k < 3; k++) {
            const a = id[p.I[t * 3 + k]],
              b = id[p.I[t * 3 + ((k + 1) % 3)]];
            near[a].push(b);
            near[b].push(a);
          }
        return near;
      },
      near = sides();
    // seen specks in a slit: an island of fewer than `least` seen triangles amid hidden ones does not count
    const islands = (v) => {
      const edge = new Map(),
        top = Int32Array.from({ length: K.length }, (_, i) => i),
        find = (a) => {
          while (top[a] !== a) a = top[a] = top[top[a]];
          return a;
        };
      for (let t = 0; t < K.length; t++) {
        if (K[t] !== v) continue;
        for (let k = 0; k < 3; k++) {
          const a = id[p.I[t * 3 + k]],
            b = id[p.I[t * 3 + ((k + 1) % 3)]],
            key = a < b ? a * n + b : b * n + a,
            o = edge.get(key);
          if (o === undefined) edge.set(key, t);
          else {
            const r = find(o),
              s = find(t);
            if (r !== s) top[s] = r;
          }
        }
      }
      const size = new Map();
      for (let t = 0; t < K.length; t++) if (K[t] === v) size.set(find(t), (size.get(find(t)) ?? 0) + 1);
      return (t) => size.get(find(t));
    };
    const lit = islands(1);
    for (let t = 0; t < K.length; t++) if (K[t] === 1 && lit(t) < least) K[t] = 0;
    const far = new Float64Array(n).fill(Infinity);
    for (let t = 0; t < K.length; t++) if (K[t]) for (let k = 0; k < 3; k++) far[id[p.I[t * 3 + k]]] = 0;
    let wave = [];
    for (let i = 0; i < n; i++) if (far[i] === 0) wave.push(i);
    while (wave.length) {
      const next = new Set();
      for (const a of wave)
        for (const b of near[a]) {
          const d = far[a] + span(p.P, a, b);
          if (d < far[b] - 1e-9 && d <= margin) {
            far[b] = d;
            next.add(b);
          }
        }
      wave = [...next];
    }
    for (let t = 0; t < K.length; t++)
      if (!K[t] && [0, 1, 2].some((k) => far[id[p.I[t * 3 + k]]] <= margin)) K[t] = 1;
    const edged = K.reduce((a, b) => a + b, 0),
      dark = islands(0);
    for (let t = 0; t < K.length; t++) if (!K[t] && dark(t) < least) K[t] = 1;
    keep.set(p.name, K);
    facts[p.name] = {
      triangles: K.length,
      'can be seen': was,
      'with margin': edged,
      stays: K.reduce((a, b) => a + b, 0),
    };
  }
  return { keep, facts };
}
export const left = (p, K) => {
  const o = [];
  for (let t = 0; t < K.length; t++) if (K[t]) o.push(p.I[t * 3], p.I[t * 3 + 1], p.I[t * 3 + 2]);
  return Uint32Array.from(o);
};
