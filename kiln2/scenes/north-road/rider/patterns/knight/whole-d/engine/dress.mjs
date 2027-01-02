// node engine/run-dress.mjs lay file: everything worn, over the bare body that is kept in out/bare-*.bin.
// He is dressed as he stands in the first row of his clip, with hanging arms. What is laid there goes back to rest through its own weights.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import v8 from 'node:v8';
import '../../../look/page.mjs';
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { ask } from './bake.mjs';
import {
  about,
  add,
  apply,
  Bone,
  cross,
  dot,
  everything,
  len,
  Part,
  Place,
  pose,
  STILL,
  spot,
  sub,
  swing,
  times,
  unit,
} from './base.mjs';
import { Cover, layCover } from './cover.mjs';
import { layStrap, Shape, Strap } from './fittings.mjs';
import { roundOf, surfaceOf } from './forms.mjs';
import { Gather } from './gather.mjs';
import { hang } from './hang.mjs';
import { Layer } from './layer.mjs';
import { even, levelSet, quick } from './mesh.mjs';
import { carry, size, split } from './moves/turns.mjs';
import { linear } from './paint.mjs';
import { jointAt, jointOfPanel, parts } from './parts.mjs';
import { play } from './play.mjs';
import { back, bend, blended, normals, rig, rings, stand, welded } from './rig.mjs';
import { shares } from './shares.mjs';
import { Skin } from './skin.mjs';
import { Sole } from './sole.mjs';
import { Solid } from './solids.mjs';
import { four, twelve } from './stance.mjs';
import { cut, fit, Hull, Panel } from './steel.mjs';
import { frame, hitsOf, lay, lineOf, raise, Sheet } from './wrap.mjs';

const NAME = process.env.SHOW ?? 'knight',
  { show } = await import(`../knight/${NAME}.js`),
  t0 = performance.now();
const at = (name) => new URL(`../out/${name}.bin`, import.meta.url);
export const keep = (name, v) => {
    writeFileSync(at(name), v8.serialize(v));
    return v;
  },
  kept = (name) => v8.deserialize(readFileSync(at(name)));
export const note = (stage, o) =>
  console.log(`${((performance.now() - t0) / 1000).toFixed(1)} s`, stage, JSON.stringify(o));
export const program = show(),
  things = everything(program),
  bones = things.filter((t) => t instanceof Bone),
  rigged = parts(rig(bones), things),
  skinned = things.find((t) => t instanceof Skin),
  flesh = skinned.form,
  man = program.man;
const isTwin = (b) => b.called?.startsWith('right '),
  box3 = (f, more) => ({ min: f.box.min.map((v) => v - more), max: f.box.max.map((v) => v + more) });
const quick2 = (f, cell = 0.005) => Object.assign(quick(f, box3(f, 0.03), cell), { box: f.box });
export const twinJoint = rigged.joints.map((j, i) =>
  j.extra
    ? (rigged.twins.get(i) ?? i)
    : j.bone.twin
      ? rigged.main.get(j.bone.twin) + i - rigged.main.get(j.bone)
      : i,
);

// ------------------------------------------------ the clip. A row may also say that a hand holds something from there on
export const skin = kept('bare-mesh'),
  WS = shares({
    bones: everything(man).filter((t) => t instanceof Bone),
    rigged,
    twinJoint,
    half: kept('bare-half'),
    mesh: skin,
    weights: kept('bare-weights'),
  });
const LAID = new URL('../out/laid.json', import.meta.url),
  partsOf = things.filter((t) => t instanceof Part);
/** Where the parts lie that were put against something he wears: kept from the last time he was dressed, because a hand may go to one of them. */
const lies =
  existsSync(LAID) && !process.env.FIRST
    ? new Map(
        JSON.parse(readFileSync(LAID, 'utf8')).map(({ part, joint, rest }) => [
          partsOf[part],
          { joint, bone: rigged.joints[joint].bone, rest: four(rest) },
        ]),
      )
    : undefined;
/** The plates round his trunk as they were laid the last time: an arm goes round them, not through them. */
const roundHim = () => {
  try {
    return kept(`${NAME}-worn`)
      .all.filter((m) => /^(breast|back)$/.test(m.name))
      .flatMap((m) => Array.from(m.P));
  } catch {
    return undefined;
  }
};
export const tale = play(program, skin.P, lies, lies && roundHim()),
  acts = tale.acts,
  when = tale.at,
  holds = acts.flatMap((a) => a.takes);
if (!process.env.QUIET)
  for (const a of acts) {
    const more = a.faults.length ? ` | ${a.faults.join(' | ')}` : '';
    console.log(
      `  clip ${a.name}: ${a.long} s, hips give way by ${Math.round(1000 * a.solved.lowered)} mm, elbow by ${Math.round(a.solved.gave)} degrees${more}`,
    );
  }
/** The bent shapes that the body has already, found again by their names. */
export const shapes = kept('bare-shapes');
export const targets = Object.keys(shapes).map((name) => {
  if (name.endsWith('fist')) return { name, by: (v) => v.shut[name === 'fist' ? 0 : 1] };
  const [, b, far] = /^(.*)_(-?\d+)$/.exec(name),
    one = bones.find((q) => q.called === b.replaceAll('_', ' ')),
    toes = b.endsWith('toes');
  return {
    name,
    by: (v) => {
      const q = v.turns.get(one);
      if (!q || (toes && carry(q, one.way)[1] <= one.way[1])) return 0;
      return Math.min(1, size(split(q, one.way).swing) / Number(far));
    },
  };
});
export const shaped = (P, v) => {
  const Q = Float64Array.from(P);
  for (const t of targets) {
    const k = t.by(v),
      d = shapes[t.name].P;
    if (k) for (let i = 0; i < Q.length; i++) Q[i] += k * d[i];
  }
  return Q;
};

