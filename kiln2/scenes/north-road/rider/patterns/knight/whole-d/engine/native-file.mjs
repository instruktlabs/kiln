import { sleeves } from './sleeves.mjs';
// The dressed man as one GLB: one skeleton, the skin with its bent shapes, every garment with a shape for each settled pose, all steel as one mesh, the clips, and the head from its own file under the neck.
import '../../../look/page.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import * as THREE from 'three/webgpu';
import { valid } from '../../../look/glb.mjs';
import { apply, STILL, times } from './base.mjs';
import { clockFor } from './clock.mjs';
import { poses, skinIn, unbend, unturn } from './clothe.mjs';
import {
  acts,
  kept,
  loose,
  man,
  note,
  program,
  rigged,
  shapes,
  skin,
  tale,
  targets,
  twinJoint,
  WS,
  when,
} from './dress.mjs';
import { looseAt, takes, undo } from './hold.mjs';
import { animate, join } from './join.mjs';
import { stance as turnTo } from './moves/turns.mjs';
import { write } from './native-rig.mjs';
import { settled } from './press.mjs';
import { bend, stand } from './rig.mjs';
import { oneMesh, press } from './sheet.mjs';
import { turnOf } from './stance.mjs';
import { thin } from './thin.mjs';

const FPS = 30,
  PLATES = 10,
  hips = rigged.main.get(man.hips),
  turned = (M) =>
    new THREE.Quaternion()
      .setFromRotationMatrix(
        new THREE.Matrix4().set(
          M[0],
          M[1],
          M[2],
          0,
          M[3],
          M[4],
          M[5],
          0,
          M[6],
          M[7],
          M[8],
          0,
          0,
          0,
          0,
          1,
        ),
      )
      .normalize();
/** Turns one after the other, each on the side of the last, so that a player goes the short way. */
const evenly = (list) => {
  const last = new THREE.Quaternion();
  return list.flatMap((q) => {
    const p = q.isQuaternion ? q : new THREE.Quaternion(...q);
    if (p.dot(last) < 0) p.set(-p.x, -p.y, -p.z, -p.w);
    last.copy(p);
    return p.toArray();
  });
};
const momentsOf = (act, fps) => {
  const n = Math.round(act.long * fps);
  return Array.from({ length: n + 1 }, (_, i) => (i * act.long) / n);
};
/** How much of each settled pose the cloth shows at a moment: between two of them it goes as far as the body has got on its way from one to the other. */
function sharesOf(act) {
  const own = [
      { k: 0, t: act.from },
      ...act.settle.map((t) => ({ k: poses.findIndex((p) => p.t === t), t })),
    ],
    some = Int32Array.from({ length: 400 }, (_, i) => Math.floor((i * skin.P.length) / 1200)),
    at = (v) => {
      const M = stand(rigged, v),
        X = bend(
          skin.P.filter((_, i) => i % 3 === 0 || true),
          WS,
          M,
        );
      return some.flatMap
        ? Float64Array.from(Array.from(some).flatMap((i) => [X[i * 3], X[i * 3 + 1], X[i * 3 + 2]]))
        : X;
    };
  const X = own.map((o) => at(when(o.t)));
  return (t) => {
    const w = new Array(poses.length).fill(0);
    let i = own.length - 1;
    while (i && t < own[i].t) i--;
    if (i === own.length - 1) {
      w[own[i].k] = 1;
      return w;
    }
    const A = X[i],
      B = X[i + 1],
      Y = at(when(t));
    let up = 0,
      all = 1e-12;
    for (let q = 0; q < A.length; q++) {
      up += (Y[q] - A[q]) * (B[q] - A[q]);
      all += (B[q] - A[q]) ** 2;
    }
    const e = Math.min(1, Math.max(0, up / all));
    w[own[i].k] += 1 - e;
    w[own[i + 1].k] += e;
    return w;
  };
}
const picture = (data, size, color) => {
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
};
const smaller = (d, S, T) => {
  if (S === T) return d;
  const k = S / T,
    o = new Uint8Array(T * T * 4);
  for (let y = 0; y < T; y++)
    for (let x = 0; x < T; x++)
      for (let c = 0; c < 4; c++) {
        let s = 0;
        for (let a = 0; a < k; a++)
          for (let b = 0; b < k; b++) s += d[((y * k + a) * S + x * k + b) * 4 + c];
        o[(y * T + x) * 4 + c] = s / k / k;
      }
  return o;
};
const painted = (name, maps, size, more = {}) => {
  const orm = picture(smaller(maps.orm, maps.size, size), size),
    m = new THREE.MeshStandardMaterial({
      map: picture(smaller(maps.color, maps.size, size), size, true),
      roughnessMap: orm,
      metalnessMap: orm,
      aoMap: orm,
      normalMap: picture(smaller(maps.normal, maps.size, size), size),
      roughness: 1,
      metalness: 1,
      ...more,
    });
  m.name = name;
  return m;
};
const plain = (name, color, more = {}) => {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0, ...more });
  m.name = name;
  return m;
};
const buffer = (A, k, Kind = Float32Array) => new THREE.BufferAttribute(Kind.from(A), k);
/** Plain colours to judge shapes by. */
const CLAY = process.env.CLAY && {
  flesh: '#c99a7c',
  hose: '#6d675c',
  boots: '#4a4038',
  soles: '#2a2520',
  coat: '#b0a27f',
  cloak: '#7a2a28',
  clasps: '#c9a04a',
  cord: '#6a3a1c',
  armour: '#9fb0c0',
};

