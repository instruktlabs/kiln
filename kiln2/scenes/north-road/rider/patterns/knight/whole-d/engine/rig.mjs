// From the bones of a program to the joints of a file, and how much each point follows which joint.
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { about, apply, dot, len, STILL, sub, times } from './base.mjs';
import { slope3 } from './forms.mjs';
import { heatWeights, largest } from './heat.mjs';
import { standBy } from './stance.mjs';

/** Each bone is a joint. A bone that turns gets three more along it, and a bone that bends far gets one at half its angle. */
export function rig(bones) {
  const joints = [],
    main = new Map(),
    turns = new Map(),
    half = new Map();
  const put = (name, bone, parent, at, moves, share) =>
    joints.push({ name, bone, parent, at, moves, share }) - 1;
  for (const b of bones) {
    const t = b.parent && turns.get(b.parent),
      up = !b.parent
        ? -1
        : t
          ? t[Math.round(Math.min(1, Math.max(0, b.hangs)) * (t.length - 1))]
          : main.get(b.parent);
    const name = b.called ?? `bone ${bones.indexOf(b) + 1}`,
      far = Math.max(0, ...b.moves.map((m) => Math.max(...m.range.map(Math.abs))));
    const i = put(name, b, up, b.a, b.moves, 1);
    main.set(b, i);
    if (b.parent && far > 30) half.set(b, put(`${name} half`, b, up, b.a, b.moves, 0.5));
    if (b.turn)
      turns.set(b, [
        i,
        ...[1, 2, 3].map((k) => put(`${name} turn ${k}`, b, i, b.at(k / 3).at, [b.turn], k / 3)),
      ]);
  }
  return { bones, joints, main, turns, half };
}
/** Where every joint goes in a pose, as movements from rest. `value` maps a move to degrees. */
export function stand({ joints }, value) {
  if (value.turns) return standBy({ joints }, value);
  const M = [];
  joints.forEach((j, i) => {
    let m = j.parent < 0 ? STILL : M[j.parent];
    for (const v of j.moves) {
      const a = (value.get(v) ?? 0) * j.share;
      if (a) m = times(m, about(j.at, v.about, a));
    }
    M[i] = m;
  });
  return M;
}
/** Weights for the joints from weights for the bones: first the half-way joints, then the joints along a turning bone. */
export function share(P, W, { bones, joints, main, turns, half }, keep = 4) {
  const n = P.length / 3,
    out = joints.map(() => new Float64Array(n)),
    at = new Map(bones.map((b, i) => [b, i]));
  const pairs = bones.filter((b) => half.has(b)).map((b) => [at.get(b.parent), at.get(b), half.get(b)]);
  const w = new Float64Array(bones.length),
    want = new Float64Array(bones.length);
  for (let i = 0; i < n; i++) {
    for (let b = 0; b < bones.length; b++) w[b] = Math.max(0, W[b][i]);
    want.fill(0);
    for (const [p, c] of pairs) {
      const m = Math.min(w[p], w[c]);
      want[p] += m;
      want[c] += m;
    }
    const give = pairs.map(([p, c]) => {
      const m = Math.min(w[p], w[c]);
      return m ? m * Math.min(1, w[p] / want[p], w[c] / want[c]) : 0;
    });
    pairs.forEach(([p, c, h], k) => {
      w[p] -= give[k];
      w[c] -= give[k];
      out[h][i] += 2 * give[k];
    });
    for (let b = 0; b < bones.length; b++) {
      if (!w[b]) continue;
      const t = turns.get(bones[b]);
      if (!t) {
        out[main.get(bones[b])][i] += w[b];
        continue;
      }
      const s =
          Math.min(1, Math.max(0, bones[b].shareOf([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]))) *
          (t.length - 1),
        k = Math.min(t.length - 2, Math.floor(s));
      out[t[k]][i] += w[b] * (1 - (s - k));
      out[t[k + 1]][i] += w[b] * (s - k);
    }
  }
  return compact(largest(out, keep, true));
}
/** Four joints and four weights a point. */
export function compact(W, keep = 4) {
  const n = W[0].length,
    J = new Uint16Array(n * keep),
    V = new Float32Array(n * keep);
  for (let i = 0; i < n; i++) {
    const a = [];
    W.forEach((w, j) => {
      if (w[i] > 1e-5) a.push([w[i], j]);
    });
    a.sort((p, q) => q[0] - p[0]);
    const s = a.slice(0, keep).reduce((t, [w]) => t + w, 0) || 1;
    a.slice(0, keep).forEach(([w, j], k) => {
      J[i * keep + k] = j;
      V[i * keep + k] = w / s;
    });
    if (!a.length) V[i * keep] = 1;
  }
  return { J, V, keep };
}
export function weigh(P, I, rigged) {
  const { W } = heatWeights(
    P,
    I,
    rigged.bones.map((b) => ({ from: b.a, to: b.b })),
  );
  return { bone: W, ...share(P, W, rigged) };
}