/** Directions from rest into a pose. */
const turnedBy = (N, W, M) => {
  const o = new Float64Array(N.length),
    m = new Float64Array(12);
  for (let i = 0; i < N.length; i += 3) {
    blended(W, M, i / 3, m);
    o.set(
      unit([0, 1, 2].map((r) => m[r * 3] * N[i] + m[r * 3 + 1] * N[i + 1] + m[r * 3 + 2] * N[i + 2])),
      i,
    );
  }
  return o;
};
/** The two halves of a cover meet in his middle: those points lie there at rest, and both sides' joints carry them alike, or the seam opens when he leans. */
function middle(m) {
  const R = unbend(m.P, m.W, MS),
    J = Array.from(m.W.J),
    V = Array.from(m.W.V);
  for (let i = 0; i < R.length / 3; i++) {
    if (m.round[i] > 1e-6 && m.round[i] < 180 - 1e-6) continue;
    R[i * 3] = 0;
    const w = new Map();
    for (let k = 0; k < 4; k++)
      for (const j of [J[i * 4 + k], twinJoint[J[i * 4 + k]]])
        w.set(j, (w.get(j) ?? 0) + V[i * 4 + k] / 2);
    const pairs = [...w].filter(([, v]) => v > 1e-6).sort((a, b) => b[1] - a[1]),
      best = [];
    for (const [j, v] of pairs) {
      if (best.some((b) => b[0] === j)) continue;
      const t = twinJoint[j],
        own =
          t === j
            ? [[j, v]]
            : [
                [j, v],
                [t, v],
              ];
      if (best.length + own.length <= 4) best.push(...own);
    }
    const s = best.reduce((a, b) => a + b[1], 0);
    for (let k = 0; k < 4; k++) {
      J[i * 4 + k] = best[k]?.[0] ?? 0;
      V[i * 4 + k] = (best[k]?.[1] ?? 0) / s;
    }
  }
  const W = { ...m.W, J: m.W.J.constructor.from(J), V: m.W.V.constructor.from(V) };
  return { ...m, W, P: bend(R, W, MS) };
}
/** Mail that lies more than 15 mm inside the edge of a stiff plate is left out: nobody sees it, and it cannot come through the plate when he moves. Left and right lose the same rings. */
function beneath(list) {
  const P = [],
    I = [];
  for (const [, m] of list)
    if (/^(breast|back)$/.test(m.name)) {
      const o = P.length / 3;
      for (const v of m.P) P.push(v);
      for (let t = 0; t < m.I.length; t += 3)
        if (Math.max(m.I[t], m.I[t + 1], m.I[t + 2]) < (m.outside ?? 1e9))
          I.push(m.I[t] + o, m.I[t + 1] + o, m.I[t + 2] + o);
    }
  if (!I.length) return;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(P), 3));
  g.setIndex(I);
  const tree = new MeshBVH(g),
    count = new Map(),
    key = (i) => [0, 1, 2].map((c) => Math.round(P[i * 3 + c] * 1e4)).join();
  for (let t = 0; t < I.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const e = [key(I[t + k]), key(I[t + ((k + 1) % 3)])].sort().join('|');
      count.set(e, (count.get(e) ?? 0) + 1);
    }
  const edge = [];
  for (const [e, c] of count)
    if (c === 1)
      edge.push(
        e
          .split('|')[0]
          .split(',')
          .map((v) => v / 1e4),
      );
  const ray = new THREE.Ray(),
    under = (m) =>
      Uint8Array.from({ length: m.P.length / 3 }, (_, i) => {
        const q = [0, 1, 2].map((c) => m.P[i * 3 + c]),
          n = [0, 1, 2].map((c) => m.N[i * 3 + c]);
        ray.origin.set(...q.map((v, c) => v - 0.03 * n[c]));
        ray.direction.set(...n);
        const h = tree.raycastFirst(ray, THREE.DoubleSide, 0, 0.085);
        if (!h) return 0;
        const p = h.point;
        return edge.every((e) => Math.hypot(e[0] - p.x, e[1] - p.y, e[2] - p.z) > 0.015) ? 1 : 0;
      });
  for (const [t, m] of list)
    if (m.name === 'mail' && !t.twin) {
      const twin = list.find(([q]) => q.twin === t)?.[1],
        a = under(m),
        b = twin ? under(twin) : a,
        f = [];
      for (let k = 0; k < m.I.length; k += 3)
        if (![0, 1, 2].every((c) => a[m.I[k + c]] && b[m.I[k + c]])) f.push(k);
      for (const q of [m, twin])
        if (q) q.I = Int32Array.from(f.flatMap((k) => [q.I[k], q.I[k + 1], q.I[k + 2]]));
      note('mail', { 'triangles left each side': f.length });
    }
}
// ------------------------------------------------ how he stands while he is dressed
export const stance = pose(when(0)),
  MS = stand(rigged, stance.value),
  skinS = bend(shaped(skin.P, stance.value), WS, MS);
const mainBone = Array.from({ length: skin.P.length / 3 }, (_, i) => {
  const s = new Map();
  for (let k = 0; k < 4; k++) {
    const b = rigged.joints[WS.J[i * 4 + k]].bone;
    s.set(b, (s.get(b) ?? 0) + WS.V[i * 4 + k]);
  }
  return [...s].sort((a, b) => b[1] - a[1])[0][0];
});
const whereIs = (p) => {
  const M = p instanceof Place && p.of instanceof Bone ? stance(p.of, p.share, p.part ?? 1) : STILL;
  return { p: apply(M, spot(p)), M };
};
/** The line of a sheet where he stands, and which way its degrees count there. */
function standing(sheet) {
  const W = sheet.o.along.map(whereIs),
    line = lineOf(W.map((w) => w.p)),
    rest = sheet.line,
    { hand } = roundOf(rest.way(0)),
    Z = W.map((w, i) => swing(w.M, roundOf(rest.way(rest.at[i])).zero));
  const dir = (s, a) => {
    let i = 0;
    while (i < line.at.length - 2 && s > line.at[i + 1]) i++;
    const k = Math.min(1, Math.max(0, (s - line.at[i]) / (line.at[i + 1] - line.at[i]))),
      d = line.way(s),
      z0 = Z[i].map((v, c) => v * (1 - k) + Z[i + 1][c] * k),
      z = unit(add(z0, d, -dot(z0, d))),
      r = cross(d, z),
      q = (a * Math.PI) / 180;
    return z.map((v, c) => v * Math.cos(q) + hand * r[c] * Math.sin(q));
  };
  return { line, dir, hand: -hand };
}
const posed = new Map(),
  formS = (f) => {
    if (!posed.has(f)) posed.set(f, quick2(f.pose(stance)));
    return posed.get(f);
  };
const flat = (t) => (t instanceof Part ? everything(t) : [t]),
  formOf = (t) => (t.isForm ? t : t instanceof Skin ? t.form : undefined);
/** The bones whose skin a cloth may follow: those of the forms it lies on. */
const bonesOf = (sheet) =>
  new Set(
    sheet.over
      .flatMap(flat)
      .flatMap(
        (t) =>
          formOf(t)?.bones ??
          (t instanceof Sheet
            ? [...bonesOf(t)]
            : t.twin instanceof Sheet
              ? [...bonesOf(t.twin)].map((b) => b.twin ?? b)
              : []),
      ),
  );

