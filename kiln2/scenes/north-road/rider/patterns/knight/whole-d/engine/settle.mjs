// Plates are stiff. At every moment of the clip a `free` plate is moved as a whole, by as little as it takes, until it lies outside the padded body and outside the plates below it. What is left is measured.
// Plates with the same word, `free: 'shoulder'`, are riveted to one leather: they give way together, by one movement found from all their contacts. Each for itself, they come apart like cards.
import '../../../look/page.mjs';
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { about, add, apply, cross, dot, STILL, sub, times, unit } from './base.mjs';
import { bend } from './rig.mjs';

const tree = (P, I) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(P), 3));
  g.setIndex(Array.from(I));
  return { bvh: new MeshBVH(g), g, P: g.attributes.position.array, I: g.index.array };
};
const v = new THREE.Vector3(),
  hit = {};
/** How far p is outside of a surface, along the way the surface faces there. Nothing if it is farther than `most` or the nearest place is on an open edge. */
function outside(t, p, most, edge) {
  v.set(...p);
  const h = t.bvh.closestPointToPoint(v, hit, 0, most);
  if (!h) return undefined;
  const f = h.faceIndex * 3,
    [a, b, c] = [0, 1, 2].map((k) => t.I[f + k]),
    q = [h.point.x, h.point.y, h.point.z],
    at = (i) => [t.P[i * 3], t.P[i * 3 + 1], t.P[i * 3 + 2]],
    n = unit(cross(sub(at(b), at(a)), sub(at(c), at(a)))),
    d = sub(p, q),
    s = dot(d, n);
  if (edge && (edge[a] || edge[b] || edge[c]) && Math.hypot(...add(d, n, -s)) > 0.0008) return undefined;
  return { s, n: s >= 0 && h.distance > 1e-5 ? unit(d) : n, q, a };
}
/** Points on the open border of a mesh. */
const borders = (I, n, P) => {
  const count = new Map(),
    same = new Map(),
    id = Int32Array.from({ length: n }, (_, i) => {
      const k = [0, 1, 2].map((c) => Math.round(P[i * 3 + c] * 1e5)).join();
      if (!same.has(k)) same.set(k, i);
      return same.get(k);
    });
  for (let t = 0; t < I.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = id[I[t + k]],
        b = id[I[t + ((k + 1) % 3)]],
        q = a < b ? `${a},${b}` : `${b},${a}`;
      count.set(q, (count.get(q) ?? 0) + 1);
    }
  const e = new Uint8Array(n);
  for (const [q, c] of count) if (c === 1) for (const i of q.split(',')) e[i] = 1;
  for (let i = 0; i < n; i++) e[i] = e[id[i]];
  return e;
};

