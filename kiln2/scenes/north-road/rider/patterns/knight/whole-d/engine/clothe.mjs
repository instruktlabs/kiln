// node engine/run.mjs cut stand lay | steel move press cloak ...: garments of `layer`, `sole` and `gather` over the bare body that is kept in out/bare-*.bin, and the steel between them.
// cut: each garment is meshed in the pose it is cut for, gets its weights and its flat pattern. stand: it is settled where he stands. Then the steel is laid over it (dress.mjs).
// move: the garments go into every other pose of the clips. press: what lies under steel is pressed below it. cloak: what hangs over all of it comes last.

import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { Bone, cross, dot, Place, pose, spot, sub, way } from './base.mjs';
import { Apart, bary, Curtain, calm, iron, settle, tangles, Under, weave } from './drape.mjs';
import {
  acts,
  keep,
  kept,
  MS,
  man,
  note,
  program,
  rigged,
  shaped,
  skin,
  stance,
  things,
  twinJoint,
  WS,
  when,
} from './dress.mjs';
import { Gather } from './gather.mjs';
import {
  cutOut,
  double,
  edgesOpen,
  facing,
  Layer,
  pattern,
  ringsOf,
  seamed,
  smooth,
  toLines,
} from './layer.mjs';
import { heldBy, pressed, steelAt, steelIn } from './press.mjs';
import { bend, blended, stand } from './rig.mjs';
import { Sole, soleMesh } from './sole.mjs';
import { asStance, blendStance } from './stance.mjs';

export const JN = rigged.joints.length,
  garments = things.filter((t) => t instanceof Layer || t instanceof Sole || t instanceof Gather);
const nameOf = (t) =>
  t.called ?? Object.entries(program.worn ?? {}).find(([, v]) => v === t)?.[0] ?? t.kind;
export const names = new Map(garments.map((t) => [t, nameOf(t)]));
/** Takes points back to rest through their own joints. */
export function unbend(P, W, M) {
  const o = new Float64Array(P.length),
    m = new Float64Array(12);
  for (let i = 0; i < P.length; i += 3) {
    blended(W, M, i / 3, m);
    turnBack(m, P[i] - m[9], P[i + 1] - m[10], P[i + 2] - m[11], o, i);
  }
  return o;
}
export function unturn(N, W, M) {
  const o = new Float64Array(N.length),
    m = new Float64Array(12);
  for (let i = 0; i < N.length; i += 3) {
    blended(W, M, i / 3, m);
    turnBack(m, N[i], N[i + 1], N[i + 2], o, i);
    const l = Math.hypot(o[i], o[i + 1], o[i + 2]) || 1;
    o[i] /= l;
    o[i + 1] /= l;
    o[i + 2] /= l;
  }
  return o;
}
function turnBack([a, b, c, d, e, f, g, h, k], x, y, z, o, i) {
  const det = a * (e * k - f * h) - b * (d * k - f * g) + c * (d * h - e * g),
    s = 1 / (Math.abs(det) < 0.05 ? 0.05 * Math.sign(det || 1) : det);
  o[i] = s * ((e * k - f * h) * x + (c * h - b * k) * y + (b * f - c * e) * z);
  o[i + 1] = s * ((f * g - d * k) * x + (a * k - c * g) * y + (c * d - a * f) * z);
  o[i + 2] = s * ((d * h - e * g) * x + (b * g - a * h) * y + (a * e - b * d) * z);
}
/** The skin in a pose, and how far its bent shapes moved it. */
export function skinIn(given) {
  const value = asStance(given),
    M = stand(rigged, value),
    P = bend(shaped(skin.P, value), WS, M),
    Q = bend(skin.P, WS, M);
  return { M, P, D: P.map((v, i) => v - Q[i]) };
}
/** Each point goes with the skin that is nearest to it, evened out over the cloth. Gives dense weights. */
function borrow(X, I, S, { rounds = 10, only } = {}) {
  const g = new THREE.BufferGeometry(),
    F = [];
  for (let t = 0; t < skin.I.length; t += 3)
    if (!only || only(t)) F.push(skin.I[t], skin.I[t + 1], skin.I[t + 2]);
  g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(S), 3));
  g.setIndex(F);
  const tree = new MeshBVH(g),
    v = new THREE.Vector3(),
    h = {},
    n = X.length / 3,
    f = tree.geometry.index.array;
  let D = new Float32Array(n * JN);
  const on = { v: new Int32Array(n * 3), k: new Float32Array(n * 3) };
  for (let i = 0; i < n; i++) {
    v.set(X[i * 3], X[i * 3 + 1], X[i * 3 + 2]);
    tree.closestPointToPoint(v, h);
    const t = h.faceIndex * 3,
      p = [f[t], f[t + 1], f[t + 2]],
      k = bary(S, p[0] * 3, p[1] * 3, p[2] * 3, h.point);
    p.forEach((q, c) => {
      const w = Math.min(1, Math.max(0, k[c]));
      on.v[i * 3 + c] = q;
      on.k[i * 3 + c] = w;
      for (let e = 0; e < 4; e++) D[i * JN + WS.J[q * 4 + e]] += w * WS.V[q * 4 + e];
    });
  }
  const near = ringsOf(I, n);
  for (let r = 0; r < rounds; r++) {
    const E = D.slice();
    for (let i = 0; i < n; i++) {
      const R = near[i];
      for (let j = 0; j < JN; j++) {
        let s = D[i * JN + j] * 2;
        for (const o of R) s += D[o * JN + j];
        E[i * JN + j] = s / (R.length + 2);
      }
    }
    D = E;
  }
  return { D, on };
}
function four(D, n) {
  const J = new Uint16Array(n * 4),
    V = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const a = [];
    for (let j = 0; j < JN; j++) if (D[i * JN + j] > 1e-3) a.push([D[i * JN + j], j]);
    a.sort((p, q) => q[0] - p[0]);
    const s = a.slice(0, 4).reduce((t, [w]) => t + w, 0) || 1;
    a.slice(0, 4).forEach(([w, j], k) => {
      J[i * 4 + k] = j;
      V[i * 4 + k] = w / s;
    });
    if (!a.length) V[i * 4] = 1;
  }
  return { J, V, keep: 4 };
}
/** Left weights seen in the mirror. */
const mirrored = (D, i) => {
  const o = new Float32Array(JN);
  for (let j = 0; j < JN; j++) o[twinJoint[j]] += D[i * JN + j];
  return o;
};