// ------------------------------------------------ weights
const stiff = (n, j) => {
  const J = new Uint16Array(n * 4),
    V = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    J[i * 4] = j;
    V[i * 4] = 1;
  }
  return { J, V, keep: 4 };
};
function nearest(X, P, set) {
  const own = [];
  for (let i = 0; i < mainBone.length; i++) if (!set || set.has(mainBone[i])) own.push(i);
  const o = new Int32Array(X.length / 3);
  for (let i = 0; i < o.length; i++) {
    let best = 1e9;
    const x = X[i * 3],
      y = X[i * 3 + 1],
      z = X[i * 3 + 2];
    for (const k of own) {
      const d = (P[k * 3] - x) ** 2 + (P[k * 3 + 1] - y) ** 2 + (P[k * 3 + 2] - z) ** 2;
      if (d < best) {
        best = d;
        o[i] = k;
      }
    }
  }
  return o;
}
/** Cloth follows the skin that is nearest to it, evened out over the cloth. */
function borrow(X, P, set, near, rounds) {
  const from = nearest(X, P, set),
    count = rigged.joints.length;
  let D = Array.from(from, (b) => {
    const w = new Float32Array(count);
    for (let k = 0; k < 4; k++) w[WS.J[b * 4 + k]] += WS.V[b * 4 + k];
    return w;
  });
  for (let r = 0; r < rounds; r++)
    D = D.map((w, i) => {
      const o = w.slice();
      for (const j of near[i]) for (let k = 0; k < count; k++) o[k] += D[j][k];
      for (let k = 0; k < count; k++) o[k] /= near[i].length + 1;
      return o;
    });
  const J = new Uint16Array(D.length * 4),
    V = new Float32Array(D.length * 4);
  D.forEach((w, i) => {
    const a = [...w]
        .map((v, j) => [v, j])
        .filter(([v]) => v > 1e-4)
        .sort((p, q) => q[0] - p[0])
        .slice(0, 4),
      s = a.reduce((t, [v]) => t + v, 0);
    a.forEach(([v, j], k) => {
      J[i * 4 + k] = j;
      V[i * 4 + k] = v / s;
    });
  });
  return { J, V, keep: 4 };
}
const spread = (nodes, W) => {
  const J = new Uint16Array(nodes.length * 4),
    V = new Float32Array(nodes.length * 4);
  nodes.forEach((n, i) => {
    for (let k = 0; k < 4; k++) {
      J[i * 4 + k] = W.J[n * 4 + k];
      V[i * 4 + k] = W.V[n * 4 + k];
    }
  });
  return { J, V, keep: 4 };
};
/** A posed point back to rest. */
const unbend = (P, W, M) => {
  const D = new Float64Array(P.length),
    m = new Float64Array(12);
  for (let i = 0; i < P.length; i += 3) {
    blended(W, M, i / 3, m);
    for (let c = 0; c < 3; c++) D[i + c] = P[i + c] - m[9 + c];
  }
  return back(D, W, M);
};
const gridRings = ({ rows, C, closed }) =>
  Array.from({ length: (rows + 1) * C }, (_, k) => {
    const i = Math.floor(k / C),
      j = k % C,
      o = [];
    if (i) o.push(k - C);
    if (i < rows) o.push(k + C);
    if (closed || j) o.push(i * C + ((j + C - 1) % C));
    if (closed || j < C - 1) o.push(i * C + ((j + 1) % C));
    return o;
  });

// ------------------------------------------------ laying
export const made = new Map(),
  FINE = Number(process.env.FINE ?? 1);