/** A plate hangs on straps: it goes no farther than `most` metres and turns no farther than `deg` degrees. */
const within = (X, c, most, deg) => {
  const d = sub(apply(X, c), c),
    a = Math.acos(Math.min(1, Math.max(-1, (X[0] + X[4] + X[8] - 1) / 2))),
    k = Math.min(1, most / (Math.hypot(...d) || 1e-9), (deg * Math.PI) / 180 / (a || 1e-9));
  if (k === 1) return X;
  const axis = [X[7] - X[5], X[2] - X[6], X[3] - X[1]],
    l = Math.hypot(...axis),
    R =
      l > 1e-9
        ? about(
            c,
            axis.map((u) => u / l),
            (k * a * 180) / Math.PI,
          )
        : STILL;
  return times([...STILL.slice(0, 9), ...d.map((u) => u * k)], R);
};
/** `plates`: { name, P, I, W, joint, free, with: the word it shares, give: [metres, degrees], lower: points from here on are inside, side } from the lowest up. `body`: { P, I, W, pad }. Returns the movement of every free joint in every frame, and the worst places. */
export function settle({ plates, body, frames }) {
  const moves = new Map(plates.filter((q) => q.free).map((q) => [q.joint, []])),
    worst = [],
    keep = (o) => {
      const k = `${o.what}|${o.into}`,
        w = worst.find((q) => q.key === k);
      if (!w) worst.push({ key: k, ...o });
      else if (o.mm > w.mm) Object.assign(w, o);
    };
  const list = plates.map((q) => {
    const n = q.P.length / 3,
      pick = [],
      used = new Set();
    for (let i = 0; i < n; i++) {
      const k = [0, 1, 2].map((c) => Math.round(q.P[i * 3 + c] / (q.free ? 0.011 : 0.009))).join();
      if (!used.has(k)) {
        used.add(k);
        pick.push(i);
      }
    }
    const c = [0, 1, 2].map((k) => {
      let s = 0;
      for (let i = 0; i < n; i++) s += q.P[i * 3 + k] / n;
      return s;
    });
    return { ...q, pick, c, edge: borders(q.I, n, q.P) };
  });
  const units = [];
  for (const q of list) {
    const u = q.with && units.find((o) => o[0].with === q.with && o[0].side === q.side);
    if (u) u.push(q);
    else units.push([q]);
  }
  const times3 = (l) => [0, 1, 2].map((k) => l.reduce((s, p) => s + p[k] / l.length, 0));
  const part = (v) => {
    let best = 0;
    for (let k = 1; k < 4; k++) if (body.W.V[v * 4 + k] > body.W.V[v * 4 + best]) best = k;
    return body.names?.[body.W.J[v * 4 + best]] ?? 'body';
  };
  let padTree;
  for (const f of frames) {
    const O = bend(body.shaped(f), body.W, f.M); // the padded body is all that is nearer to the skin than the padding is thick: a skin pushed out along its normals folds over itself between the breasts
    if (!padTree) {
      padTree = tree(O, body.I);
    } else {
      padTree.P.set(O);
      padTree.bvh.refit();
    }
    const laid = [];
    for (const few of units) {
      const q = few[0],
        own = few.flatMap((u) =>
          u.pick.map((i) => apply(f.M[u.joint], [u.P[i * 3], u.P[i * 3 + 1], u.P[i * 3 + 2]])),
        ),
        c = times3(few.map((u) => apply(f.M[u.joint], u.c))),
        below = laid.filter((l) => l.side * q.side >= 0 && !q.apart?.includes(l.name));
      let X = STILL;
      const contacts = (give) => {
        const o = [];
        own.forEach((p0) => {
          const p = apply(X, p0),
            b = outside(padTree, p, 0.044);
          if (b) b.s -= body.pad[b.a];
          if (b && b.s < give)
            o.push({ p, n: b.n, d: give - b.s, into: 'the padding', a: b.a, own: p0 });
          for (const l of below) {
            const h = outside(l.tree, p, 0.02, l.edge);
            if (h && h.s < give && h.s > -0.016)
              o.push({ p, n: h.n, d: give - h.s, into: l.name, own: p0 });
          }
        });
        return o;
      };
      if (q.free)
        for (let round = 0; round < 24; round++) {
          const C = contacts(0.0003);
          if (!C.length || Math.max(...C.map((k) => k.d)) < 0.0005) break;
          const A = Array.from({ length: 6 }, () => new Float64Array(7)),
            m = apply(X, c);
          const top = Math.max(...C.map((k) => k.d));
          for (const k of C) {
            const w = (k.d / top) ** 2 + 0.05,
              r = sub(k.p, m),
              t = cross(r, k.n),
              J = [...k.n, ...t];
            for (let a = 0; a < 6; a++) {
              for (let b = 0; b < 6; b++) A[a][b] += w * J[a] * J[b];
              A[a][6] += w * J[a] * k.d;
            }
          }
          for (let a = 0; a < 6; a++) A[a][a] += a < 3 ? 0.02 : 0.02 * 0.0036;
          for (let a = 0; a < 6; a++) {
            let p = a;
            for (let r = a + 1; r < 6; r++) if (Math.abs(A[r][a]) > Math.abs(A[p][a])) p = r;
            [A[a], A[p]] = [A[p], A[a]];
            for (let r = 0; r < 6; r++)
              if (r !== a) {
                const g = A[r][a] / A[a][a];
                for (let b = a; b < 7; b++) A[r][b] -= g * A[a][b];
              }
          }
          const x = A.map((r, a) => r[6] / r[a]),
            turn = Math.hypot(x[3], x[4], x[5]),
            R = turn > 1e-9 ? about(m, unit(x.slice(3)), (turn * 180) / Math.PI) : STILL;
          X = times([...STILL.slice(0, 9), x[0], x[1], x[2]], times(R, X));
        }
      if (q.free) X = within(X, c, ...(q.give ?? [0.022, 16]));
      for (const k of contacts(0))
        keep({
          what: `${q.name}${q.side > 0 ? ' left' : q.side < 0 ? ' right' : ''}`,
          into: k.a === undefined ? k.into : `the padding of the ${part(k.a)}`,
          mm: +(1000 * k.d).toFixed(1),
          t: +f.t.toFixed(2),
          at: k.p.map((u) => +u.toFixed(3)),
        });
      for (const u of few) {
        if (u.free) {
          f.M[u.joint] = times(X, f.M[u.joint]);
          moves.get(u.joint).push(X);
        }
        const M = f.M[u.joint],
          P = new Float32Array(u.P.length);
        for (let i = 0; i < P.length; i += 3) P.set(apply(M, [u.P[i], u.P[i + 1], u.P[i + 2]]), i);
        laid.push({ name: u.name, side: u.side, edge: u.edge, tree: tree(P, u.outside) });
      }
    }
  }
  return { moves, worst: worst.filter((w) => w.mm > 0.3).sort((a, b) => b.mm - a.mm) };
}