export async function file(out = 'knight-full.glb') {
  const { all, loose: lie } = kept('knight-worn'),
    root = new THREE.Scene();
  root.name = 'knight';
  const nodes = rigged.joints.map((j) => {
    const b = new THREE.Bone();
    b.name = j.name.replaceAll(' ', '_');
    return b;
  });
  rigged.joints.forEach((j, i) => {
    const p = rigged.joints[j.parent];
    nodes[i].position.set(...(p ? j.at.map((v, k) => v - p.at[k]) : j.at));
    if (p) nodes[j.parent].add(nodes[i]);
  });
  const own = loose.map((_, k) => {
    const b = new THREE.Bone();
    b.name = `held_${k + 1}`;
    b.position.set(...rigged.joints[lie[k].joint].at.map((v, c) => v - rigged.joints[hips].at[c]));
    nodes[hips].add(b);
    return b;
  });
  root.add(nodes[0]);
  nodes[0].updateMatrixWorld(true);
  const bones = new THREE.Skeleton([...nodes, ...own]),
    meshes = [],
    facts = {},
    hanging = [];
  const add = (name, geo, mat) => {
    const { skinIndex: j, skinWeight: w } = geo.attributes;
    for (let i = 0; i < w.array.length; i++) if (!w.array[i]) j.array[i] = 0;
    const m = new THREE.SkinnedMesh(geo, mat);
    m.name = name;
    root.add(m);
    m.bind(bones, new THREE.Matrix4());
    meshes.push(m);
    facts[name] = geo.index.count / 3;
    return m;
  };
  const shapesOn = (m, list) => {
    m.geometry.morphTargetsRelative = true;
    m.geometry.morphAttributes.position = list.map(({ name, P }) =>
      Object.assign(buffer(P, 3), { name }),
    );
    m.geometry.morphAttributes.normal = list.map(({ name, N }) => Object.assign(buffer(N, 3), { name }));
    m.morphTargetDictionary = Object.fromEntries(list.map((t, i) => [t.name, i]));
    m.morphTargetInfluences = list.map(() => 0);
  };
  {
    // the skin, twice: as it was made, and seen in the mirror
    const pieces = kept('bare-pieces'),
      old = JSON.parse(readFileSync(new URL('../out/bare-joints.json', import.meta.url), 'utf8')).map(
        (n) => nodes.findIndex((b) => b.name === n),
      ),
      P = [],
      N = [],
      U = [],
      T = [],
      J = [],
      V = [],
      I = [],
      under = [],
      from = [],
      wrist = rigged.joints[rigged.main.get(man.left.hand.palm)].at[0],
      shows = (c) => Math.abs(c[0]) > wrist - 0.06 || (c[1] > 1.455 && Math.abs(c[0]) < 0.1); // hands and neck; the rest of him is under cloth in every pose
    for (const p of pieces)
      for (const s of [1, -1]) {
        const isSkin = p.kind === 'skin',
          id = new Map(),
          put = (i) => {
            if (id.has(i)) return id.get(i);
            const n = P.length / 3;
            id.set(i, n);
            P.push(s * p.P[i * 3], p.P[i * 3 + 1], p.P[i * 3 + 2]);
            N.push(s * p.N[i * 3], p.N[i * 3 + 1], p.N[i * 3 + 2]);
            U.push(p.uv[i * 2], p.uv[i * 2 + 1]);
            T.push(s * p.T[i * 4], p.T[i * 4 + 1], p.T[i * 4 + 2], s * p.T[i * 4 + 3]);
            const o = isSkin ? (s > 0 ? p.from[i] : skin.twin[p.from[i]]) : p.from[i],
              w = isSkin ? WS : p.W;
            from.push(isSkin ? o : -1);
            for (let k = 0; k < 4; k++) {
              const j = isSkin ? w.J[o * 4 + k] : old[w.J[o * 4 + k]];
              J.push(isSkin || s > 0 ? j : twinJoint[j]);
              V.push(w.V[o * 4 + k]);
            }
            return n;
          };
        for (let t = 0; t < p.I.length; t += 3) {
          const v = [p.I[t], p.I[t + (s > 0 ? 1 : 2)], p.I[t + (s > 0 ? 2 : 1)]];
          const at = v.map(put);
          (shows([0, 1, 2].map((c) => at.reduce((q, i) => q + P[i * 3 + c] / 3, 0))) ? I : under).push(
            ...at,
          );
        }
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', buffer(P, 3));
    g.setAttribute('normal', buffer(N, 3));
    g.setAttribute('uv', buffer(U, 2));
    g.setAttribute('tangent', buffer(T, 4));
    g.setAttribute('skinIndex', buffer(J, 4, Uint16Array));
    g.setAttribute('skinWeight', buffer(V, 4));
    g.setIndex(I);
    const body = add(
      'flesh',
      g,
      CLAY ? plain('skin', CLAY.flesh) : painted('skin of the body', skinMaps(), 1024),
    );
    shapesOn(
      body,
      targets.map((t) => {
        const P2 = new Float32Array(P.length),
          N2 = new Float32Array(P.length),
          D = shapes[t.name];
        from.forEach((v, i) => {
          if (v >= 0 && Math.hypot(D.P[v * 3], D.P[v * 3 + 1], D.P[v * 3 + 2]) > 5e-5)
            for (let c = 0; c < 3; c++) {
              P2[i * 3 + c] = D.P[v * 3 + c];
              N2[i * 3 + c] = D.N[v * 3 + c];
            }
        });
        return { name: t.name, P: P2, N: N2 };
      }),
    );
    body.userData.flesh = true;
    const g2 = g.clone();
    g2.setIndex(under);
    const rest = add('flesh under cloth', g2, body.material);
    rest.geometry.morphTargetsRelative = true;
    rest.morphTargetDictionary = { ...body.morphTargetDictionary };
    rest.morphTargetInfluences = body.morphTargetInfluences.slice();
    rest.userData.flesh = true;
  }
  {
    // every garment, with a shape for each settled pose
    const list = kept('clothes-solid'),
      M = poses.map((p) => skinIn(p.v).M),
      cloth = CLAY
        ? undefined
        : painted('cloth and leather', kept('clothes-maps'), 2048, { side: THREE.DoubleSide });
    for (const g of list) {
      const geo = new THREE.BufferGeometry(),
        P0 = unbend(g.P[0], g.W, M[0]),
        N0 = unturn(g.N[0], g.W, M[0]),
        T0 = unturn(
          Float64Array.from({ length: P0.length }, (_, i) => g.T[((i / 3) | 0) * 4 + (i % 3)]),
          g.W,
          M[0],
        ),
        n = P0.length / 3,
        T = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) {
        for (const A of [N0, T0])
          if (!(Math.abs(Math.hypot(A[i * 3], A[i * 3 + 1], A[i * 3 + 2]) - 1) < 1e-3))
            A.set([1, 0, 0], i * 3);
        T.set([T0[i * 3], T0[i * 3 + 1], T0[i * 3 + 2], g.T[i * 4 + 3] < 0 ? -1 : 1], i * 4);
      }
      geo.setAttribute('position', buffer(P0, 3));
      geo.setAttribute('normal', buffer(N0, 3));
      geo.setAttribute('tangent', buffer(T, 4));
      geo.setAttribute('uv', buffer(g.uv, 2));
      geo.setAttribute('skinIndex', buffer(g.W.J, 4, Uint16Array));
      geo.setAttribute('skinWeight', buffer(g.W.V, 4));
      geo.setIndex(Array.from(g.I));
      const mesh = add(
        g.name,
        geo,
        cloth ?? plain(g.name, CLAY[g.name] ?? '#999999', { side: THREE.DoubleSide }),
      );
      if (g.bent) {
        shapesOn(
          mesh,
          poses.slice(1).map((_p, k) => {
            const Q = unbend(g.P[k + 1], g.W, M[k + 1]),
              R = unturn(g.N[k + 1], g.W, M[k + 1]),
              a = new Float32Array(n * 3),
              b = new Float32Array(n * 3);
            for (let i = 0; i < n; i++)
              if (
                Math.hypot(
                  Q[i * 3] - P0[i * 3],
                  Q[i * 3 + 1] - P0[i * 3 + 1],
                  Q[i * 3 + 2] - P0[i * 3 + 2],
                ) > 2e-4
              )
                for (let c = 0; c < 3; c++) {
                  a[i * 3 + c] = Q[i * 3 + c] - P0[i * 3 + c];
                  b[i * 3 + c] = R[i * 3 + c] - N0[i * 3 + c];
                }
            return { name: `pose_${k + 1}`, P: a, N: b };
          }),
        );
        hanging.push(mesh);
      }
      if (g.name === 'coat') sleeves(mesh, g.from, kept('clothes-cut').coat, kept('clothes-hung').coat);
    }
  }
  {
    // all steel and leather on one sheet
    const baked = CLAY ? undefined : kept('knight-sheet'),
      q = new THREE.BufferGeometry(),
      set = (o, color) => {
        q.setAttribute('position', buffer(o.P, 3));
        q.setAttribute('normal', buffer(o.N, 3));
        if (color) q.setAttribute('color', buffer(o.C, 3));
        else {
          q.setAttribute('uv', buffer(o.U, 2));
          q.setAttribute('tangent', buffer(o.T, 4));
        }
        q.setAttribute('skinIndex', buffer(o.J, 4, Uint16Array));
        q.setAttribute('skinWeight', buffer(o.V, 4));
        q.setIndex(o.I);
      };
    if (baked) {
      const o = oneMesh(all, baked, (k) => nodes.length + k),
        by = {};
      set(o);
      for (const p of o.parts) by[p.name] = (by[p.name] ?? 0) + p.triangles;
      add('armour', q, painted('armour', baked.maps, baked.maps.size));
      facts.armour = { all: facts.armour, ...by };
      writeFileSync(new URL('../out/armour-parts.json', import.meta.url), JSON.stringify(o.parts));
    } else {
      const o = { P: [], N: [], C: [], J: [], V: [], I: [] };
      for (const m of all) {
        const first = o.P.length / 3;
        for (const v of m.P) o.P.push(v);
        for (const v of m.N) o.N.push(v);
        for (const v of m.C) o.C.push(v);
        for (let i = 0; i < m.W.J.length; i++) {
          o.J.push(m.held === undefined ? m.W.J[i] : i % 4 ? 0 : nodes.length + m.held);
          o.V.push(m.W.V[i]);
        }
        for (const v of m.I) o.I.push(v + first);
      }
      set(o, true);
      add('armour', q, plain('armour', '#ffffff', { vertexColors: true }));
    }
  }
  // the clips. He stands on the soles of his boots, all the time at the same height
  const M0 = stand(rigged, when(0)),
    sole = kept('clothes-solid').find((g) => g.name === 'soles'),
    up = -Math.min(...sole.P[0].filter((_, i) => i % 3 === 1)),
    took = takes(lie),
    clips = [],
    base = rigged.joints[0].at,
    worst = [];
  for (const act of acts) {
    const ts = momentsOf(act, FPS),
      F = ts.map((t) => {
        const v = when(act.from + t);
        return { t: act.from + t, v, M: stand(rigged, v) };
      }),
      tracks = [];
    tracks.push(
      new THREE.VectorKeyframeTrack(
        `${nodes[0].uuid}.position`,
        ts,
        F.flatMap((f) => {
          const p = apply(f.M[0], base);
          return [p[0], p[1] + up, p[2]];
        }),
      ),
    );
    rigged.joints.forEach((j, i) => {
      if (i && !j.moves.length) return;
      const Q = F.map((f) => turnOf(j, f.v));
      if (!i || act !== acts[0] || Q.some((q) => Math.abs(q[3]) < 1 - 1e-9))
        if (Q.some((q) => Math.abs(q[3]) < 1 - 1e-9))
          tracks.push(new THREE.QuaternionKeyframeTrack(`${nodes[i].uuid}.quaternion`, ts, evenly(Q)));
    });
    // plates that give way
    const tp = momentsOf(act, PLATES),
      FP = tp.map((t) => {
        const v = when(act.from + t);
        return { t: act.from + t, v, M: stand(rigged, v) };
      }),
      before = FP.map((f) => f.M.slice()),
      gone = settled(all, FP);
    worst.push(...gone.worst.map((w) => ({ ...w, clip: act.name })));
    for (const [j, X] of gone.moves) {
      if (!X.some((x) => x.some((q, i) => Math.abs(q - STILL[i]) > 1e-5))) continue;
      const at = rigged.joints[j].at,
        pos = [],
        rot = [],
        p0 = nodes[j].position.toArray();
      X.forEach((x, i) => {
        const B = before[i][rigged.joints[j].parent],
          L = times(undo(B), times(x, B));
        rot.push(turned(L));
        pos.push(...apply(L, at).map((v, c) => v - at[c] + p0[c]));
      });
      tracks.push(
        new THREE.VectorKeyframeTrack(`${nodes[j].uuid}.position`, tp, pos),
        new THREE.QuaternionKeyframeTrack(`${nodes[j].uuid}.quaternion`, tp, evenly(rot)),
      );
    }
    own.forEach((b, k) => {
      const at = rigged.joints[lie[k].joint].at,
        L = F.map((f) => times(undo(f.M[hips]), looseAt(took[k], f.t, f.M, act.from)));
      tracks.push(
        new THREE.VectorKeyframeTrack(
          `${b.uuid}.position`,
          ts,
          L.flatMap((m) => apply(m, at).map((v, c) => v - rigged.joints[hips].at[c])),
        ),
        new THREE.QuaternionKeyframeTrack(`${b.uuid}.quaternion`, ts, evenly(L.map(turned))),
      );
    });
    const cloth = sharesOf(act);
    for (const body of meshes.filter((m) => m.userData.flesh))
      tracks.push(
        new THREE.NumberKeyframeTrack(
          `${body.uuid}.morphTargetInfluences`,
          ts,
          F.flatMap((f) => targets.map((t) => t.by(f.v))),
        ),
      );
    const W = F.map((f) => cloth(f.t).slice(1));
    for (const m of hanging)
      tracks.push(new THREE.NumberKeyframeTrack(`${m.uuid}.morphTargetInfluences`, ts, W.flat()));
    const clock = clockFor(act, rigged.joints, when, FPS);
    act.clock = clock;
    for (const track of tracks) track.times = track.times.map(clock.map);
    clips.push(new THREE.AnimationClip(act.name, clock.length, tracks));
  }
  for (const m of meshes) m.userData = {};
  worst.sort((a, b) => b.mm - a.mm);
  note('plates', {
    'still pressing': worst
      .slice(0, 8)
      .map((w) => `${w.mm} mm ${w.what} into ${w.into} at ${w.clip} ${w.t}`),
  });
  writeFileSync(
    new URL('../out/clocks.json', import.meta.url),
    JSON.stringify(Object.fromEntries(acts.map((a) => [a.name, a.clock]))),
  );
  let bytes = thin(await write(root, clips));
  const neck = rigged.main.get(man.neck),
    N0 = rigged.joints[neck].at,
    h = program.head;
  if (h && !process.env.BARE)
    bytes = join(
      bytes,
      new Uint8Array(readFileSync(new URL(h.file, new URL('../knight/', import.meta.url)))),
      { under: nodes[neck].name, name: 'head', at: [0 - N0[0], h.eyes - N0[1], h.front - N0[2]] },
    );
  if (h && !process.env.BARE) bytes = animate(bytes, face(h, neck));
  if (!CLAY)
    bytes = await press(bytes, {
      armour: { color: 92, orm: 92, normal: 95 },
      'cloth and leather': { color: 92, orm: 90, normal: 94 },
      'skin of the body': { color: 92, orm: 90, normal: 94 },
    });
  writeFileSync(new URL(`../out/${out}`, import.meta.url), bytes);
  note('file', {
    MB: +(bytes.length / 1e6).toFixed(1),
    ...facts,
    'soles lift him by mm': +(1000 * up).toFixed(1),
    check: await valid(bytes),
  });
  void M0;
}
/** The neck turns half of the way to what he looks at, the eyes do the rest; and now and then he blinks. The head says in `lids` which of its parts have the shape for it. */
function face(h, neck) {
  const o = [];
  for (const act of acts) {
    const ts = momentsOf(act, 15);
    for (const [name, x] of h.balls) {
      const at = [x, h.eyes, h.front + h.deep];
      o.push({
        clip: act.name,
        node: name,
        path: 'rotation',
        times: ts.map(act.clock.map),
        values: evenly(
          ts.map((t) => {
            const M = stand(rigged, when(act.from + t))[neck],
              eye = apply(M, at),
              aim = act.plan.value(tale.man.neck, t),
              d = [0, 1, 2].map((c) => aim[c] - eye[c]),
              l = [0, 1, 2].map((c) => M[c] * d[0] + M[3 + c] * d[1] + M[6 + c] * d[2]),
              cap = (v, m) => Math.min(m, Math.max(-m, v));
            return turnTo(
              cap((Math.atan2(l[0], l[2]) * 180) / Math.PI, 28),
              cap((-Math.atan2(l[1], Math.hypot(l[0], l[2])) * 180) / Math.PI, 20),
            );
          }),
        ),
      });
    }
    const shut = h.blinks[act.name] ?? [],
      tb = [
        ...new Set([0, 0.01, act.long, ...shut.flatMap((t) => [t - 0.07, t, t + 0.05, t + 0.17])]),
      ].sort((a, b) => a - b),
      on = tb.map((t) => (shut.some((s) => t > s - 0.001 && t < s + 0.051) ? 1 : 0));
    for (const [name, n] of h.lids)
      o.push({
        clip: act.name,
        node: name,
        path: 'weights',
        times: tb.map(act.clock.map),
        values: on.flatMap((v) => Array.from({ length: n }, (_, k) => (k ? 0 : v || h.calm || 0))),
      });
  }
  return o;
}
/** The pictures of the skin, with its colour brought to that of the face: `tint` in knight/head.js, one factor for each of red, green and blue in linear light. */
function skinMaps() {
  const maps = kept('bare-maps'),
    tint = program.head?.tint;
  if (!tint) return maps;
  const back = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055),
    to = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4),
    table = tint.map((k) =>
      Uint8Array.from({ length: 256 }, (_, i) =>
        Math.round(255 * Math.min(1, back(Math.min(1, to(i / 255) * k)))),
      ),
    );
  const color = Uint8Array.from(maps.color, (v, i) => (i % 4 === 3 ? v : table[i % 4][v]));
  return { ...maps, color };
}