const jointOf = (on, middle) => jointAt(rigged, on, middle);
function sheetPiece(sheet) {
  const over = sheet.over.flatMap(flat),
    on = sheet.on,
    where = standing(sheet),
    steel = Boolean(sheet.o.rim);
  if (sheet.o.fall && sheet.o.loose >= 0.5) return hangPiece(sheet, where);
  const sheets = over.map((t) => made.get(t)).filter(Boolean),
    forms = over.filter((t) => formOf(t) && !made.has(t)).map((t) => formS(formOf(t)));
  const size = (on ? (sheet.line.long < 0.08 ? 0.011 : 0.013) : 0.017) / FINE,
    grid = lay(sheet, {
      ...where,
      forms,
      sheets,
      size,
      span: steel ? [0.09, 0.05] : on ? [0, 0.012] : [0.04, 0.04],
    }),
    body = raise(sheet, grid, { deep: steel ? 0.03 : on ? 0 : 0.03 });
  const joint = on && jointOf(on, sheet.line.on(sheet.line.long / 2).p),
    own = on
      ? stiff(grid.X.length / 3, joint)
      : borrow(grid.X, skinS, bonesOf(sheet), gridRings(grid), sheet.o.fall ? 14 : 5);
  return {
    P: body.put(grid.X),
    I: body.I,
    W: spread(
      body.list.map((q) => q.node),
      own,
    ),
    own,
    grid,
    joint,
    along: body.list.map((q) => q.along),
    round: body.list.map((q) => q.round),
    long: body.long,
    wide: body.wide,
    thick: sheet.o.thick,
    size,
  };
}
/** Cloth that hangs from its first edge: the edge is laid like any other, the rest falls. See hang.mjs. */
const hung = [];
let solid; // how far it is to anything that is on him by now, asked on a grid of 10 mm
function distance(all = [...made.values()].filter((m) => !m.held), body = formS(flesh)) {
  const trees = all.map((m) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(m.P), 3));
      g.setIndex(Array.from(m.I));
      return { tree: new MeshBVH(g, { indirect: true }), m };
    }),
    v = new THREE.Vector3(),
    hit = {};
  const ask3 = (x, y, z) => {
    let d = body(x, y, z);
    v.set(x, y, z);
    for (const { tree, m } of trees) {
      const h = tree.closestPointToPoint(v, hit, 0, Math.max(0.03, Math.min(0.06, Math.abs(d))));
      if (!h) continue;
      const [a, b, c] = [0, 1, 2].map((k) => m.I[h.faceIndex * 3 + k] * 3),
        u = [0, 1, 2].map((k) => m.P[b + k] - m.P[a + k]),
        w = [0, 1, 2].map((k) => m.P[c + k] - m.P[a + k]),
        behind = dot(cross(u, w), [x - h.point.x, y - h.point.y, z - h.point.z]) < 0;
      if (behind && h.distance > 0.03) continue;
      d = Math.min(d, behind ? -h.distance : h.distance);
    }
    return d;
  };
  const lo = [-0.5, 0, -0.45],
    cell = 0.01,
    n = [100, 160, 90],
    G = new Float32Array(n[0] * n[1] * n[2]).fill(NaN),
    corner = (i, j, k) => {
      const o = i + n[0] * (j + n[1] * k);
      if (Number.isNaN(G[o])) G[o] = ask3(lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell);
      return G[o];
    };
  return (x, y, z) => {
    const u = (x - lo[0]) / cell,
      q = (y - lo[1]) / cell,
      w = (z - lo[2]) / cell,
      i = Math.floor(u),
      j = Math.floor(q),
      k = Math.floor(w),
      a = u - i,
      b = q - j,
      c = w - k;
    if (i < 0 || j < 0 || k < 0 || i > n[0] - 2 || j > n[1] - 2 || k > n[2] - 2) return 0.2;
    const row = (p, r) => corner(i, p, r) * (1 - a) + corner(i + 1, p, r) * a;
    return (
      (row(j, k) * (1 - b) + row(j + 1, k) * b) * (1 - c) +
      (row(j, k + 1) * (1 - b) + row(j + 1, k + 1) * b) * c
    );
  };
}
function hangPiece(sheet, { line, dir }) {
  solid ??= distance();
  const { o } = sheet,
    [a0, a1] = o.round,
    body = formS(flesh),
    p0 = line.on(0).p,
    far = (a) => {
      const d = dir(0, a);
      let r = 0;
      while (r < 0.3 && body(...add(p0, d, r)) < o.off) r += 0.002;
      while (r < 0.3 && solid(...add(p0, d, r)) < 0.004 + o.thick) r += 0.002;
      return r;
    };
  const R = Array.from({ length: 41 }, (_, i) => far(a0 + ((a1 - a0) * i) / 40)),
    even2 = R.map((_, i) => {
      let s = 0,
        w = 0;
      for (let k = -4; k <= 4; k++) {
        const q = R[Math.min(40, Math.max(0, i + k))];
        s += q;
        w++;
      }
      return Math.max(R[i], s / w);
    }),
    r = (u) => {
      const q = u * 40,
        i = Math.min(39, Math.floor(q));
      return even2[i] * (1 - q + i) + even2[i + 1] * (q - i);
    };
  const ang = (u) => a0 + (a1 - a0) * u,
    edge = Array.from({ length: 41 }, (_, i) => add(p0, dir(0, ang(i / 40)), r(i / 40))),
    way = edge.reduce((s, p, i) => s + (i ? Math.hypot(...p.map((v, c) => v - edge[i - 1][c])) : 0), 0),
    wide = way * (1 + o.loose),
    cell = 0.024 / FINE, // loose: how much more cloth there is than way
    c = hang({
      body: solid,
      top: (u) => add(p0, dir(0, ang(u)), r(u)),
      out: (u) => dir(0, ang(u)),
      wide,
      long: line.long,
      cell,
      gap: 0.01,
      seconds: Number(process.env.FALL ?? 2),
      floor: 0.02,
    });
  if (!sheet.again)
    hung.push({
      sheet,
      top: (u) => add(p0, dir(0, ang(u)), r(u)),
      out: (u) => dir(0, ang(u)),
      wide,
      long: line.long,
      cell,
    });
  const X = Float64Array.from(c.at),
    rows = c.NY - 1,
    C = c.NX,
    grid = {
      X,
      rows,
      cols: C - 1,
      C,
      closed: false,
      along: Float64Array.from({ length: X.length / 3 }, (_, k) => Math.floor(k / C) * cell),
      round: Float64Array.from({ length: X.length / 3 }, (_, k) => ang((k % C) / (C - 1))),
      wide: 1.2,
      long: line.long,
      hand: 1,
    };
  const m = Math.floor(C / 2),
    N = frame(grid, X).N;
  if (dot([N[m * 3], N[m * 3 + 1], N[m * 3 + 2]], dir(0, ang(0.5))) < 0) grid.hand = -1;
  note('hangs', {
    'wide m': +wide.toFixed(2),
    'way m': +way.toFixed(2),
    points: c.points,
    'least gap mm': +(1000 * c.low).toFixed(1),
    'stretch %': +(100 * c.most).toFixed(1),
    'moving mm/s': Math.round(1000 * c.moved),
  });
  const b = raise(sheet, grid, {}),
    [J, K] = [rigged.main.get(man.chest), rigged.main.get(man.hips)],
    own = stiff(X.length / 3, J);
  for (let i = 0; i < X.length / 3; i++) {
    const k = Math.min(1, Math.max(0, (1.25 - X[i * 3 + 1]) / 0.3));
    own.J[i * 4 + 1] = K;
    own.V[i * 4] = 1 - k;
    own.V[i * 4 + 1] = k;
  }
  return {
    P: b.put(X),
    put: b.put,
    I: b.I,
    W: spread(
      b.list.map((q) => q.node),
      own,
    ),
    own,
    grid,
    along: b.list.map((q) => q.along),
    round: b.list.map((q) => q.round),
    long: b.long,
    wide: b.wide,
    thick: o.thick,
    size: cell,
    hung: true,
  };
}
/** Where a place on a laid sheet is: on its outside, with the way it faces and the joint it goes with. */
function placeOn({ sheet, along, round }) {
  const m = made.get(sheet),
    { grid } = m,
    [b0, b1] = sheet.fit ? sheet.fit({ share: along / grid.long }) : (sheet.o.round ?? [-180, 180]),
    fi = Math.min(grid.rows - 1e-6, Math.max(0, (along / grid.long) * grid.rows)),
    fj = Math.min(grid.cols - 1e-6, Math.max(0, ((round - b0) / (b1 - b0)) * grid.cols)),
    i = Math.floor(fi),
    j = Math.floor(fj),
    { N } = frame(grid, grid.X),
    mix = (A) =>
      [0, 1, 2].map((c) => {
        const v = (p, q) => A[(p * grid.C + (q % grid.C)) * 3 + c];
        return (
          (v(i, j) * (1 - fj + j) + v(i, j + 1) * (fj - j)) * (1 - fi + i) +
          (v(i + 1, j) * (1 - fj + j) + v(i + 1, j + 1) * (fj - j)) * (fi - i)
        );
      }),
    n = unit(mix(N)),
    k = (i * grid.C + j) * 4;
  return { p: add(mix(grid.X), n, m.thick), n, joint: m.joint ?? m.own.J[k] };
}
// ------------------------------------------------ plates, straps and what sits on them
/** A form as it stands: his own skin as it is bent there, moved out to the surface of the form. The form bent by itself is up to 9 mm off at a shoulder. */
function worn(form) {
  const q = quick2(form),
    n = skin.P.length / 3,
    N = normals(skinS, skin.I),
    P = new Float64Array(n * 3),
    by = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    by[i] = -q(skin.P[i * 3], skin.P[i * 3 + 1], skin.P[i * 3 + 2]);
    for (let c = 0; c < 3; c++) P[i * 3 + c] = skinS[i * 3 + c] + N[i * 3 + c] * Math.max(0, by[i]);
  }
  const I = [];
  for (let t = 0; t < skin.I.length; t += 3)
    if (by[skin.I[t]] > 0 && by[skin.I[t + 1]] > 0 && by[skin.I[t + 2]] > 0)
      I.push(skin.I[t], skin.I[t + 1], skin.I[t + 2]);
  return { P, I: Int32Array.from(I) };
}
const fits = new Map();
/** The smooth surface of a hull, over forms and over what is laid already. */
function shapeOf(h) {
  if (fits.has(h)) return fits.get(h);
  const t = performance.now(),
    over = h.over.flatMap(flat),
    solids = over
      .map((q) => made.get(q) ?? (q.P && q))
      .filter(Boolean)
      .map(hitsOf),
    forms = over.filter((q) => formOf(q) && !made.has(q)).map((q) => hitsOf(worn(formOf(q))));
  const reach = (p, d) => {
    let r = 0;
    for (const f of forms) {
      const q = Math.min(...f(p, d));
      if (q < 0.3) r = Math.max(r, q);
    }
    for (const f of solids) r = Math.max(r, ...f(p, d).filter((q) => q < 0.3), 0);
    return r;
  };
  const s = fit(h, whereIs, reach);
  fits.set(h, s);
  note('hull', {
    ms: Math.round(performance.now() - t),
    metres: +s.line.long.toFixed(3),
    'lift mm': +(1000 * s.lift).toFixed(1),
    'stands off by mm': +(1000 * s.mean).toFixed(1),
  });
  return s;
}
export const resolve = (a) => {
  if (a.inPart) {
    const o = a.inPart.stood ?? { M: STILL };
    return {
      p: apply(o.M, a.at),
      n: unit(swing(o.M, a.toward)),
      way: unit(swing(o.M, [0, 1, 0])),
      joint: o.joint,
    };
  }
  if (a.panel) {
    const m = made.get(a.panel);
    return { ...m.place(a.share, a.round), joint: m.joint };
  }
  if (a.strap) {
    const m = made.get(a.strap);
    return { ...m.place(a.share, a.out), joint: m.joint };
  }
  if (a.hull) {
    const s = shapeOf(a.hull),
      at = (q, r) => s.at(q * s.line.long, r, a.out ?? 0),
      p = at(a.share, a.round),
      u = sub(at(a.share + 0.002, a.round), at(a.share - 0.002, a.round)),
      v = sub(at(a.share, a.round + 0.2), at(a.share, a.round - 0.2));
    let n = unit(cross(u, v));
    if (dot(n, s.dir(a.share * s.line.long, a.round)) < 0) n = n.map((q) => -q);
    const on = a.hull.o.along[0];
    return {
      p,
      n,
      way: unit(u),
      joint:
        on instanceof Place && on.of instanceof Bone && !rigged.turns.has(on.of)
          ? rigged.main.get(on.of)
          : undefined,
    };
  }
  const w = whereIs(a);
  return { p: w.p, n: unit(swing(w.M, a.facing ?? [0, 0, 1])) };
};
/** How high what is laid already stands out over a place. */
const highOver = (list) => {
  const trees = list
      .map((t) => made.get(t))
      .filter(Boolean)
      .map((m) => {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(m.P), 3));
        g.setIndex(Array.from(m.I));
        return new MeshBVH(g);
      }),
    ray = new THREE.Ray();
  return (p, n) => {
    let h = 0;
    ray.origin.set(...add(p, n, 0.05));
    ray.direction.set(...n.map((v) => -v));
    for (const t of trees) {
      const q = t.raycastFirst(ray, THREE.DoubleSide, 0, 0.056);
      if (q) h = Math.max(h, 0.05 - q.distance);
    }
    return h;
  };
};
function stiffPiece(thing) {
  const on = thing.on;
  if (thing instanceof Panel) {
    const s = shapeOf(thing.shape),
      c = cut(thing, s);
    if (c.lost)
      console.log(
        `  the outline of ${thing.called ?? 'a panel'} is sharper than its points can follow in ${c.lost} places`,
      );
    const joint = jointOfPanel(rigged, thing, man.chest);
    return { ...c, W: stiff(c.P.length / 3, joint), joint };
  }
  // a strap between two things goes with the first where it starts and with the second where it ends
  const c = layStrap(thing, resolve, highOver([thing.o.over].flat().flatMap(flat))),
    ends = [thing.places, thing.places.toReversed()].map((L) =>
      L.map((a) => resolve(a).joint).find((j) => j !== undefined),
    ),
    joint = on ? jointOf(on, [c.P[0], c.P[1], c.P[2]]) : (ends[0] ?? jointOf(man.chest, [0, 0, 0])),
    W = stiff(c.P.length / 3, joint);
  if (
    !on &&
    ends[1] !== joint &&
    ends[1] !== undefined &&
    rigged.joints[ends[1]].bone !== rigged.joints[joint].bone
  )
    for (let i = 0; i < c.P.length / 3; i++) {
      const k = Math.min(1, Math.max(0, c.along[i] / c.long)),
        e = k * k * (3 - 2 * k);
      W.J[i * 4 + 1] = ends[1];
      W.V[i * 4] = 1 - e;
      W.V[i * 4 + 1] = e;
    }
  const soft = !on && ends[0] === ends[1] && thing.places.some((a) => a.hull);
  return { ...c, W: soft ? changing(thing, c, along(c), ends[1]) : W, joint, bends: soft };
}
/** A strap that starts on what bends and ends on a plate goes wholly with the plate from the first place that lies on it: if it changed over all the way along, the plate would rise through it. */
function changing(thing, c, W, plate) {
  const on = thing.places.map((a) => resolve(a)),
    k = on.findIndex((q, i) => i && on.slice(i).every((z) => z.joint === plate));
  if (plate === undefined || k < 1 || on[k - 1].joint !== undefined) return W;
  const run = [0];
  for (let i = 1; i < on.length; i++) run.push(run[i - 1] + len(sub(on[i].p, on[i - 1].p)));
  const s = run.map((v) => (v / run.at(-1)) * c.long),
    n = c.P.length / 3,
    o = { J: new Uint16Array(n * 4), V: new Float32Array(n * 4), keep: 4 };
  for (let i = 0; i < n; i++) {
    const x = Math.min(1, Math.max(0, (c.along[i] - s[k - 1]) / (s[k] - s[k - 1]))),
      e = x * x * (3 - 2 * x),
      sum = new Map([[plate, e]]);
    for (let q = 0; q < 4; q++)
      if (W.V[i * 4 + q])
        sum.set(W.J[i * 4 + q], (sum.get(W.J[i * 4 + q]) ?? 0) + (1 - e) * W.V[i * 4 + q]);
    const best = [...sum].sort((a, b) => b[1] - a[1]).slice(0, 4),
      all = best.reduce((t, [, w]) => t + w, 0);
    best.forEach(([j, w], q) => {
      o.J[i * 4 + q] = j;
      o.V[i * 4 + q] = w / all;
    });
  }
  return o;
}
/** A strap that lies over cloth goes with it: every cross-cut takes the joints of the skin below its middle, evened along the strap. */
function along(c) {
  const rows = new Map();
  for (let i = 0; i < c.P.length / 3; i++) {
    const k = Math.round(c.along[i] * 4000);
    if (!rows.has(k)) rows.set(k, []);
    rows.get(k).push(i);
  }
  const keys = [...rows.keys()].sort((a, b) => a - b),
    n = rigged.joints.length;
  let D = keys.map((k) => {
    const own = rows.get(k),
      m = [0, 1, 2].map((q) => own.reduce((t, i) => t + c.P[i * 3 + q], 0) / own.length),
      far = [];
    for (let i = 0; i < skinS.length / 3; i++) {
      const d = Math.hypot(skinS[i * 3] - m[0], skinS[i * 3 + 1] - m[1], skinS[i * 3 + 2] - m[2]);
      if (d < 0.06) far.push([d, i]);
    }
    far.sort((a, b) => a[0] - b[0]);
    const w = new Float64Array(n);
    for (const [, i] of far.slice(0, 16))
      for (let q = 0; q < 4; q++) w[WS.J[i * 4 + q]] += WS.V[i * 4 + q] / Math.min(16, far.length);
    return w;
  });
  for (let r = 0; r < 6; r++)
    D = D.map((w, k) => w.map((v, j) => (v + (D[k - 1] ?? w)[j] + (D[k + 1] ?? w)[j]) / 3));
  const J = new Uint16Array((c.P.length / 3) * 4),
    V = new Float32Array(J.length);
  keys.forEach((k, r) => {
    const top = [...D[r]]
        .map((v, j) => [v, j])
        .sort((a, b) => b[0] - a[0])
        .slice(0, 4),
      sum = top.reduce((t, [v]) => t + v, 0);
    for (const i of rows.get(k))
      top.forEach(([v, j], q) => {
        J[i * 4 + q] = j;
        V[i * 4 + q] = v / sum;
      });
  });
  return { J, V, keep: 4 };
}
/** What lies under a stiff plate, and a strap that is fastened on one, goes with the plate; over FADE metres beyond its edge it is let go. What lies under a strap goes with the strap. So no cloth comes through what is worn over it. */
const FADE = 0.035;
function held(all) {
  const tops = (pick, fade) =>
      all.filter(pick).map(([, m]) => {
        const I = [],
          end = m.outside ?? 1e9;
        for (let t = 0; t < m.I.length; t += 3)
          if (m.I[t] < end && m.I[t + 1] < end && m.I[t + 2] < end)
            I.push(m.I[t], m.I[t + 1], m.I[t + 2]);
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(m.P), 3));
        g.setIndex(I);
        return { bvh: new MeshBVH(g), I: g.index.array, P: m.P, W: m.W, fade };
      }),
    v = new THREE.Vector3(),
    hit = {};
  const hold = (m, tops, above, turned) => {
    const n = m.P.length / 3,
      J = m.W.J.slice(),
      V = m.W.V.slice();
    for (let i = 0; i < n; i++) {
      let best = 0,
        from;
      for (const q of tops) {
        v.set(m.P[i * 3], m.P[i * 3 + 1], m.P[i * 3 + 2]);
        const h = q.bvh.closestPointToPoint(v, hit, 0, 0.06);
        if (!h) continue;
        const own = [0, 1, 2].map((k) => q.I[h.faceIndex * 3 + k]),
          [a, b, c] = own.map((o) => [q.P[o * 3], q.P[o * 3 + 1], q.P[o * 3 + 2]]),
          f = unit(cross(sub(b, a), sub(c, a))),
          d = sub(v.toArray(), h.point.toArray()),
          up = dot(d, f),
          beside = Math.hypot(...add(d, f, -up));
        if (
          up > above ||
          (turned && m.N[i * 3] * f[0] + m.N[i * 3 + 1] * f[1] + m.N[i * 3 + 2] * f[2] < 0.2)
        )
          continue;
        const k = Math.max(0, 1 - beside / q.fade),
          e = k * k * (3 - 2 * k);
        if (e > best) {
          best = e;
          from = [q.W, own[0]];
        }
      }
      if (!best) continue;
      const w = new Map(),
        put = (W, o, by) => {
          for (let k = 0; k < 4; k++)
            if (W.V[o * 4 + k])
              w.set(W.J[o * 4 + k], (w.get(W.J[o * 4 + k]) ?? 0) + by * W.V[o * 4 + k]);
        };
      put(from[0], from[1], best);
      put(m.W, i, 1 - best);
      const top = [...w].sort((a, b) => b[1] - a[1]).slice(0, 4),
        sum = top.reduce((s, [, x]) => s + x, 0);
      for (let k = 0; k < 4; k++) {
        J[i * 4 + k] = top[k]?.[0] ?? 0;
        V[i * 4 + k] = (top[k]?.[1] ?? 0) / sum;
      }
    }
    m.W = { J, V, keep: 4 };
  };
  const plates = tops(([, m]) => m.outside && !rigged.joints[m.joint].free, FADE),
    straps = all.filter(([, m]) => m.bends),
    cloth = all.filter(([, m]) => m.joint === undefined && m.held === undefined);
  for (const [, m] of straps) hold(m, plates, 0.012, false);
  const bands = tops(([, m]) => m.bends, 0.02);
  for (const [, m] of cloth) {
    hold(m, plates, 0.004, true);
    if (bands.length) hold(m, bands, 0.002, false);
  }
}
function coverPiece(thing) {
  const c = layCover(thing, shapeOf(thing.shape)),
    set = new Set(thing.shape.over.flatMap(flat).flatMap((t) => formOf(t)?.bones ?? []));
  return { ...c, W: borrow(c.P, skinS, set, rings(c.I, c.P.length / 3), 6) };
}
/** Puts something with its back against a place: its front looks outward, and it stays upright, also where the side it hangs on leans. */
function against(where, P) {
  if (!where.against.sheet) {
    const { p, n, way, joint } = resolve(where.against),
      up = where.against.strap ? way : [0, 1, 0],
      z = n,
      y = unit(add(up, z, -dot(up, z))),
      x = cross(y, z),
      o = add(p, z, where.off ?? 0);
    return {
      M: times(
        [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2], ...o],
        times(
          about([0, 0, 0], [0, 0, 1], where.turn?.z ?? 0),
          about([0, 0, 0], [1, 0, 0], where.turn?.x ?? 0),
        ),
      ),
      joint,
    };
  }
  const { p, n, joint } = placeOn(where.against),
    T = about([0, 0, 0], [0, 0, 1], where.turn?.z ?? 0);
  let low = 1e9;
  for (let i = 0; i < P.length; i += 3) low = Math.min(low, apply(T, [P[i], P[i + 1], P[i + 2]])[2]);
  const z = Math.abs(n[1]) < 0.7 ? unit([n[0], 0, n[2]]) : n,
    y = unit(add([0, 1, 0], z, -z[1])),
    x = cross(y, z),
    o = add(p, z, (where.off ?? 0) - low);
  return { M: times([x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2], ...o], T), joint };
}
const undoOf = (M) => {
  const R = [M[0], M[3], M[6], M[1], M[4], M[7], M[2], M[5], M[8]];
  return [
    ...R,
    ...[0, 1, 2].map((i) => -(R[i * 3] * M[9] + R[i * 3 + 1] * M[10] + R[i * 3 + 2] * M[11])),
  ];
};
const walk = (p, parts = []) =>
  p.things.flatMap((t) => (t instanceof Part ? walk(t, [...parts, t]) : [{ thing: t, parts }]));