export const stages = {
  cut() {
    const out = {};
    for (const t of garments) {
      const name = names.get(t);
      if (t instanceof Layer) {
        const facts = [],
          c = cutOut(t, (f) => facts.push(f)),
          F = Object.assign(c, t.o.on ? {} : seamed(c, facing(c, t.o.seen))).F;
        if (t.o.gape) {
          const top = spot(t.o.slit)[1];
          let hem = 9;
          for (let i = 1; i < c.P.length; i += 3) hem = Math.min(hem, c.P[i]);
          for (let i = 0; i < c.P.length; i += 3)
            if (c.P[i + 2] > 0 && c.P[i + 1] < top - 1e-6) {
              const k = (top - c.P[i + 1]) / (top - hem);
              c.P[i] += (0.002 + (t.o.gape - 0.002) * k) * ease(0.12, 0, c.P[i]) * ease(0, 0.06, k);
            }
        }
        const { M: Mc, P: S } = skinIn(c.q.value),
          n = c.P.length / 3,
          { D, on } = borrow(c.P, c.I, S);
        for (let i = 0; i < n; i++)
          if (c.P[i * 3] === 0) {
            const m = mirrored(D, i);
            for (let j = 0; j < JN; j++) D[i * JN + j] = (D[i * JN + j] + m[j]) / 2;
          }
        if (t.o.belt) {
          const low = spot(t.o.belt[0])[1],
            hip = rigged.main.get(man.hips);
          for (let i = 0; i < n; i++) {
            const k = 0.75 * ease(low - 0.005, low - 0.12, c.P[i * 3 + 1]);
            let off = 0;
            for (let j = 0; j < JN; j++)
              if (limbOf[j] % 2 === 1) {
                const w = D[i * JN + j];
                D[i * JN + j] = w * k;
                off += w * (1 - k);
              }
            D[i * JN + hip] += off;
          }
        } // a belt does not follow a raised thigh, and a skirt only in part
        const W = four(D, n),
          rest = unbend(c.P, W, Mc),
          hole = t.o.armhole,
          arm = hole && ((p) => dot(sub(p, spot(hole)), hole.of.way)),
          f = pattern({ P: c.P, I: c.I }, rest, t.o.seen, arm, F),
          slit = t.o.slit && spot(t.o.slit)[1];
        const two = double(c, slit),
          N = two.from.length;
        if (t.o.gape < 0)
          for (let i = 0; i < N; i++) {
            const x = two.P[i * 3] * (two.right[i] ? -1 : 1),
              top = spot(t.o.slit)[1],
              y = two.P[i * 3 + 1];
            if (two.P[i * 3 + 2] > 0 && y < top - 1e-6)
              two.P[i * 3 + 2] +=
                (two.right[i] ? -0.5 : 0.5) *
                (t.o.thick + 0.004) *
                ease(0.05, 0.01, x) *
                ease(top, top - 0.03, y);
          } /* the left side lies over the right one */
        const full = { J: new Uint16Array(N * 4), V: new Float32Array(N * 4), keep: 4 };
        for (let i = 0; i < N; i++)
          for (let k = 0; k < 4; k++) {
            const j = W.J[two.from[i] * 4 + k];
            full.J[i * 4 + k] = two.right[i] ? twinJoint[j] : j;
            full.V[i * 4 + k] = W.V[two.from[i] * 4 + k];
          }
        const pick = (A) => Float64Array.from(two.from, (i) => A[i]),
          open = edgesOpen(two.I, N),
          rim = toLines(two.P, open),
          mid = Float64Array.from({ length: n }, (_, i) =>
            slit !== undefined && c.P[i * 3 + 2] > 0 ? c.P[i * 3] : 0.08,
          );
        const skinOn = { v: new Int32Array(N * 3), k: new Float32Array(N * 3) };
        for (let i = 0; i < N; i++)
          for (let k = 0; k < 3; k++) {
            const v = on.v[two.from[i] * 3 + k];
            skinOn.v[i * 3 + k] = two.right[i] ? skin.twin[v] : v;
            skinOn.k[i * 3 + k] = on.k[two.from[i] * 3 + k];
          }
        out[name] = {
          kind: 'layer',
          cut: two.P,
          I: two.I,
          half: two.half,
          from: two.from,
          right: two.right,
          twin: two.twin,
          W: full,
          skinOn,
          rest: unbend(two.P, full, Mc),
          u: pick(f.u),
          v: pick(f.v),
          rim,
          seam: [pick(f.turn), pick(f.sleeve), pick(mid)],
          chart: Uint8Array.from({ length: two.I.length / 3 }, (_, k) => f.chart[k % (two.half / 3)]),
          thick: t.o.thick,
          hem: t.o.hem,
          detail: t.o.detail,
        };
        note(name, {
          ...Object.assign({}, ...facts),
          ...f.facts,
          'whole points': N,
          triangles: two.I.length / 3,
        });
      } else if (t instanceof Sole) {
        const s = soleMesh(t),
          { D } = borrow(s.P, s.I, skin.P, { rounds: 4 }),
          one = four(D, s.P.length / 3),
          m = s.P.length / 3,
          both = { J: new Uint16Array(m * 8), V: new Float32Array(m * 8), keep: 4 };
        both.J.set(one.J);
        both.V.set(one.V);
        both.V.set(one.V, m * 4);
        for (let i = 0; i < m * 4; i++) both.J[m * 4 + i] = twinJoint[one.J[i]];
        const P2 = Float64Array.from([...s.P, ...s.P.map((v, i) => (i % 3 ? v : -v))]),
          I2 = Int32Array.from([
            ...s.I,
            ...Array.from({ length: s.I.length }, (_, k) => s.I[k - (k % 3) + [0, 2, 1][k % 3]] + m),
          ]);
        out[name] = {
          kind: 'sole',
          ...s,
          half: s.I.length,
          P: P2,
          I: I2,
          along: [...s.along, ...s.along],
          across: [...s.across, ...s.across],
          W: both,
        };
        note(name, { triangles: s.I.length / 3 });
      }
    }
    keep('clothes-cut', out);
  },
  /** As he stands while he is dressed. */
  stand() {
    const cut = kept('clothes-cut'),
      only = process.env.ONLY?.split(','),
      done = only ? kept('clothes-hung') : {},
      at0 = skinIn(poses[0].v);
    for (const t of garments) {
      const name = names.get(t),
        g = cut[name];
      if (t instanceof Gather || (only && !only.includes(name))) continue;
      done[name] =
        t instanceof Sole || name === 'boots'
          ? { S: [bend(g.rest ?? g.P, g.W, at0.M)] }
          : t.o.close
            ? cling(t, name, g, poses.slice(0, 1))
            : lay(t, name, g, at0, undefined, poses.slice(0, 1));
    }
    keep('clothes-hung', done);
  },
  /** Into every other pose. Cloth that lies under a stiff plate has been handed over to the plate by now. */
  move() {
    const cut = kept('clothes-cut'),
      only = process.env.ONLY?.split(','),
      done = kept('clothes-hung'),
      at0 = skinIn(poses[0].v);
    for (const t of garments) {
      const name = names.get(t),
        g = cut[name];
      if (t instanceof Gather || (only && !only.includes(name))) continue;
      if (g.held) {
        g.W = g.held;
      }
      if (t instanceof Sole || name === 'boots')
        done[name] = { S: poses.map((p) => bend(g.rest ?? g.P, g.W, skinIn(p.v).M)) };
      else if (t.o.close) done[name] = cling(t, name, g, poses);
      else done[name] = lay(t, name, g, at0, done[name], poses);
      if (t.o?.over && done[names.get(t.o.over)])
        done[name].S = done[name].S.map((S, k) =>
          lifted(S, g, done[names.get(t.o.over)].S[k], cut[names.get(t.o.over)]),
        );
      done[name].free = done[name].S.map((S) => S.slice());
    }
    keep('clothes-cut', cut);
    keep('clothes-hung', done);
  },
  press() {
    const cut = kept('clothes-cut'),
      done = kept('clothes-hung');
    steelAt(poses);
    for (const t of garments) {
      const name = names.get(t),
        g = cut[name];
      if (!(t instanceof Layer) || name === 'boots') continue;
      const near = ringsOf(g.I, g.cut.length / 3);
      let close;
      done[name].S = done[name].free.map((S, k) => {
        const q = pressed(k && close ? close(S, k) : S, g, near, k, { soft: t.o.close ? 0.02 : 0.03 });
        if (!k && !t.o.close) close = nearHim(t, g, near, S, q.S, q.tied);
        note(`${name} pressed`, { pose: poses[k].t, ...q.says });
        return q.S;
      });
    }
    keep('clothes-hung', done);
  },
  cloak() {
    const cut = kept('clothes-cut'),
      done = kept('clothes-hung'),
      at0 = skinIn(poses[0].v);
    delete done.clasps;
    delete done.cord;
    for (const t of garments)
      if (t instanceof Gather) done[names.get(t)] = fasten(t, names.get(t), done, cut, at0);
    keep('clothes-hung', done);
  },
  /** Once more off the steel, without settling anew. */
  lift() {
    const cut = kept('clothes-cut'),
      done = kept('clothes-hung'),
      at0 = skinIn(poses[0].v);
    for (const t of garments)
      if (t instanceof Gather)
        done[names.get(t)] = fasten(t, names.get(t), done, cut, at0, done[names.get(t)].S);
    keep('clothes-hung', done);
  },
  async bake() {
    await (await import('./clothe-file.mjs')).pictures();
  },
  async file() {
    await (await import('./native-file.mjs')).file();
  },
};
// ------------------------------------------------ the poses that cloth is settled for: every row of the clip that differs
export const poses = [0, ...acts.flatMap((a) => a.settle)].map((t) => ({ t, rows: [t], v: when(t) })),
  between = (a, b, k) => blendStance(asStance(a), asStance(b), k);
