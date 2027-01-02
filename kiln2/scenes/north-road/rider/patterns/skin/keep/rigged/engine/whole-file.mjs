// The whole body into one GLB: one skeleton, one skin with its nails, bent shapes that only store the points they move, one clip, one sheet of pictures.
import '../../../look/page.mjs';
import { writeFileSync } from 'node:fs';
import * as THREE from 'three/webgpu';
import { read, valid, write } from '../../../look/glb.mjs';
import { bend, stand } from './rig.mjs';
import { thin } from './thin.mjs';
import { clip, kept, rigged, shaped, targets, twinJoint, when } from './whole.mjs';

const quat = (axis, degrees) =>
  new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(...axis).normalize(),
    (degrees * Math.PI) / 180,
  );
const turnOf = (joint, v) => {
  const q = new THREE.Quaternion();
  for (const m of joint.moves) {
    const a = (v.get(m) ?? 0) * joint.share;
    if (a) q.multiply(quat(m.about, a));
  }
  return q;
};
export async function file(out) {
  const maps = kept('maps'),
    pieces = kept('pieces'),
    shapes = kept('shapes'),
    mesh = kept('mesh'),
    W = kept('weights'),
    root = new THREE.Scene();
  root.name = 'body';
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
  nodes[0].updateMatrixWorld(true);
  root.add(nodes[0]);
  const bones = new THREE.Skeleton(nodes);
  const picture = (data, color) => {
    const t = new THREE.DataTexture(
      data,
      maps.size,
      maps.size,
      THREE.RGBAFormat,
      THREE.UnsignedByteType,
    );
    t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.needsUpdate = true;
    return t;
  };
  const orm = picture(maps.orm),
    m = new THREE.MeshStandardMaterial({
      map: picture(maps.color, true),
      roughnessMap: orm,
      metalnessMap: orm,
      aoMap: orm,
      normalMap: picture(maps.normal),
      roughness: 1,
      metalness: 1,
    });
  m.name = 'skin';
  // every piece twice: as it was made, and seen in the mirror
  const P = [],
    N = [],
    U = [],
    T = [],
    J = [],
    V = [],
    I = [],
    own = [];
  for (const p of pieces)
    for (const s of [1, -1]) {
      const first = P.length / 3,
        skin = p.kind === 'skin';
      for (let i = 0; i < p.P.length / 3; i++) {
        P.push(s * p.P[i * 3], p.P[i * 3 + 1], p.P[i * 3 + 2]);
        N.push(s * p.N[i * 3], p.N[i * 3 + 1], p.N[i * 3 + 2]);
        U.push(p.uv[i * 2], p.uv[i * 2 + 1]);
        T.push(s * p.T[i * 4], p.T[i * 4 + 1], p.T[i * 4 + 2], s * p.T[i * 4 + 3]);
        const o = skin ? (s > 0 ? p.from[i] : mesh.twin[p.from[i]]) : p.from[i],
          w = skin ? W : p.W;
        own.push(skin ? o : -1);
        for (let k = 0; k < 4; k++) {
          const j = w.J[o * 4 + k];
          J.push(skin || s > 0 ? j : twinJoint[j]);
          V.push(w.V[o * 4 + k]);
        }
      }
      for (let t = 0; t < p.I.length; t += 3)
        I.push(first + p.I[t], first + p.I[t + (s > 0 ? 1 : 2)], first + p.I[t + (s > 0 ? 2 : 1)]);
    }
  const g = new THREE.BufferGeometry(),
    put = (key, A, size, Kind = Float32Array) =>
      g.setAttribute(key, new THREE.BufferAttribute(Kind.from(A), size));
  put('position', P, 3);
  put('normal', N, 3);
  put('uv', U, 2);
  put('tangent', T, 4);
  put('skinIndex', J, 4, Uint16Array);
  put('skinWeight', V, 4);
  g.setIndex(I);
  if (targets.length) g.morphTargetsRelative = true;
  if (targets.length)
    for (const k of ['P', 'N'])
      g.morphAttributes[k === 'P' ? 'position' : 'normal'] = targets.map((t) => {
        const o = new Float32Array(P.length),
          D = shapes[t.name][k],
          moved = shapes[t.name].P;
        own.forEach((v, i) => {
          if (v >= 0 && Math.hypot(moved[v * 3], moved[v * 3 + 1], moved[v * 3 + 2]) > 5e-5)
            for (let c = 0; c < 3; c++) o[i * 3 + c] = D[v * 3 + c];
        });
        const b = new THREE.BufferAttribute(o, 3);
        b.name = t.name;
        return b;
      });
  const body = new THREE.SkinnedMesh(g, m);
  body.name = 'flesh';
  body.userData.targets = targets.map((t) => t.name);
  root.add(body);
  body.bind(bones, new THREE.Matrix4());
  if (targets.length)
    body.morphTargetDictionary = Object.fromEntries(targets.map((t, i) => [t.name, i]));
  if (targets.length) body.morphTargetInfluences = targets.map(() => 0);
  // the clip, 12 times a second. He stands on whatever is lowest.
  const end = clip.rows.at(-1)[0],
    times = Array.from({ length: Math.round(end * 12) + 1 }, (_, i) => i / 12),
    vs = times.map((t) => when(t)),
    tracks = [],
    base = rigged.joints[0].at;
  const low = vs.map((v) => {
    const X = bend(shaped(mesh.P, shapes, v), W, stand(rigged, v));
    let y = 1e9;
    for (let i = 1; i < X.length; i += 3) y = Math.min(y, X[i]);
    return y;
  });
  tracks.push(
    new THREE.VectorKeyframeTrack(
      `${nodes[0].uuid}.position`,
      times,
      low.flatMap((y) => [base[0], base[1] - y, base[2]]),
    ),
  );
  rigged.joints.forEach((j, i) => {
    if (!j.moves.length || !vs.some((v) => j.moves.some((q) => v.get(q)))) return;
    tracks.push(
      new THREE.QuaternionKeyframeTrack(
        `${nodes[i].uuid}.quaternion`,
        times,
        vs.flatMap((v) => turnOf(j, v).toArray()),
      ),
    );
  });
  if (targets.length)
    tracks.push(
      new THREE.NumberKeyframeTrack(
        `${body.uuid}.morphTargetInfluences`,
        times,
        vs.flatMap((v) => targets.map((t) => t.by(v))),
      ),
    );
  const made = await write(root, [
      new THREE.AnimationClip(clip.name.replaceAll(/[^a-z ]/g, ''), end, tracks),
    ]),
    bytes = thin(made);
  writeFileSync(new URL(`../out/${out}`, import.meta.url), bytes);
  const r = await read(bytes);
  let triangles = 0,
    points = 0;
  r.scene.traverse((q) => {
    if (q.isMesh) {
      triangles += q.geometry.index.count / 3;
      points += q.geometry.attributes.position.count;
    }
  });
  console.log(
    'file',
    JSON.stringify({
      MB: +(bytes.length / 1e6).toFixed(2),
      'before thinning': +(made.length / 1e6).toFixed(2),
      check: await valid(bytes),
      triangles,
      points,
      joints: nodes.length,
      targets: targets.map((t) => t.name),
      clips: r.animations.map((c) => `${c.name} ${c.duration} s`).join(),
    }),
  );
}