const moved = (P, M) => {
  const o = new Float64Array(P.length);
  for (let i = 0; i < P.length; i += 3) o.set(apply(M, [P[i], P[i + 1], P[i + 2]]), i);
  return o;
};
/** A stiff piece keeps its edges: points are doubled where two sides meet at more than 40 degrees. */
function creased(P, I) {
  const n = P.length / 3,
    F = [],
    at = Array.from({ length: n }, () => []);
  for (let t = 0; t < I.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => I[t + k] * 3),
      u = [0, 1, 2].map((k) => P[b + k] - P[a + k]),
      v = [0, 1, 2].map((k) => P[c + k] - P[a + k]);
    F.push(cross(u, v));
    for (let k = 0; k < 3; k++) at[I[t + k]].push(t / 3);
  }
  const Q = [],
    N = [],
    J = [];
  for (let t = 0; t < I.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const i = I[t + k],
        f = unit(F[t / 3]);
      let s = [0, 0, 0];
      for (const o of at[i]) if (dot(unit(F[o]), f) > 0.76) s = add(s, F[o]);
      J.push(Q.length / 3);
      Q.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
      N.push(...unit(s));
    }
  return { P: Float64Array.from(Q), N: Float64Array.from(N), I: Int32Array.from(J) };
}
/** Colour for every point, as an even mix of what the paint says around it: wide triangles cannot show a seam. */
const CLAY = process.env.CLAY && {
  coat: '#a2947a',
  hose: '#6d675c',
  boot: '#4a4038',
  mail: '#77706a',
  breast: '#7f93a8',
  back: '#8ba07f',
  strap: '#a0603a',
  lame: '#a88f5c',
  hip: '#9a7fa8',
  forearm: '#7f93a8',
  belt: '#7a4a2c',
  buckle: '#c9a04a',
  rivet: '#c9a04a',
  sword: '#9aa4ad',
  scabbard: '#6a3d26',
  hilt: '#40302a',
};
function colours(look, P, m) {
  if (CLAY) {
    const c = linear(Object.entries(CLAY).find(([k]) => m.name.startsWith(k))?.[1] ?? '#b0a89a'),
      C = new Float32Array(P.length);
    for (let i = 0; i < C.length; i++) C[i] = c[i % 3];
    return { C, rough: 0.62, metal: 0, fuzz: 0 };
  }
  const a = ask(),
    C = new Float32Array(P.length),
    o = { rough: 0, metal: 0, fuzz: 0 },
    n = P.length / 3,
    s = m.size ?? 0.01;
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 6; k++) {
      const [u, v] = [Math.sin(k * 2.4 + i) * s * 0.5, Math.cos(k * 1.7 + 2 * i) * s * 0.5];
      a.p = [P[i * 3] + u, P[i * 3 + 1] + v, P[i * 3 + 2]];
      a.along = (m.along?.[i] ?? 0) + u;
      a.round = (m.round?.[i] ?? 0) + (v * 360) / (m.wide ?? 1);
      a.across = ((m.round?.[i] ?? 0) * (m.wide ?? 1)) / 360 + v;
      a.share = a.along / (m.long ?? 1);
      a.rim = 0.05;
      const c = look.look(a),
        col = linear(c.color);
      for (let q = 0; q < 3; q++) C[i * 3 + q] += col[q] / 6;
      o.rough += (c.rough ?? 0.8) / 6 / n;
      o.metal += (c.metal ?? 0) / 6 / n;
      o.fuzz += (c.fuzz ?? 0) / 6 / n;
    }
  }
  return { C, ...o };
}
/** KEEP=1: clothes that are only there to try things on are made once for each way he stands. */
const skinName = (t) => `skin-${t.called}-${[...stance.value.values()].join('_')}`,
  keptSkin = (t) => {
    if (!process.env.KEEP) return undefined;
    try {
      return kept(skinName(t));
    } catch {
      return undefined;
    }
  };