/** The blended movement of a point. */
export const blended = ({ J, V, keep }, M, i, out = new Float64Array(12)) => {
  out.fill(0);
  for (let k = 0; k < keep; k++) {
    const w = V[i * keep + k];
    if (!w) continue;
    const m = M[J[i * keep + k]];
    for (let q = 0; q < 12; q++) out[q] += w * m[q];
  }
  return out;
};
export function bend(P, weights, M) {
  if (!weights.keep)
    throw new Error(
      'bend: weights need `keep`, how many joints a point has; without it every point would come out at 0, 0, 0',
    );
  const o = new Float64Array(P.length),
    m = new Float64Array(12);
  for (let i = 0; i < P.length; i += 3) {
    blended(weights, M, i / 3, m);
    for (let r = 0; r < 3; r++)
      o[i + r] = m[r * 3] * P[i] + m[r * 3 + 1] * P[i + 1] + m[r * 3 + 2] * P[i + 2] + m[9 + r];
  }
  return o;
}
/** A change in the pose, as the change at rest that gives it. */
export function back(D, weights, M) {
  const o = new Float64Array(D.length),
    m = new Float64Array(12);
  for (let i = 0; i < D.length; i += 3) {
    blended(weights, M, i / 3, m);
    const [a, b, c, d, e, f, g, h, k] = m,
      det = a * (e * k - f * h) - b * (d * k - f * g) + c * (d * h - e * g),
      s = 1 / (Math.abs(det) < 0.02 ? 0.02 * Math.sign(det || 1) : det),
      [x, y, z] = [D[i], D[i + 1], D[i + 2]];
    o[i] = s * ((e * k - f * h) * x + (c * h - b * k) * y + (b * f - c * e) * z);
    o[i + 1] = s * ((f * g - d * k) * x + (a * k - c * g) * y + (c * d - a * f) * z);
    o[i + 2] = s * ((d * h - e * g) * x + (b * g - a * h) * y + (a * e - b * d) * z);
  }
  return o;
}

export function rings(I, n) {
  const near = Array.from({ length: n }, () => new Set());
  for (let t = 0; t < I.length; t += 3)
    for (let k = 0; k < 3; k++) {
      near[I[t + k]].add(I[t + ((k + 1) % 3)]);
      near[I[t + k]].add(I[t + ((k + 2) % 3)]);
    }
  return near.map((s) => Int32Array.from(s));
}
export function normals(P, I) {
  const N = new Float64Array(P.length);
  for (let t = 0; t < I.length; t += 3) {
    const [a, b, c] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3],
      ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2],
      x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx;
    for (const v of [a, b, c]) {
      N[v] += x;
      N[v + 1] += y;
      N[v + 2] += z;
    }
  }
  for (let i = 0; i < N.length; i += 3) {
    const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1;
    N[i] /= l;
    N[i + 1] /= l;
    N[i + 2] /= l;
  }
  return N;
}
const step = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * What a bent joint should look like: the same form with its bones moved. The points that the weights moved are put on that form,
 * evened out along it, and the change is taken back to rest, where the file can store it as a shape target.
 * `apart` gives two forms that press against each other, such as the upper arm and the forearm: skin of one stops where the other begins.
 * `forms` gives a point its own form: a finger is put on the palm with that finger only, so that fingers that touch do not melt together.
 */
