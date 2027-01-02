// Steel over cloth: where every piece of steel is at a moment, and cloth that is pressed below it.
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { keep, kept, man, note, program, rigged, shaped, skin, WS } from './dress.mjs';
import { ringsOf, smooth } from './layer.mjs';
import { back, bend, blended, stand } from './rig.mjs';
import { settle } from './settle.mjs';

/** `free: 'shoulder'` or `free: ['shoulder', metres, degrees]`. */
const together = (t) => {
  const f = t?.o?.free;
  return f && f !== true
    ? { with: [f].flat()[0], give: Array.isArray(f) && f.length > 1 ? f.slice(1) : undefined }
    : {};
};
const unbend = (P, W, M) => {
  const D = new Float64Array(P.length),
    m = new Float64Array(12);
  for (let i = 0; i < P.length; i += 3) {
    blended(W, M, i / 3, m);
    for (let c = 0; c < 3; c++) D[i + c] = P[i + c] - m[9 + c];
  }
  return back(D, W, M);
};
/** Plates that give way: where each of them is at every one of these moments, and what still presses. `frames`: [{ t, v, M }]; the movements of free joints are put into M. */
export function settled(all, frames) {
  const free = new Set(rigged.joints.flatMap((j, i) => (j.free ? [i] : []))),
    sideOf = (m) => {
      const b = rigged.joints[m.joint].bone;
      return b.twin ? (b.called?.startsWith('right ') ? -1 : 1) : 0;
    },
    bare = new Set(),
    down = (b) => {
      bare.add(b);
      b.children.forEach(down);
    };
  for (const b of [man.left.hand.palm, man.right.hand.palm, man.neck, man.leg.shin, man.other.shin])
    down(b);
  const pad = Float64Array.from({ length: skin.P.length / 3 }, (_, i) => {
    let best = 0,
      w = -1;
    for (let k = 0; k < 4; k++)
      if (WS.V[i * 4 + k] > w) {
        w = WS.V[i * 4 + k];
        best = WS.J[i * 4 + k];
      }
    return bare.has(rigged.joints[best].bone) ? 0 : (program.pad ?? 0);
  });
  const plates = [...all.filter((m) => m.panel), ...all.filter((m) => m.name === 'scabbard')].map(
      (m) => ({
        name: m.name,
        P: m.P,
        I: m.I,
        outside: m.I.filter((_, i) => {
          const t = i - (i % 3);
          return Math.max(m.I[t], m.I[t + 1], m.I[t + 2]) < (m.outside ?? 1e9);
        }),
        joint: m.joint,
        free: free.has(m.joint),
        ...together(rigged.joints[m.joint].free),
        side: sideOf(m),
      }),
    ),
    count = {};
  for (const q of plates) {
    const k = `${q.name}${q.side}`;
    count[k] = (count[k] ?? 0) + 1;
    q.name = `${q.name} ${count[k]}`;
  }
  return settle({
    plates,
    frames,
    body: {
      I: skin.I,
      W: WS,
      pad,
      names: rigged.joints.map((j) => j.bone.called ?? j.name),
      shaped: (f) => shaped(skin.P, f.v),
    },
  });
}
/** Every piece of steel and leather in the poses that cloth is settled for. */
let known;
export function steelAt(poses) {
  if (known) return known;
  const { all } = kept(`${process.env.SHOW ?? 'knight'}-worn`),
    worn = all.filter((m) => m.held === undefined),
    frames = poses.map((p) => ({ t: p.t, v: p.v, M: stand(rigged, p.v) })),
    plain = poses.map((p) => stand(rigged, p.v)),
    s = settled(all, frames);
  note('steel in the poses', {
    'still pressing': s.worst.slice(0, 6).map((w) => `${w.mm} mm ${w.what} into ${w.into} at ${w.t}`),
  });
  known = {
    worn,
    plain,
    M: frames.map((f) => f.M),
    P: frames.map((f) => worn.map((m) => bend(m.P, m.W, f.M))),
  };
  return known;
}
const outer = (m) => {
  const end = m.outside ?? 1e9,
    I = [];
  for (let t = 0; t < m.I.length; t += 3)
    if (m.I[t] < end && m.I[t + 1] < end && m.I[t + 2] < end) I.push(m.I[t], m.I[t + 1], m.I[t + 2]);
  return I;
};
/** What a cloak lies on: the outside of the larger pieces, and both hands. */
export function steelIn(poses) {
  const s = steelAt(poses),
    list = [0];
  const parts = s.worn
    .map((m, k) => ({ m, k }))
    .filter(({ m }) => /mail|breast|back|lame|forearm|strap|scabbard$/.test(m.name))
    .map(({ m, k }) => ({
      k: m.name,
      I: outer(m),
      W: m.W,
      more: m.name === 'scabbard' ? 0.018 : 0.0012,
      /* thin things slip through a cloth between two steps: it lies on a thicker one */ rest: s.P.map(
        (P, p) => unbend(P[k], m.W, s.plain[p]),
      ),
    }));
  const hand = new Set();
  {
    const down = (b) => {
      hand.add(b);
      b.children.forEach(down);
    };
    down(man.left.hand.palm);
    down(man.right.hand.palm);
  }
  const on = (i) => {
      let w = 0;
      for (let k = 0; k < 4; k++)
        if (hand.has(rigged.joints[WS.J[i * 4 + k]].bone)) w += WS.V[i * 4 + k];
      return w > 0.5;
    },
    I = [];
  for (let t = 0; t < skin.I.length; t += 3)
    if (on(skin.I[t]) && on(skin.I[t + 1]) && on(skin.I[t + 2]))
      I.push(skin.I[t], skin.I[t + 1], skin.I[t + 2]);
  parts.push({ k: 'hands', I, W: WS, more: 0, rest: poses.map((p) => shaped(skin.P, p.v)) });
  return list.length ? parts : [];
}
/** Which piece lies over each point of a cloth. */
function overIt(X, N, reach) {
  const s = known,
    n = X.length / 3,
    tied = new Int16Array(n).fill(-1),
    P = [],
    I = [],
    of = [];
  s.worn.forEach((m, q) => {
    if (!/mail|breast|back|lame|forearm/.test(m.name)) return;
    const o = P.length / 3;
    for (const v of s.P[0][q]) P.push(v);
    const J = outer(m);
    for (const v of J) I.push(v + o);
    for (let t = 0; t < s.P[0][q].length / 3; t++) of.push(q);
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(P), 3));
  geo.setIndex(I);
  const tree = new MeshBVH(geo),
    ray = new THREE.Ray(),
    J = geo.index.array;
  for (let i = 0; i < n; i++) {
    ray.origin.set(X[i * 3], X[i * 3 + 1], X[i * 3 + 2]);
    ray.direction.set(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]);
    const h = tree.raycastFirst(ray, THREE.DoubleSide, 0, reach);
    if (h) tied[i] = of[J[h.faceIndex * 3]];
  }
  return tied;
}
/** How firmly each point of a cloth is held by the steel that lies on it as he stands: 0.5 under plates that are buckled tight round a limb, 0.06 under all others, 0 where nothing lies on it. Cloth between steel and a body does not slide, and a sleeve under buckled plates does not come off. */
export function heldBy(X, g, poses) {
  const s = steelAt(poses),
    firm = s.worn.map((m) => {
      const give = together(rigged.joints[m.joint]?.free).give;
      return give && give[0] <= 0.01 ? 0.5 : 0.06;
    }),
    tied = overIt(X, smooth(X, g.I), 0.03),
    near = ringsOf(g.I, X.length / 3);
  const H = Float64Array.from(tied, (q) => (q < 0 ? 0 : firm[q]));
  for (let r = 0; r < 2; r++) {
    const E = H.slice();
    H.forEach((h, i) => {
      let t = h;
      for (const j of near[i]) t += E[j];
      H[i] = t / (near[i].length + 1);
    });
  }
  return H;
}
/** The middle of a cloth, pushed below every plate, strap and ring that lies on it in pose k. The push runs out softly over `soft` metres beyond an edge. */
export function pressed(S, g, near, k, { soft = 0.03, deep = 0.03, far = 0.045, room = 0.0014 } = {}) {
  const s = known,
    n = S.length / 3,
    P = [],
    I = [];
  s.worn.forEach((m, q) => {
    if (/rivet|buckle|mount|sword|hilt/.test(m.name)) return;
    const o = P.length / 3;
    for (const v of s.P[k][q]) P.push(v);
    for (const v of m.I) I.push(v + o);
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(P), 3));
  geo.setIndex(I);
  const tree = new MeshBVH(geo),
    ray = new THREE.Ray(),
    X = S.slice(),
    step = g.detail ?? 0.012,
    most = [];
  let below = 0,
    worst = 0;
  for (let round = 0; round < 7; round++) {
    let N = smooth(X, g.I);
    for (let r = 0; r < 4; r++) {
      const E = N.slice();
      for (let i = 0; i < n; i++) {
        for (const j of near[i]) for (let c = 0; c < 3; c++) E[i * 3 + c] += N[j * 3 + c];
        const l = Math.hypot(E[i * 3], E[i * 3 + 1], E[i * 3 + 2]) || 1;
        for (let c = 0; c < 3; c++) E[i * 3 + c] /= l;
      }
      N = E;
    }
    let D = new Float64Array(n),
      many = 0;
    for (let i = 0; i < n; i++) {
      ray.direction.set(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]);
      ray.origin.set(X[i * 3], X[i * 3 + 1], X[i * 3 + 2]).addScaledVector(ray.direction, -deep);
      const h = tree.raycastFirst(ray, THREE.DoubleSide, 0, deep + far);
      if (!h) continue;
      const d = h.distance - deep - g.thick / 2 - room;
      if (d < 0) {
        D[i] = Math.max(-0.026, d);
        many++;
      }
    }
    if (!round) {
      below = many;
      worst = Math.min(0, ...D);
    }
    if (!many) break;
    const hard = D.slice(),
      fade = Math.exp(-step / (0.5 * soft));
    for (let r = 0; r < Math.ceil((2 * soft) / step); r++) {
      const E = D.slice();
      for (let i = 0; i < n; i++) for (const j of near[i]) E[i] = Math.min(E[i], D[j] * fade);
      D = E;
    }
    for (let r = 0; r < 3; r++) {
      const E = D.slice();
      for (let i = 0; i < n; i++) {
        let t = D[i];
        for (const j of near[i]) t += D[j];
        E[i] = Math.min(hard[i], t / (near[i].length + 1));
      }
      D = E;
    }
    for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) X[i * 3 + c] += N[i * 3 + c] * D[i];
    most.push(many);
  }
  return {
    S: X,
    tied: k ? undefined : overIt(X, smooth(X, g.I), 0.03),
    says: {
      'points pressed': below,
      'deepest mm': +(-1000 * worst).toFixed(1),
      'left after each round': most.slice(1),
    },
  };
}
export const stage = (poses) => {
  const s = steelAt(poses);
  keep('steel-poses', s);
};