const ease = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
// ------------------------------------------------ which limb skin and cloth belong to
const limbs = ['left', 'right'].flatMap((s) => [
    man[s].upper,
    s === 'left' ? man.leg.thigh : man.other.thigh,
  ]),
  limbOf = rigged.joints.map((j) => {
    let b = j.bone;
    while (b && !limbs.includes(b)) b = b.parent;
    return b ? limbs.indexOf(b) : -1;
  }); // 0 left arm, 1 left leg, 2 right arm, 3 right leg
const partOf = ({ J, V }, i, limb) => {
  let s = 0;
  for (let k = 0; k < 4; k++) if (limbOf[J[i * 4 + k]] === limb) s += V[i * 4 + k];
  return s;
};
const sets = new Map(),
  skinOf = (name) => {
    if (sets.has(name)) return sets.get(name);
    const share = (t, l) => [0, 1, 2].reduce((s, k) => s + partOf(WS, skin.I[t + k], l), 0) / 3,
      o = [];
    for (let t = 0; t < skin.I.length; t += 3) {
      const a = [0, 1, 2, 3].map((l) => share(t, l)),
        ok =
          name === 'left arm'
            ? a[0] > 0.05
            : name === 'right arm'
              ? a[2] > 0.05
              : a[0] < 0.9 &&
                a[2] < 0.9 &&
                (name === 'left leg' ? a[3] < 0.5 : name === 'right leg' ? a[1] < 0.5 : true);
      if (ok) o.push(skin.I[t], skin.I[t + 1], skin.I[t + 2]);
    }
    sets.set(name, Int32Array.from(o));
    return sets.get(name);
  };