export function shape(
  P,
  I,
  weights,
  M,
  whole,
  { most = 0.03, rounds = 24, near, apart, forms, fold } = {},
) {
  const n = P.length / 3,
    S = bend(P, weights, M),
    X = S.slice(),
    R = near ?? rings(I, n),
    base = normals(S, I);
  // there is only something to put right where the joints of a point would take it to different places
  let mask = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let most = 0;
    const p = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
    for (let k = 0; k < weights.keep; k++)
      if (weights.V[i * weights.keep + k] > 0.01) {
        const q = apply(M[weights.J[i * weights.keep + k]], p);
        most = Math.max(
          most,
          weights.V[i * weights.keep + k] *
            Math.hypot(q[0] - S[i * 3], q[1] - S[i * 3 + 1], q[2] - S[i * 3 + 2]),
        );
      }
    mask[i] = step(0.0002, 0.003, most);
  }
  for (let k = 0; k < 6; k++) {
    const m = mask.slice();
    for (let i = 0; i < n; i++) {
      let s = mask[i];
      for (const j of R[i]) s = Math.max(s, 0.8 * mask[j]);
      m[i] = s;
    }
    mask = m;
  }
  const box = [];
  for (let i = 0; i < n; i++) if (mask[i] > 0.02) box.push(i);
  const side = new Int8Array(n); // which of the two that press together a point belongs to
  if (apart)
    for (const i of box) {
      let s = 0;
      for (let k = 0; k < weights.keep; k++)
        s += weights.V[i * weights.keep + k] * apart.of(weights.J[i * weights.keep + k]);
      side[i] = s > 0 ? 1 : -1;
    }
  const ease = fold?.ease ?? 0.5,
    wall = fold?.wall ?? 0.6,
    soft = fold?.soft ?? 0.004;
  for (let round = 0; round < rounds; round++) {
    const N = normals(X, I),
      last = round >= rounds - 3;
    for (const i of box) {
      const o = i * 3,
        x = X[o],
        y = X[o + 1],
        z = X[o + 2],
        form = forms ? forms(i) : whole,
        v = form(x, y, z),
        bx = base[o],
        by = base[o + 1],
        bz = base[o + 2],
        m = mask[i];
      let sx = 0,
        sy = 0,
        sz = 0;
      for (const j of R[i]) {
        sx += X[j * 3];
        sy += X[j * 3 + 1];
        sz += X[j * 3 + 2];
      }
      const c = R[i].length,
        nx = N[o],
        ny = N[o + 1],
        nz = N[o + 2];
      sx = sx / c - x;
      sy = sy / c - y;
      sz = sz / c - z;
      const k = sx * nx + sy * ny + sz * nz;
      // out in the open: slide along the surface to the middle of the neighbours, and go to the form
      const g = slope3(form, x, y, z, v),
        face = step(0.05, 0.5, g[0] * bx + g[1] * by + g[2] * bz),
        open = face * m,
        slide = (last ? 0.15 : 0.4) * open,
        pull = (v / Math.max(0.5, g[3])) * open * 0.8;
      let px = (sx - k * nx) * slide - g[0] * pull,
        py = (sy - k * ny) * slide - g[1] * pull,
        pz = (sz - k * nz) * slide - g[2] * pull;
      // in a fold: lie as smooth as the neighbours allow, on the own side of the place where the two press together
      const shut = (1 - face) * m;
      if (shut > 0) {
        px += sx * ease * shut;
        py += sy * ease * shut;
        pz += sz * ease * shut;
        if (apart) {
          const own = side[i] > 0 ? apart.b : apart.a,
            other = side[i] > 0 ? apart.a : apart.b,
            w = (a, b, c) => own(a, b, c) - other(a, b, c),
            d = w(x, y, z) + 0.0006;
          if (d > 0 || d > -soft) {
            const q = slope3(w, x, y, z, d - 0.0006),
              on = step(0.1, 0.5, q[0] * bx + q[1] * by + q[2] * bz) * shut,
              s = (d / Math.max(0.5, q[3])) * on * (d > 0 ? wall : wall * 0.3);
            px -= q[0] * s;
            py -= q[1] * s;
            pz -= q[2] * s;
          }
        }
      }
      const dx = x + px - S[o],
        dy = y + py - S[o + 1],
        dz = z + pz - S[o + 2],
        l = Math.hypot(dx, dy, dz),
        f = l > most ? most / l : 1;
      X[o] = S[o] + dx * f;
      X[o + 1] = S[o + 1] + dy * f;
      X[o + 2] = S[o + 2] + dz * f;
    }
  }
  const D = new Float64Array(P.length);
  for (let i = 0; i < D.length; i++) D[i] = X[i] - S[i];
  return { skinned: S, posed: X, delta: back(D, weights, M), moved: box.length };
}
/** The turn of a normal that goes with a shape target. */
export function turnNormals(P, I, N, weights, M, delta, weld) {
  const Q = new Float64Array(P.length);
  for (let i = 0; i < P.length; i++) Q[i] = P[i] + delta[i];
  const X = bend(Q, weights, M),
    T = weld ? welded(X, I, P) : normals(X, I),
    B = back(T, weights, M),
    o = new Float64Array(P.length),
    m = new Float64Array(12);
  for (let i = 0; i < P.length; i += 3) {
    blended(weights, M, i / 3, m);
    let s = 0;
    for (let r = 0; r < 3; r++)
      s += (m[r * 3] * N[i] + m[r * 3 + 1] * N[i + 1] + m[r * 3 + 2] * N[i + 2]) ** 2;
    s = Math.sqrt(s);
    const moved = Math.hypot(delta[i], delta[i + 1], delta[i + 2]) > 1e-6;
    for (let k = 0; k < 3; k++) o[i + k] = moved ? B[i + k] * s - N[i + k] : 0;
  }
  return o;
}