export const loose = tale.loose; // what a hand takes from him in some clip

/** A garment as it lies on him while he is dressed: its outside. */
function garment(t) {
  if (!(t instanceof Layer)) return undefined;
  const cut = kept('clothes-cut')[t.called],
    S = kept('clothes-hung')[t.called].S[0],
    N = normals(S, cut.I);
  return {
    P: S.map((v, i) => v + (N[i] * cut.thick) / 2),
    N,
    I: cut.I,
    W: cut.W,
    name: t.called,
    cloth: true,
    look: t.look,
    size: 0.012,
    limb: cut.limb,
  };
}
export const stages = {
  async lay() {
    const cloth = (t) => t instanceof Layer || t instanceof Sole || t instanceof Gather,
      list = walk(program).filter(
        ({ thing }) =>
          thing !== skinned &&
          !(thing instanceof Bone) &&
          thing.called !== 'nail' &&
          thing.twin?.called !== 'nail' &&
          !cloth(thing),
      );
    for (const t of things.filter(cloth)) {
      const g = garment(t);
      if (g) made.set(t, g);
    }
    const inPart = new Map();
    for (const { thing, parts } of list)
      if (thing instanceof Solid || thing instanceof Shape)
        for (const p of parts)
          if (p.where) {
            if (!inPart.has(p)) inPart.set(p, []);
            inPart.get(p).push(...thing.points.P);
          }
    for (const { thing, parts } of list) {
      const t = performance.now(),
        name = thing.twin?.called ?? thing.called ?? thing.kind,
        held = loose.findIndex((l) => parts.includes(l));
      let m;
      if (thing.twin) {
        const o = made.get(thing.twin),
          W = { ...o.W, J: o.W.J.map((j) => twinJoint[j]) },
          R = unbend(o.P, o.W, MS),
          I = o.I.slice(),
          S = back(o.N, o.W, MS);
        for (let i = 0; i < R.length; i += 3) {
          R[i] = -R[i];
          S[i] = -S[i];
        }
        for (let q = 0; q < I.length; q += 3) [I[q + 1], I[q + 2]] = [I[q + 2], I[q + 1]];
        m = {
          ...o,
          P: bend(R, W, MS),
          I,
          N: turnedBy(S, W, MS),
          W,
          joint: o.joint === undefined ? undefined : twinJoint[o.joint],
          look: o.look,
          grid: undefined,
        };
      } else if (thing instanceof Sheet) m = sheetPiece(thing);
      else if (thing instanceof Panel || thing instanceof Strap) m = stiffPiece(thing);
      else if (thing instanceof Cover) m = middle(coverPiece(thing));
      else if (thing instanceof Skin && keptSkin(thing)) m = keptSkin(thing);
      else if (thing instanceof Skin) {
        const raw = levelSet(thing.form, 0.008),
          e = even(raw, raw.f, () => 0.019 / FINE, { rounds: 4 }),
          near = rings(e.I, e.P.length / 3),
          W = borrow(e.P, skin.P, new Set(thing.form.bones), near, 3);
        m = { P: bend(e.P, W, MS), I: e.I, W, size: 0.018 };
        if (process.env.KEEP) keep(skinName(thing), m);
      } else if (thing instanceof Solid || thing instanceof Shape) {
        const q = thing.mesh ?? creased(thing.points.P, thing.points.I);
        let M = STILL,
          joint = thing.into ? made.get(thing.into)?.joint : undefined;
        if (thing.from) {
          const o = placeOn(thing.from);
          M = [1, 0, 0, 0, 1, 0, 0, 0, 1, ...o.p];
          joint ??= o.joint;
        }
        if (thing.where?.against) {
          const o = against(thing.where, q.P);
          M = times(o.M, M);
          joint ??= o.joint;
        }
        for (const p of parts.toReversed())
          if (p.where?.against) {
            const o = against(p.where, inPart.get(p));
            M = times(o.M, M);
            if (p.on) o.joint = jointOf(p.on, spot(p.on.from ?? p.on));
            joint ??= o.joint;
            p.stood = o;
          }
        if (!thing.where?.against && thing.on) joint = jointOf(thing.on, [0, 0, 0]);
        m = {
          ...(thing.mesh ? { ...q } : {}),
          P: moved(q.P, M),
          I: q.I,
          N: moved(q.N, [...M.slice(0, 9), 0, 0, 0]),
          W: stiff(q.P.length / 3, joint),
          joint,
        };
      }
      m.N ??= welded(m.P, m.I);
      m.held = held >= 0 ? held : undefined;
      m.name = name;
      m.look ??= thing.look;
      made.set(thing, m);
      note(name, {
        ms: Math.round(performance.now() - t),
        triangles: m.I.length / 3,
        ...(thing.twin ? { twin: true } : {}),
      });
    }
    held([...made]);
    beneath([...made]);
    {
      const cut = kept('clothes-cut');
      for (const [t, m] of made) if (m.cloth) cut[t.called].held = m.W;
      keep('clothes-cut', cut);
    } // under a stiff plate the cloth goes with the plate from now on
    writeFileSync(
      LAID,
      JSON.stringify(
        partsOf.flatMap((p, part) =>
          p.stood?.joint === undefined
            ? []
            : [
                {
                  part,
                  joint: p.stood.joint,
                  rest: twelve(four(times(undoOf(MS[p.stood.joint]), p.stood.M))),
                },
              ],
        ),
      ),
    );
    const all = [...made]
      .filter(([, m]) => !m.cloth)
      .map(([thing, m]) => {
        const R = unbend(m.P, m.W, MS),
          N = back(m.N, m.W, MS);
        for (let i = 0; i < N.length; i += 3) N.set(unit([N[i], N[i + 1], N[i + 2]]), i);
        const c = colours(m.look, R, m);
        return {
          name: m.name,
          held: m.held,
          panel: thing instanceof Panel || thing.twin instanceof Panel,
          outside: m.outside,
          joint: m.joint,
          source:
            thing.twin && m.flat
              ? [...made].filter(([, q]) => !q.cloth).findIndex(([q]) => q === thing.twin)
              : undefined,
          flat: Boolean(m.flat),
          P: R,
          N,
          I: m.I,
          W: m.W,
          S: m.P,
          hung: m.hung,
          NX: m.hung && m.grid?.C,
          C: c.C,
          rough: c.rough,
          metal: c.metal,
          fuzz: c.fuzz,
        };
      });
    // what the hand draws: where its zero is and how it lies while he stands
    const own = loose.map((l) => {
      const parent = [...walk(program)]
        .find(({ parts }) => parts.includes(l))
        .parts.findLast((p) => p.stood);
      return parent.stood;
    });
    keep(`${NAME}-worn`, { all, loose: own });
    note('worn', {
      pieces: all.length,
      triangles: all.reduce((s, m) => s + m.I.length / 3, 0),
      loose: own.map((o) => ({
        at: o.M.slice(9).map((v) => +v.toFixed(4)),
        up: [o.M[1], o.M[4], o.M[7]].map((v) => +v.toFixed(3)),
      })),
    });
  },
  /** Every worn piece with a layout of its own onto one sheet of pictures, darker where it lies near cloth. Goes after `lay` in the same run. */
  async sheet() {
    const { sheetOf } = await import('./sheet.mjs');
    keep(
      `${NAME}-sheet`,
      await sheetOf(
        [...made].filter(([, m]) => !m.cloth),
        MS,
        {
          more: [...made.values()].filter((m) => m.cloth),
          size: Number(process.env.SHEET ?? 1024),
          grid: Number(process.env.GRID ?? 384),
          rays: Number(process.env.RAYS ?? 20),
          note,
        },
      ),
    );
  },
};