/** The skin that each point of a garment lies on: sleeves ask the arm, each leg of the hose its own leg, a skirt everything but the arms. */
function below(W, n, P, legs) {
  const list = ['all', 'left arm', 'right arm', ...(legs ? ['left leg', 'right leg'] : [])],
    of = Uint8Array.from({ length: n }, (_, i) => {
      const a = [0, 1, 2, 3].map((l) => partOf(W, i, l));
      return a[0] > 0.6 ? 1 : a[2] > 0.6 ? 2 : legs && a[1] > 0.3 ? 3 : legs && a[3] > 0.3 ? 4 : 0;
    }),
    used = new Set(of);
  return new Apart(
    list.map((name, k) => (used.has(k) ? new Under([{ P, I: skinOf(name) }]) : { move() {} })),
    of,
  );
}
/** How far the bent shapes of the skin moved the skin below each point. */
const carry = (on, D) => {
  const o = new Float64Array(on.v.length);
  for (let i = 0; i < on.v.length; i++) {
    const p = (i / 3) | 0,
      v = on.v[i] * 3,
      k = on.k[i];
    for (let c = 0; c < 3; c++) o[p * 3 + c] += k * D[v + c];
  }
  return o;
};
const bands = (list, P) => {
  const n = P.length / 3,
    o = new Float64Array(n);
  for (const [a, b, k = 1, wide = 1] of list) {
    const [A, B] = [spot(a), spot(b)],
      d = sub(B, A),
      l = Math.hypot(...d),
      u = d.map((v) => v / l);
    for (let i = 0; i < n; i++) {
      const e = [P[i * 3] - A[0], P[i * 3 + 1] - A[1], P[i * 3 + 2] - A[2]],
        s = dot(e, u),
        r = Math.hypot(e[0] - u[0] * s, e[1] - u[1] * s, e[2] - u[2] * s);
      if (r < wide)
        o[i] = Math.max(
          o[i],
          k * ease(-0.006, 0.006, s) * ease(-0.006, 0.006, l - s) * ease(wide, wide * 0.8, r),
        );
    }
  }
  return o;
};
/** A garment on him: first where he stands, then he moves into every other pose and it comes to rest there. */
function lay(t, name, g, at0, old, list) {
  const { o } = t,
    n = g.cut.length / 3,
    near = o.off + o.thick / 2,
    X0 = g.cut,
    D0 = carry(g.skinOn, at0.D),
    loose = o.soft ?? 4e-6,
    slip = o.slip ?? 0.5;
  // wider than the form from a place on: every level side of a triangle wants to be longer there
  const more = new Float64Array(n);
  for (const [a, b, k] of o.full) {
    const [ya, yb] = [spot(a)[1], spot(b)[1]];
    for (let i = 0; i < n; i++)
      more[i] = Math.max(more[i], k * ease(0, 0.55, (ya - X0[i * 3 + 1]) / (ya - yb)));
  }
  const W = weave(X0, g.I, {
    bend: loose,
    strut: 3,
    scale: (i, j) => {
      const k = (more[i] + more[j]) / 2;
      if (!k) return 1;
      const dx = X0[j * 3] - X0[i * 3],
        dy = X0[j * 3 + 1] - X0[i * 3 + 1],
        dz = X0[j * 3 + 2] - X0[i * 3 + 2],
        l2 = dx * dx + dy * dy + dz * dz;
      return 1 + k * (1 - (dy * dy) / l2);
    },
  });
  // it starts in the pose it was cut in, where no part of it goes through another, and the arms go down with it on
  const v0 = pose(o.pose ?? []).value,
    at1 = skinIn(v0),
    Dc = carry(g.skinOn, at1.D),
    X = X0.slice();
  const belt = o.belt ? bands([[...o.belt, 1]], X0) : new Float64Array(n);
  for (let i = 0; i < n; i++) if (belt[i] && Math.abs(X0[i * 3]) > 0.26) belt[i] = 0; // not the sleeves at that height
  const N = smooth(X, g.I);
  for (let i = 0; i < n; i++) {
    const a = Math.atan2(X[i * 3], X[i * 3 + 2]),
      turns = o.folds ?? 7,
      r = Math.hypot(X[i * 3], X[i * 3 + 2]),
      rate = turns * (1 + 0.3 * Math.cos(2 * a + 0.7) + 0.22 * Math.cos(3 * a - 1.1)),
      k = more[i],
      wave = k
        ? (1 +
            Math.sin(turns * (a + 0.15 * Math.sin(2 * a + 0.7) + 0.073 * Math.sin(3 * a - 1.1)) + 0.4)) *
          Math.min(0.03, (1.7 * r * Math.sqrt(k)) / rate) *
          (0.75 + 0.25 * Math.sin(a * 2.3 + 1))
        : 0,
      push = wave - 0.0045 * belt[i];
    for (let c = 0; c < 3; c++) X[i * 3 + c] += N[i * 3 + c] * push;
  } // folds start at the belt, and the belt presses the padding
  const plates = bands(o.pressed ?? [], X0),
    top = ease0(X0, g, o),
    steel = old ? heldBy(old.S[0], g, poses) : new Float64Array(n),
    hold = Float64Array.from({ length: n }, (_, i) =>
      Math.max(0.6 * belt[i], 0.06 * plates[i], top[i], steel[i]),
    ),
    gap = (i) => near - 0.003 * belt[i];
  const first0 = (() => {
    let far = 0;
    for (let i = 0; i < at0.P.length; i += 30)
      far = Math.max(
        far,
        Math.hypot(at0.P[i] - at1.P[i], at0.P[i + 1] - at1.P[i + 1], at0.P[i + 2] - at1.P[i + 2]),
      );
    return Math.min(1.6, Math.max(0.4, far / 0.55));
  })();
  const under = below(g.W, n, at0.P, name === 'hose'),
    rest0 = unbend(X, g.W, at1.M),
    target = X.slice(),
    near2 = ringsOf(g.I, n),
    edge = rimOf(g.I, n),
    quiet = { gap, edge, rounds: o.calm ?? 5 };
  let was0 = X.slice();
  if (old) {
    X.set(old.S[0]);
    target.set(old.target);
  } else {
    const laid = tangles(X, g.I)[0];
    under.move([at1.P]);
    const first = settle(X, W, {
      under,
      gap,
      hold,
      target,
      rest: X0,
      slip,
      least: 0.94,
      apart: Math.max(o.thick, g.detail * 0.75),
      seconds: 0.5 + first0,
      walk: first0,
      step: (k, Z, was) => {
        const q = skinIn(between(v0, poses[0].v, k * k * (3 - 2 * k))),
          d = carry(g.skinOn, q.D),
          to = bend(rest0, g.W, q.M);
        for (let i = 0; i < to.length; i++) {
          to[i] += d[i] - Dc[i];
          const m = to[i] - was0[i];
          Z[i] += m;
          was[i] += m;
          target[i] = to[i];
        }
        was0 = to;
        under.move([q.P]);
      },
    });
    calm(X, near2, { under, ...quiet });
    note(`${name} stands`, {
      'tangled as laid': laid,
      tangled: iron(X, g.I, near2, { under, gap, keep: hold }),
      ...first,
    });
  }
  const S = [X.slice()],
    T = [target.slice()];
  for (const [k0, p] of list.slice(1).entries()) {
    const way = wayTo(list, k0),
      a0 = skinIn(list[k0].v),
      Dq = carry(g.skinOn, a0.D),
      Y = S[k0].slice(),
      tg = T[k0].slice(),
      rest = unbend(Y, g.W, a0.M),
      restT = unbend(tg, g.W, a0.M);
    let last = Y.slice(),
      lastT = tg.slice();
    under.move([a0.P]);
    const f = settle(Y, W, {
      under,
      gap,
      hold,
      target: tg,
      rest: X0,
      slip,
      least: 0.94,
      apart: Math.max(o.thick, g.detail * 0.75),
      seconds: 0.25 + way.long,
      walk: way.long,
      step: (k, Z, was) => {
        const q = skinIn(way.at(k * k * (3 - 2 * k))),
          d = carry(g.skinOn, q.D),
          to = bend(rest, g.W, q.M),
          toT = bend(restT, g.W, q.M);
        for (let i = 0; i < to.length; i++) {
          to[i] += d[i] - Dq[i];
          toT[i] += d[i] - Dq[i];
          const m = to[i] - last[i];
          Z[i] += m;
          was[i] += m;
          tg[i] = toT[i];
        }
        last = to;
        lastT = toT;
        under.move([q.P]);
      },
    });
    calm(Y, near2, { under, ...quiet });
    note(`${name} ${p.rows[0]}`, { tangled: iron(Y, g.I, near2, { under, gap, keep: hold }), ...f });
    S.push(Y);
    T.push(tg);
  }
  return { S, target, pressed: belt, plates };
}
/** From pose k to the next one along the clip's own way, as slowly as its fastest hand or foot asks for: a straight blend between two far poses takes an arm where it never goes, and it comes out of its sleeve. */
function wayTo(list, k) {
  const a = list[k],
    b = list[k + 1],
    act = acts.find((x) => b.t >= x.from - 1e-6 && b.t <= x.from + x.long + 1e-6),
    t0 = k && a.t >= act.from - 1e-6 ? a.t : act.from,
    at = (e) => (e >= 1 ? b.v : when(t0 + e * (b.t - t0)));
  let far = 0,
    was = skinIn(at(0)).P;
  for (let q = 1; q <= 6; q++) {
    const P = skinIn(at(q / 6)).P;
    let m = 0;
    for (let i = 0; i < P.length; i += 30)
      m = Math.max(m, Math.hypot(P[i] - was[i], P[i + 1] - was[i + 1], P[i + 2] - was[i + 2]));
    far += m;
    was = P;
  }
  return { at, far, long: Math.min(1.2, Math.max(0.45, far / 1)) };
}
/** Padding does not stand up in heaps. What lay below a plate when he was dressed stays as close to the skin as the plate pressed it, and all else above the belt stands at most `more` metres farther off than it did then. `S0` is the cloth as he stands, `P0` the same one pressed, `tied` the plate over each point. */
export function nearHim(t, g, near, S0, P0, tied, more = 0.01) {
  const n = g.cut.length / 3,
    low = t.o.belt ? spot(t.o.belt[1])[1] : -9,
    out = new Float64Array(6),
    skinAt = (k) => new Under([{ P: skinIn(poses[k].v).P, I: skin.I }]),
    off = (on, X, i) => {
      on.ask(X[i * 3], X[i * 3 + 1], X[i * 3 + 2], 0.2, out);
      return out[4];
    },
    on0 = skinAt(0),
    far = Float64Array.from({ length: n }, (_, i) =>
      tied[i] < 0 ? Math.max(0.02, off(on0, S0, i) + more) : Math.max(0.006, off(on0, P0, i) + 0.0005),
    );
  return (S, k) => {
    const X = S.slice(),
      on = skinAt(k);
    for (let r = 0; r < 8; r++) {
      let D = new Float64Array(n * 3),
        many = 0;
      for (let i = 0; i < n; i++) {
        const w = ease(low, low + 0.05, g.cut[i * 3 + 1]);
        if (!w) continue;
        const d = off(on, X, i) - far[i];
        if (d <= 0.0005) continue;
        many++;
        for (let c = 0; c < 3; c++) D[i * 3 + c] = -out[c] * d * w * 0.8;
      }
      if (!many) break;
      for (let z = 0; z < 2; z++) {
        const E = D.slice();
        for (let i = 0; i < n; i++)
          for (let c = 0; c < 3; c++) {
            let s = 0;
            for (const j of near[i]) s += E[j * 3 + c];
            D[i * 3 + c] = 0.6 * E[i * 3 + c] + (0.4 * s) / near[i].length;
          }
      }
      for (let q = 0; q < n * 3; q++) X[q] += D[q];
    }
    return X;
  };
}
/** Who is next to whom along the open edges, so that they are evened out along themselves. */
function rimOf(I, n) {
  const e = edgesOpen(I, n),
    m = new Map();
  for (let k = 0; k < e.length; k += 2)
    for (const [a, b] of [
      [e[k], e[k + 1]],
      [e[k + 1], e[k]],
    ])
      m.set(a, [...(m.get(a) ?? []), b]);
  return m;
}
/** Knitted or cut close: it goes where the skin under it goes, at the distance it has there, and is pulled smooth over the hollows. */
function cling(t, name, g, list) {
  const { o } = t,
    n = g.cut.length / 3,
    gap = () => o.off + o.thick / 2,
    S0 = skinIn(new Map()).P,
    B = bind(g.cut, S0, skin.I),
    off = new Float64Array(n * 3),
    frame = (X, N, { p, k }) => {
      const q = [0, 0, 0],
        m = [0, 0, 0],
        e = [0, 1, 2].map((c) => X[p[1] * 3 + c] - X[p[0] * 3 + c]);
      for (let c = 0; c < 3; c++)
        for (let a = 0; a < 3; a++) {
          q[a] += k[c] * X[p[c] * 3 + a];
          m[a] += k[c] * N[p[c] * 3 + a];
        }
      const l = Math.hypot(...m) || 1,
        z = m.map((v) => v / l),
        s = dot(e, z),
        u = e.map((v, c) => v - s * z[c]),
        ul = Math.hypot(...u) || 1,
        x = u.map((v) => v / ul),
        y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
      return { q, x, y, z };
    };
  const N0 = smooth(S0, skin.I);
  B.forEach((b, i) => {
    const f = frame(S0, N0, b),
      d = [0, 1, 2].map((c) => g.cut[i * 3 + c] - f.q[c]);
    off.set([dot(d, f.x), dot(d, f.y), dot(d, f.z)], i * 3);
  });
  const near = ringsOf(g.I, n),
    edge = rimOf(g.I, n),
    under = below(g.W, n, S0, true),
    S = list.map((p) => {
      const P = skinIn(p.v).P,
        N = smooth(P, skin.I),
        X = new Float64Array(n * 3);
      B.forEach((b, i) => {
        const f = frame(P, N, b);
        for (let c = 0; c < 3; c++)
          X[i * 3 + c] =
            f.q[c] + f.x[c] * off[i * 3] + f.y[c] * off[i * 3 + 1] + f.z[c] * off[i * 3 + 2];
      });
      under.move([P]);
      for (let r = 0; r < 6; r++) {
        for (let i = 0, Y = X.slice(); i < n; i++) {
          const R = edge.get(i) ?? near[i];
          for (let c = 0; c < 3; c++) {
            let s = 0;
            for (const j of R) s += Y[j * 3 + c];
            X[i * 3 + c] += 0.5 * (s / R.length - Y[i * 3 + c]);
          }
        }
        calm(X, near, { under, gap, rounds: 0 });
      }
      return X;
    });
  note(`${name} clings`, {});
  return { S };
}
/** A cloth that lies over another one, moved outside of it where it came through. */
function lifted(S, g, B, b) {
  const N = smooth(B, b.I),
    P = B.map((v, i) => v + (N[i] * b.thick) / 2),
    on = new Under([{ P, I: b.I }]),
    n = S.length / 3,
    near = ringsOf(g.I, n),
    X = S.slice(),
    out = new Float64Array(6),
    want = g.thick / 2 + 0.0015;
  let D = new Float64Array(n * 3);
  for (let r = 0; r < 4; r++) {
    D.fill(0);
    let many = 0;
    for (let i = 0; i < n; i++) {
      on.ask(X[i * 3], X[i * 3 + 1], X[i * 3 + 2], 0.03, out);
      if (out[4] >= want || out[4] < -0.03) continue;
      many++;
      for (let c = 0; c < 3; c++) D[i * 3 + c] = out[c] * (want - out[4]);
    }
    if (!many) break;
    for (let z = 0; z < 3; z++) {
      const E = D.slice();
      for (let i = 0; i < n; i++)
        for (let c = 0; c < 3; c++) {
          let s = 0;
          for (const j of near[i]) s += D[j * 3 + c];
          E[i * 3 + c] =
            Math.abs(s / near[i].length) > Math.abs(D[i * 3 + c])
              ? s / near[i].length
              : 0.5 * D[i * 3 + c] + (0.5 * s) / near[i].length;
        }
      D = E;
    }
    for (let i = 0; i < n * 3; i++) X[i] += D[i];
  }
  return X;
}
/** The edge round the neck stays where it is. */
function ease0(X0, g, o) {
  const n = X0.length / 3,
    out = new Float64Array(n);
  let top = -9;
  for (let i = 0; i < n; i++) top = Math.max(top, X0[i * 3 + 1]);
  for (let i = 0; i < n; i++) out[i] = 0.3 * ease(0.03, 0.005, top - X0[i * 3 + 1]);
  return out;
}
/** A cloth is lifted until no point of the steel below it is nearer than `room` metres. Steel farther out than `most`, and steel beyond the edge of the cloth, lies outside of it by right. In a fold, lifting one layer pushes it into the next: as soon as a round does not help any more, the best one counts. */
function overSteel(Y, I, near, X, room, most, edge) {
  const many = [],
    v = new THREE.Vector3(),
    h = {},
    n = Y.length / 3;
  let best = Y.slice(),
    least = Infinity;
  for (let r = 0; r < 8; r++) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(Y), 3));
    g.setIndex(Array.from(I));
    const tree = new MeshBVH(g),
      f = tree.geometry.index.array,
      N = smooth(Y, I),
      D = new Float64Array(n);
    let found = 0;
    for (let i = 0; i < X.length; i += 3) {
      v.set(X[i], X[i + 1], X[i + 2]);
      if (!tree.closestPointToPoint(v, h, 0, 0.02)) continue;
      const t = h.faceIndex * 3,
        p = [f[t], f[t + 1], f[t + 2]],
        k = [...bary(Y, p[0] * 3, p[1] * 3, p[2] * 3, h.point)];
      if (k.every((w, a) => w < 0.001 || edge.has(p[a]))) continue; /* beyond the edge of the cloth */
      const m = [0, 1, 2].map((c) => k.reduce((s, w, q) => s + w * N[p[q] * 3 + c], 0)),
        l = Math.hypot(...m) || 1,
        out =
          [0, 1, 2].reduce((s, c) => s + (X[i + c] - [h.point.x, h.point.y, h.point.z][c]) * m[c], 0) /
          l,
        need = out + room;
      if (need <= 0.0002 || out > most) continue;
      found++;
      const k2 = k.reduce((s, w) => s + w * w, 0);
      p.forEach((q, a) => {
        D[q] = Math.max(D[q], (need * k[a]) / k2);
      });
    }
    many.push(found);
    if (found >= least) break;
    least = found;
    best = Y.slice();
    if (!found) break;
    for (let z = 0; z < 2; z++) {
      const E = D.slice();
      for (let i = 0; i < n; i++) {
        let s = 0;
        for (const j of near[i]) s += E[j];
        D[i] = Math.max(E[i], 0.6 * (s / near[i].length));
      }
    }
    for (let i = 0; i < n; i++) {
      const d = Math.min(0.02, D[i]);
      for (let c = 0; c < 3; c++) Y[i * 3 + c] += N[i * 3 + c] * d;
    }
  }
  Y.set(best);
  return many;
}
/** Ties points to the nearest places of a mesh, and finds them again when the mesh has moved. */
export function bind(P, X, I) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(X), 3));
  g.setIndex(Array.from(I));
  const tree = new MeshBVH(g),
    f = tree.geometry.index.array,
    v = new THREE.Vector3(),
    h = {},
    out = [];
  for (let i = 0; i < P.length; i += 3) {
    v.set(P[i], P[i + 1], P[i + 2]);
    tree.closestPointToPoint(v, h);
    const t = h.faceIndex * 3,
      p = [f[t], f[t + 1], f[t + 2]],
      k = [...bary(X, p[0] * 3, p[1] * 3, p[2] * 3, h.point)];
    out.push({ p, k });
  }
  return out;
}
export function follow(B, X, I, off) {
  const N = smooth(X, I),
    o = new Float64Array(B.length * 3);
  B.forEach(({ p, k }, i) => {
    const q = [0, 0, 0],
      m = [0, 0, 0];
    for (let c = 0; c < 3; c++)
      for (let e = 0; e < 3; e++) {
        q[e] += k[c] * X[p[c] * 3 + e];
        m[e] += k[c] * N[p[c] * 3 + e];
      }
    const l = Math.hypot(...m) || 1;
    for (let e = 0; e < 3; e++) o[i * 3 + e] = q[e] + (m[e] / l) * off;
  });
  return o;
}
/** A cloth that hangs from a line: laid in pleats behind him, let fall, and then he moves with it. */
function fasten(t, name, done, cut, at0, given) {
  const { o, along } = t,
    C = curve(
      along.map((p) => spot(p)),
      240,
    ),
    run = [0];
  for (let i = 1; i < C.length; i++) run.push(run[i - 1] + Math.hypot(...sub(C[i], C[i - 1])));
  const L = run.at(-1);
  const worn = Object.entries(done).filter(([k, g]) => g.S && !g.plain && k !== name && k !== 'belt'),
    parts = [
      ...worn
        .filter(([k]) => k !== 'hose')
        .map(([k, g]) => ({
          k,
          I: cut[k].I,
          W: cut[k].W,
          more: (cut[k].thick ?? 0) / 2 + (k === 'coat' ? (o.over ?? 0.006) : 0),
          rest: g.S.map((S, p) => unbend(S, cut[k].W, skinIn(poses[p].v).M)),
        })),
      ...steelIn(poses),
    ],
    lies = new Under(parts.map((q) => ({ P: bend(q.rest[0], q.W, at0.M), I: q.I, more: q.more }))),
    skirt = parts.findIndex((q) => q.k === 'coat'),
    under = skirt < 0 ? lies : new Curtain(lies, skirt, parts[skirt].more),
    gap = () => 0.002 + o.thick / 2,
    out = new Float64Array(6);
  // on the flat: rows that get longer towards the hem
  const NY = Math.round(o.long / o.cell) + 1,
    NX = 2 * Math.round((o.wide * (1 + o.flare / 2)) / o.cell / 2) + 1,
    n = NX * NY,
    X0 = new Float64Array(n * 3),
    X = new Float64Array(n * 3),
    wideAt = (j) => o.wide * (1 + (o.flare * j) / (NY - 1)),
    many = o.pleats ?? Math.max(4, Math.round(L / 0.06));
  const turn = (o.wide * o.flare) / o.long,
    r0 = o.wide / turn;
  for (let j = 0; j < NY; j++)
    for (let i = 0; i < NX; i++) {
      const a = (i / (NX - 1) - 0.5) * turn,
        r = r0 + j * o.cell;
      X0.set([r * Math.sin(a), r0 - r * Math.cos(a), 0], (j * NX + i) * 3);
    }
  const sewn = (i, j) => {
    const [p, q] = [(i / NX) | 0, (j / NX) | 0],
      t = (p + q) / 2;
    return p === q || (Math.abs(p - q) === 1 && i % NX !== j % NX)
      ? 1 - (1 - L / o.wide) * ease(3, 0, t) * (p === q ? 1 : 0.4)
      : 1;
  }; // the edge at the neck is gathered into a band as long as the line
  const at = (s) => {
      const x = Math.min(L, Math.max(0, s));
      let i = 1;
      while (i < run.length - 1 && run[i] < x) i++;
      const k = (x - run[i - 1]) / (run[i] - run[i - 1] || 1);
      return C[i - 1].map((v, c) => v + k * (C[i][c] - v));
    },
    room = o.thick + 0.003;
  const deepFor = (ratio) => {
    const f = (a) => {
      let s = 0,
        y0 = 0;
      for (let k = 1; k <= 64; k++) {
        const y = a * Math.sin((2 * Math.PI * k) / 64);
        s += Math.hypot(1 / 64, y - y0);
        y0 = y;
      }
      return s;
    };
    let lo = 0,
      hi = 3;
    for (let k = 0; k < 30; k++) {
      const m = (lo + hi) / 2;
      if (f(m) < ratio) lo = m;
      else hi = m;
    }
    return lo;
  }; // depth of a wave of length 1 that is `ratio` times as long as it is wide
  const layOn = (X, T) => {
    const band = T ? 3 : 1,
      paths = [],
      sides = [];
    for (let i = 0; i < NX; i++) {
      const u = i / (NX - 1),
        p0 = at(u * L);
      let p = p0.slice(),
        nn = [0, 0, -1];
      const out1 = Math.sign(p0[0]) * ease(0.02, 0.1, Math.abs(p0[0])) * (p0[2] > 0.02 ? 0.64 : 0.5),
        w = [out1, 0, -Math.sqrt(1 - out1 ** 2)],
        line = [],
        norm = [];
      under.ask(...p, 0.2, out);
      if (out[4] < 0.19) {
        p = p.map((v, c) => v + out[c] * (gap() + room - out[4]));
        nn = [out[0], out[1], out[2]];
      }
      for (let j = 0; j < NY; j++) {
        if (T && j < band) p = [...T.subarray((j * NX + i) * 3, (j * NX + i) * 3 + 3)];
        line.push(p.slice());
        norm.push(nn);
        under.ask(...p, 0.09, out);
        const on = out[4] < 0.045,
          back = p[2] > -0.05,
          go = on ? (back ? w : [w[0] * 0.5, -1, w[2] * 0.5]) : [0, -1, 0];
        if (on) nn = [out[0], out[1], out[2]];
        else {
          const h = Math.hypot(nn[0], nn[2]) || 1;
          nn = [nn[0] / h, 0, nn[2] / h];
        }
        const k = on ? dot(go, nn) : 0;
        const d = go.map((v, c) => v - (k < 0 || back ? k : 0) * nn[c]);
        const l = Math.hypot(...d) || 1;
        p = p.map((v, c) => v + (d[c] / l) * o.cell);
        for (let r = 0; r < 3; r++) {
          under.ask(...p, 0.09, out);
          const need = gap() + room - out[4];
          if (need > 0) p = p.map((v, c) => v + out[c] * need);
        }
      }
      paths.push(line);
      sides.push(norm);
    }
    // paths may run together or cross where he is hollow, and cloth that is laid tangled stays tangled: so each row becomes an even, calm line round him, and the folds stand square to it
    const rows = Array.from({ length: NY }, (_, j) => {
      let B = paths.map((p) => p[j]);
      if (j < band) return B;
      for (let r = 0; r < Math.min(60, 10 * j); r++)
        B = B.map((b, i) =>
          i === 0 || i === NX - 1 ? b : b.map((v, c) => (2 * v + B[i - 1][c] + B[i + 1][c]) / 4),
        );
      const d = [0];
      for (let i = 1; i < NX; i++) d.push(d[i - 1] + Math.hypot(...sub(B[i], B[i - 1])));
      let q = 1;
      B = B.map((_, i) => {
        const x = (d[NX - 1] * i) / (NX - 1);
        while (q < NX - 1 && d[q] < x) q++;
        const k = (x - d[q - 1]) / (d[q] - d[q - 1] || 1);
        return B[q - 1].map((v, c) => v + k * (B[q][c] - v));
      });
      return B.map((b) => {
        let p = b;
        for (let r = 0; r < 3; r++) {
          under.ask(...p, 0.12, out);
          const need = gap() + room - out[4];
          if (need > 0) p = p.map((v, c) => v + out[c] * need);
        }
        return p;
      });
    });
    for (let i = 0; i < NX; i++) for (let j = 0; j < NY; j++) paths[i][j] = rows[j][i];
    let square = rows.map((B, j) =>
      B.map((_, i) => {
        const a = sub(B[Math.min(NX - 1, i + 1)], B[Math.max(0, i - 1)]),
          b = sub(rows[Math.min(NY - 1, j + 1)][i], rows[Math.max(0, j - 1)][i]),
          c = cross(a, b),
          l = Math.hypot(...c) || 1,
          m = dot(c, [B[i][0], 0, B[i][2] + 0.02]) < 0 ? -l : l;
        return c.map((v) => v / m);
      }),
    );
    for (let r = 0; r < 12; r++)
      square = square.map((B) =>
        B.map((_, i) =>
          [0, 1, 2].map(
            (c) => (B[Math.max(0, i - 1)][c] + 2 * B[i][c] + B[Math.min(NX - 1, i + 1)][c]) / 4,
          ),
        ),
      );
    square.forEach((B, j) => {
      B.forEach((v, i) => {
        const l = Math.hypot(...v) || 1;
        sides[i][j] = v.map((c) => c / l);
      });
    });
    for (let j = 0; j < NY; j++) {
      let long = 0;
      for (let i = 1; i < NX; i++) long += Math.hypot(...sub(paths[i][j], paths[i - 1][j]));
      const a = (deepFor(Math.max(1, wideAt(j) / long)) * long) / many;
      for (let i = 0; i < NX; i++) {
        const u = i / (NX - 1),
          wave = Math.sin(
            2 * Math.PI * many * (u + (0.5 * Math.sin(2 * Math.PI * u * 2.3)) / (2 * Math.PI * many)),
          ),
          lift = Math.min(0.07, a) * (1 + wave) * ease(band, band + 5, j);
        X.set(
          paths[i][j].map((v, c) => v + sides[i][j][c] * lift),
          (j * NX + i) * 3,
        );
      }
    }
    return X;
  };
  layOn(X);
  const I = [];
  for (let j = 0; j + 1 < NY; j++)
    for (let i = 0; i + 1 < NX; i++) {
      const a = j * NX + i,
        b = a + 1,
        c = a + NX,
        d = c + 1;
      (i + j) & 1 ? I.push(a, c, b, b, c, d) : I.push(a, c, d, a, d, b);
    }
  // the outside is the side away from him
  {
    const N = smooth(X, I);
    let s = 0;
    for (let i = 0; i < n; i++) s += N[i * 3 + 2];
    if (s > 0) for (let k = 0; k < I.length; k += 3) [I[k + 1], I[k + 2]] = [I[k + 2], I[k + 1]];
  }
  // the line it is fastened on goes with the shoulders, the rest with the chest
  const joint = rigged.main.get(o.by ?? man.chest),
    { D } = borrow(X.slice(0, NX * 3), [], at0.P, { rounds: 0 }),
    W4 = new Float32Array(n * JN);
  for (let i = 0; i < NX; i++) {
    const d = new Float32Array(JN);
    for (let j = 0; j < JN; j++) {
      const l = limbOf[j];
      d[
        l === 0
          ? rigged.main.get(man.left.upper.parent)
          : l === 2
            ? rigged.main.get(man.right.upper.parent)
            : l > 0
              ? joint
              : j
      ] += D[i * JN + j];
    }
    W4.set(d, i * JN);
  }
  for (let r = 0; r < 12; r++) {
    const E = W4.slice(0, NX * JN);
    for (let i = 1; i < NX - 1; i++)
      for (let j = 0; j < JN; j++)
        W4[i * JN + j] = (E[(i - 1) * JN + j] + 2 * E[i * JN + j] + E[(i + 1) * JN + j]) / 4;
  }
  for (let j = 1; j < NY; j++) {
    const k = ease(0.3, 0, j * o.cell);
    for (let i = 0; i < NX; i++) {
      for (let q = 0; q < JN; q++) W4[(j * NX + i) * JN + q] = k * W4[i * JN + q];
      W4[(j * NX + i) * JN + joint] += 1 - k;
    }
  }
  const Wg = four(W4, n);
  const W = weave(X0, I, { bend: o.soft ?? 2e-6, strut: 3, scale: sewn }),
    hold = Float64Array.from({ length: n }, (_, i) => (i < 2 * NX ? 1 : i < 3 * NX ? 0.2 : 0)),
    target = X.slice(),
    set = {
      under,
      gap,
      hold,
      rest: X0,
      slip: o.slip,
      apart: 0.013,
      fastest: 1.1,
      slow: 3,
      least: 0.9,
      shove: 0.008,
      far: 0.045,
    },
    low = (S) => {
      let y = 9;
      for (let i = 1; i < S.length; i += 3) y = Math.min(y, S[i]);
      return y;
    },
    sole = Object.keys(cut).find((k) => cut[k].kind === 'sole');
  // a hem is cloth folded twice: the sides are stiffer than the middle, and do not curl over
  for (let q = 0; q < W.s.length; q++)
    if (W.s[q]) {
      const c = [W.a[q], W.b[q]].map((v) => (v / 3) % NX);
      if (Math.min(...c, ...c.map((v) => NX - 1 - v)) < 3) W.s[q] *= 0.06;
    }
  // the band is put outside of what it lies on as a whole: each point alone would stand up as a spike
  const lifted = (T) => {
    const B = 3 * NX,
      D = new Float64Array(B * 3);
    for (let r = 0; r < 4; r++) {
      D.fill(0);
      for (let i = 0; i < B; i++) {
        under.ask(T[i * 3], T[i * 3 + 1], T[i * 3 + 2], 0.05, out);
        if (out[4] < gap()) for (let c = 0; c < 3; c++) D[i * 3 + c] = out[c] * (gap() - out[4]);
      }
      for (let z = 0; z < (r < 3 ? 5 : 0); z++) {
        const E = D.slice();
        for (let j = 0; j < 3; j++)
          for (let i = 0; i < NX; i++)
            for (let c = 0; c < 3; c++) {
              const q = (j * NX + i) * 3 + c;
              D[q] = (E[q] * 2 + E[i ? q - 3 : q] + E[i < NX - 1 ? q + 3 : q]) / 4;
            }
      }
      for (let q = 0; q < B * 3; q++) T[q] += D[q] * (r < 3 ? 1.3 : 0.5);
    }
  };
  const farOf = (p, from) => {
    const Z = skinIn(p.v).P,
      A = skinIn(from.v).P;
    let m = 0;
    for (let i = 0; i < Z.length; i += 3)
      m = Math.max(m, Math.hypot(Z[i] - A[i], Z[i + 1] - A[i + 1], Z[i + 2] - A[i + 2]));
    return m;
  };
  const laid = tangles(X, I)[0];
  // each point of the line was put off him alone, which leaves steps in the edge at the neck: the band is drawn even along itself and then lifted as a whole
  for (let r = 0; r < 10; r++)
    for (let j = 0; j < 3; j++) {
      const o3 = j * NX * 3,
        E = X.slice(o3, o3 + NX * 3);
      for (let i = 3; i < NX * 3 - 3; i++) X[o3 + i] = (E[i - 3] + 2 * E[i] + E[i + 3]) / 4;
    }
  lifted(X);
  target.set(X);
  const near = ringsOf(I, n),
    edge = rimOf(I, n),
    quiet = { under, gap, edge, rounds: 8, keep: hold },
    first = given
      ? {}
      : settle(X, W, { ...set, target, seconds: 2.4, floor: low(done[sole].S[0]) + 0.004 });
  if (!given) calm(X, near, quiet);
  if (!given)
    note(`${name} stands`, {
      points: n,
      triangles: I.length / 3,
      pleats: many,
      'tangled as laid': laid,
      tangled: tangles(X, I)[0],
      ...first,
    });
  const S = given ?? [X.slice()],
    restT = unbend(target, Wg, at0.M);
  // from pose to pose along the clip's own way, never afresh from where he stands: an arm that comes out of a cloak by another way than it went in is caught behind it
  if (!given)
    poses.slice(1).forEach((p, q) => {
      const Y = S[q].slice(),
        tg = target.slice(),
        from = poses[q],
        way = wayTo(poses, q);
      const f = settle(Y, W, {
        ...set,
        target: tg,
        seconds: 1.1,
        walk: Math.min(3.2, Math.max(1.5, farOf(p, from) / 0.4)),
        floor: -9,
        step: (k) => {
          const e = k * k * (3 - 2 * k),
            M = stand(rigged, way.at(e));
          const T = bend(restT, Wg, M);
          under.move(
            parts.map((b) =>
              bend(
                b.rest[q].map((v, i) => v + e * (b.rest[q + 1][i] - v)),
                b.W,
                M,
              ),
            ),
          );
          lifted(T);
          tg.set(T);
          return low(bend(cut[sole].P, cut[sole].W, M)) + 0.004;
        },
      });
      calm(Y, near, quiet);
      const t1 = iron(Y, I, near, { under, gap, keep: hold });
      note(`${name} ${p.rows[0]}`, { tangled: t1, ...f });
      // an arm that goes up through the cloth's place crushes it, and what was crushed stays tangled: then it is laid afresh in that pose, on the band where the walk has brought it
      if (t1.after > 20) {
        const Z = layOn(Y.slice(), tg),
          f2 = settle(Z, W, {
            ...set,
            target: tg,
            seconds: 1.6,
            floor: low(done[sole].S[q + 1]) + 0.004,
          });
        calm(Z, near, quiet);
        const t2 = iron(Z, I, near, { under, gap, keep: hold });
        note(`${name} ${p.rows[0]}, laid afresh`, { tangled: t2, ...f2 });
        if (t2.after < t1.after) Y.set(Z);
      }
      S.push(Y);
    });
  // the sides of its triangles are longer than a rolled edge is thick, so an edge comes through between two points that are both outside of it: steel looks for the cloth, too
  {
    const below = parts.filter((b) => /coat|lame|back|breast|strap|mail/.test(b.k));
    for (const most of given ? [0.02] : [0.007, 0.02])
      S.forEach((Y, q) => {
        const M = skinIn(poses[q].v).M,
          X = below.flatMap((b) => {
            const P = bend(b.rest[q], b.W, M);
            if (b.k !== 'coat') return [...P];
            const N = smooth(P, b.I),
              half = cut.coat.thick / 2;
            return [...P.map((v, i) => v + half * N[i])];
          }),
          many = overSteel(Y, I, near, X, o.thick / 2 + 0.0015, most, edge);
        note(`${name} ${poses[q].t} off the steel`, {
          'points of steel that came through, round by round': many,
        });
      });
  }
  if (o.clasp) {
    const put = (Y) =>
      [0, NX - 1].map((c) => {
        const q = [0, 1, 2].map(
            (k) => (Y[c * 3 + k] * 3 + Y[(c ? c - 1 : 1) * 3 + k] + Y[(c + NX) * 3 + k]) / 5,
          ),
          N = smooth(Y, I),
          f = [0, 1, 2].map((k) => N[c * 3 + k] + N[(c ? c - 1 : 1) * 3 + k] + N[(c + NX) * 3 + k]),
          l = Math.hypot(...f),
          nn = f.map((v) => v / l),
          at2 = q.map((v, k) => v + nn[k] * (o.thick / 2 + 0.0005)),
          x = [nn[2], 0, -nn[0]],
          xl = Math.hypot(...x) || 1,
          e1 = x.map((v) => v / xl),
          e2 = [
            nn[1] * e1[2] - nn[2] * e1[1],
            nn[2] * e1[0] - nn[0] * e1[2],
            nn[0] * e1[1] - nn[1] * e1[0],
          ];
        return disc(at2, e1, e2, nn, o.clasp.r, c);
      });
    const all = S.map((Y) =>
      merge(put(Y).map((d) => ({ ...d, W: pickRow(Wg, d.node, d.P.length / 3) }))),
    );
    done.clasps = { plain: true, bent: true, ...all[0], S: all.map((m) => m.P) };
    // the cord between them: a rope as long as the way over his chest asks, drawn tight on whatever lies there
    if (o.cord) {
      const m = 26,
        ends = S.map((Y) =>
          put(Y).map((d) => {
            const c = [0, 1, 2].map(
              (k) => d.P.reduce((s, x, i) => s + (i % 3 === k ? x : 0), 0) / (d.P.length / 3),
            );
            return c;
          }),
        ),
        lines = poses.map((p, q) => {
          const M = stand(rigged, p.v);
          under.move(parts.map((b) => bend(b.rest[q], b.W, M)));
          const [a, b] = ends[q];
          let C = Array.from({ length: m }, (_, i) => {
            const u = i / (m - 1);
            return [0, 1, 2].map(
              (k) => a[k] + u * (b[k] - a[k]) + Math.sin(Math.PI * u) * [0, -0.03, 0.12][k],
            );
          });
          for (let r = 0; r < 400; r++) {
            C = C.map((c, i) =>
              i === 0 || i === m - 1
                ? c
                : c.map(
                    (v, k) =>
                      0.5 * v +
                      0.25 * (C[i - 1][k] + C[i + 1][k]) -
                      (k === 1 ? (o.cord.sag ?? 0.03) * 0.012 : 0),
                  ),
            );
            C = C.map((c, i) => {
              if (i < 2 || i > m - 3) return c;
              under.ask(...c, 0.08, out);
              const need = o.cord.r + 0.0015 - out[4];
              return need > 0 ? c.map((v, k) => v + out[k] * need) : c;
            });
          }
          return C;
        }),
        bars = lines.map((C) => tube(C, o.cord.r, false, 8)),
        per = 9,
        count = bars[0].P.length / 3,
        J = new Uint16Array(count * 4),
        V = new Float32Array(count * 4);
      for (let i = 0; i < count; i++) {
        const u = ((i / per) | 0) / (m - 1),
          sum = new Map();
        for (const [c, w] of [
          [0, 1 - u],
          [NX - 1, u],
        ])
          for (let k = 0; k < 4; k++)
            sum.set(Wg.J[c * 4 + k], (sum.get(Wg.J[c * 4 + k]) ?? 0) + w * Wg.V[c * 4 + k]);
        const best = [...sum].sort((x, y) => y[1] - x[1]).slice(0, 4),
          all2 = best.reduce((s, x) => s + x[1], 0) || 1;
        best.forEach(([j, w], k) => {
          J[i * 4 + k] = j;
          V[i * 4 + k] = w / all2;
        });
      }
      done.cord = {
        plain: true,
        bent: true,
        P: Float64Array.from(bars[0].P),
        I: Int32Array.from(bars[0].I),
        flat: bars[0].flat,
        W: { J, V, keep: 4 },
        one: bars[0].I.length / 3,
        S: bars.map((b) => Float64Array.from(b.P)),
      };
    }
  }
  return { S, I: Int32Array.from(I), W: Wg, X0, NX, NY, thick: o.thick, hem: o.hem, detail: o.cell };
}
/** A round bar along places, closed or with flat ends. */
function tube(C, r, closed, n = 8) {
  const P = [],
    I = [],
    flat = [],
    m = C.length;
  let run = 0;
  for (let i = 0; i < (closed ? m + 1 : m); i++) {
    const a = C[(i - 1 + m) % m],
      b = C[i % m],
      c = C[(i + 1) % m],
      d = sub(closed || i < m - 1 ? c : b, closed || i ? a : b),
      l = Math.hypot(...d),
      t = d.map((v) => v / l),
      e1 = [0, 0, 1].map((v, k) => v - t[2] * t[k]),
      x = Math.hypot(...e1),
      u = e1.map((v) => v / x),
      w = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]];
    if (i) run += Math.hypot(...sub(b, C[(i - 1 + m) % m]));
    for (let k = 0; k <= n; k++) {
      const q = (k / n) * 2 * Math.PI;
      P.push(...b.map((v, z) => v + r * (Math.cos(q) * u[z] + Math.sin(q) * w[z])));
      flat.push(run, (k / n) * 2 * Math.PI * r);
    }
  }
  const rows = closed ? m : m - 1;
  for (let j = 0; j < rows; j++)
    for (let k = 0; k < n; k++) {
      const a = j * (n + 1) + k,
        b = a + 1,
        c = a + n + 1,
        d = c + 1;
      I.push(a, b, c, b, d, c);
    }
  return { P, I, flat };
}
const one = (joint, n) => {
  const J = new Uint16Array(n * 4),
    V = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    J[i * 4] = joint;
    V[i * 4] = 1;
  }
  return { J, V, keep: 4 };
};
/** A round clasp: a low dome with a raised edge. */
function disc(at, e1, e2, up, r, node) {
  const rings = [
      [0.02, 0.36],
      [0.3, 0.34],
      [0.55, 0.26],
      [0.72, 0.16],
      [0.8, 0.2],
      [0.92, 0.24],
      [1, 0.16],
      [1, -0.12],
    ],
    n = 20,
    P = [],
    I = [],
    flat = [];
  for (const [q, h] of rings)
    for (let k = 0; k <= n; k++) {
      const a = (k / n) * 2 * Math.PI,
        x = Math.cos(a) * q * r,
        y = Math.sin(a) * q * r;
      P.push(...at.map((v, c) => v + e1[c] * x + e2[c] * y + up[c] * h * r));
      const f = q + Math.max(0, 0.16 - h);
      flat.push(Math.cos(a) * f * r, Math.sin(a) * f * r);
    }
  for (let j = 0; j + 1 < rings.length; j++)
    for (let k = 0; k < n; k++) {
      const a = j * (n + 1) + k,
        b = a + 1,
        c = a + n + 1,
        d = c + 1;
      I.push(a, c, b, b, c, d);
    }
  return { P, I, flat, node };
}
const pickRow = (W, node, n) => {
  const J = new Uint16Array(n * 4),
    V = new Float32Array(n * 4);
  for (let i = 0; i < n; i++)
    for (let k = 0; k < 4; k++) {
      J[i * 4 + k] = W.J[node * 4 + k];
      V[i * 4 + k] = W.V[node * 4 + k];
    }
  return { J, V, keep: 4 };
};
const merge = (list) => {
  const P = [],
    I = [],
    flat = [],
    J = [],
    V = [];
  for (const d of list) {
    const o = P.length / 3;
    P.push(...d.P);
    I.push(...d.I.map((i) => i + o));
    flat.push(
      ...(list.length > 1 && list[0].node === undefined
        ? d.flat.map((v, k) => (k % 2 ? v + 0.03 * list.indexOf(d) : v))
        : d.flat),
    );
    J.push(...d.W.J);
    V.push(...d.W.V);
  }
  return {
    P: Float64Array.from(P),
    I: Int32Array.from(I),
    flat,
    W: { J: Uint16Array.from(J), V: Float32Array.from(V), keep: 4 },
    one: list[0].I.length / 3,
  };
};
/** A smooth line through places. */
function curve(P, count) {
  const o = [],
    n = P.length,
    pick = (i) => P[Math.min(n - 1, Math.max(0, i))];
  for (let k = 0; k <= count; k++) {
    const s = (k / count) * (n - 1),
      i = Math.min(n - 2, Math.floor(s)),
      t = s - i,
      [a, b, c, d] = [pick(i - 1), pick(i), pick(i + 1), pick(i + 2)];
    o.push(
      [0, 1, 2].map(
        (e) =>
          0.5 *
          (2 * b[e] +
            (c[e] - a[e]) * t +
            (2 * a[e] - 5 * b[e] + 4 * c[e] - d[e]) * t * t +
            (3 * b[e] - a[e] - 3 * c[e] + d[e]) * t ** 3),
      ),
    );
  }
  return o;
}