/** Normals of a mesh that is cut: points that share a place at rest share their normal. */
export function welded(P, I, rest = P) {
  const key = new Map(),
    id = new Int32Array(P.length / 3);
  for (let i = 0; i < id.length; i++) {
    const k = `${Math.round(rest[i * 3] * 2e5)},${Math.round(rest[i * 3 + 1] * 2e5)},${Math.round(rest[i * 3 + 2] * 2e5)}`;
    if (!key.has(k)) key.set(k, i);
    id[i] = key.get(k);
  }
  const N = normals(
      P,
      I.map((v) => id[v]),
    ),
    o = new Float64Array(P.length);
  for (let i = 0; i < id.length; i++) for (let c = 0; c < 3; c++) o[i * 3 + c] = N[id[i] * 3 + c];
  return o;
}

/** A shape is let go where other skin stands close in front of it: in a tight fold the joints alone give a cleaner crease. */
export function letGo(P, I, W, M, delta, near, { from = 0.004, to = 0.015, rounds = 6 } = {}) {
  const B = bend(P, W, M),
    g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(B), 3));
  g.setIndex(Array.from(I));
  const tree = new MeshBVH(g),
    N = new Float64Array(B.length);
  for (let t = 0; t < I.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => I[t + k] * 3),
      u = [0, 1, 2].map((k) => B[b + k] - B[a + k]),
      v = [0, 1, 2].map((k) => B[c + k] - B[a + k]),
      n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    for (const q of [a, b, c]) for (let k = 0; k < 3; k++) N[q + k] += n[k];
  }
  const o = new THREE.Vector3(),
    d = new THREE.Vector3(),
    ray = new THREE.Ray(o, d);
  let m = Float64Array.from({ length: P.length / 3 }, (_, i) => {
    o.set(B[i * 3], B[i * 3 + 1], B[i * 3 + 2]);
    d.set(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]).normalize();
    o.addScaledVector(d, 1e-4);
    ray.set(o, d);
    const gap = tree.raycastFirst(ray, THREE.DoubleSide, 0, to)?.distance ?? to,
      t = Math.min(1, Math.max(0, (gap - from) / (to - from)));
    return t * t * (3 - 2 * t);
  });
  for (let r = 0; r < rounds; r++)
    m = m.map((v, i) => {
      let s = v;
      for (const j of near[i]) s += m[j];
      return s / (near[i].length + 1);
    });
  return delta.map((v, i) => v * m[(i / 3) | 0]);
}
