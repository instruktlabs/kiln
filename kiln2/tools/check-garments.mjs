import { readFileSync as read } from 'node:fs';
import { join } from 'node:path';
import { MeshoptDecoder } from 'meshoptimizer';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshBVH } from 'three-mesh-bvh';
import { clothes } from '../scenes/north-road/fast.js';
import { footing } from '../scenes/north-road/feet.js';
import { carrier } from '../scenes/north-road/garments.js';

globalThis.self = globalThis;
globalThis.createImageBitmap = async () => ({ width: 1, height: 1, close() {} });
const dir = process.argv[2] || '.kiln/site/north-road';
const { scene: body, animations } = await new GLTFLoader()
  .setMeshoptDecoder(MeshoptDecoder)
  .parseAsync(Uint8Array.from(read(join(dir, 'web/knight-full.glb'))).buffer, '');
const get = (n) => body.getObjectByName(n),
  hips = get('hips'),
  cloth = await clothes(body, null, read(join(dir, 'pose.wasm'))),
  coat = cloth.coat.m,
  cape = cloth.cloak.m;
const fit = carrier(body),
  feet = footing(body),
  mixer = new T.AnimationMixer(body);
function collider(m) {
  const g = m.geometry;
  g.boundsTree = new MeshBVH(g, { indirect: true });
  return m;
}
const skin = get('flesh'),
  attr = skin.geometry.attributes,
  armIndex = [],
  armIds = new Set();
for (let j = 0; j < skin.geometry.index.count; j += 3) {
  const tri = Array.from(skin.geometry.index.array.slice(j, j + 3));
  if (
    tri.some((i) =>
      /upper|fore|palm|index|little|middle|ring|thumb/.test(
        skin.skeleton.bones[attr.skinIndex.getX(i)].name,
      ),
    )
  ) {
    armIndex.push(...tri);
    for (const id of tri) armIds.add(id);
  }
}
const arms = new T.Mesh(
  new T.BufferGeometry().setAttribute('position', attr.position.clone()).setIndex(armIndex),
);
const pieces = [];
body.traverse((m) => {
  if (
    m.isMesh &&
    (m.parent.name === 'chest' ||
      /^(right|left)_(pauldron|edge|lame|lip|strap)/.test(m.name) ||
      /^(right_)?(upper|fore)$/.test(m.parent.name))
  )
    pieces.push(collider(m));
});
const hose = ['left_hose', 'right_hose'].map((n) => collider(get(n)));
for (const m of [cape, coat, arms]) collider(m);
const temp = new T.Vector3(),
  mat = new T.Matrix4();
function refresh(m) {
  m.geometry.boundsTree.refit();
  m.geometry.computeBoundingBox();
}
const details = {},
  first = {},
  counts = [0, 0, 0, 0],
  names = ['hem', 'steel', 'arm', 'coat'];
let curr = '',
  frame = 0;
function hits(a, b, k) {
  const f = a.geometry.boundsTree,
    g = b.geometry.boundsTree;
  mat.copy(a.matrixWorld).invert().multiply(b.matrixWorld);
  return f.bvhcast(g, mat, {
    intersectsTriangles(t, u) {
      if (!t.intersectsTriangle(u)) return false;
      const key = names[k] + '_' + b.name;
      details[key] = (details[key] || 0) + 1;
      if (!first[key])
        first[key] = [
          curr,
          frame,
          ...t
            .getMidpoint(temp)
            .sub(hips.position)
            .toArray()
            .map((v) => +v.toFixed(3)),
        ];
      return true;
    },
  });
}
if (!armIds.size || !pieces.length) throw Error('Missing arm or plate geometry');
// Production clip clocks, at 30 Hz including the terminal pose where present.
const frameCounts = {
  stand: 121,
  'to arms': 108,
  walk: 32,
  run: 24,
  guard: 97,
  'walk armed': 32,
  'run armed': 24,
  cut: 45,
  slash: 38,
  sheathe: 88,
};
let total = 0;
for (const [name, n] of Object.entries(frameCounts)) {
  const c = animations.find((x) => x.name === name);
  curr = name;
  const act = mixer.clipAction(c),
    local = [0, 0, 0, 0];
  const speed = name.startsWith('walk') ? 1.35 : name.startsWith('run') ? 2.97 : 0;
  for (frame = 0; frame < n; frame++) {
    const t = Math.min(frame / 30, c.duration - 0.000001);
    feet.reset();
    mixer.stopAllAction();
    act.reset().setLoop(T.LoopOnce, 1);
    act.clampWhenFinished = true;
    act.play();
    act.time = t;
    mixer.update(0);
    if (speed) hips.position.z -= ((speed > 2 ? 2.31 : 1.431) * t) / c.duration;
    body.updateMatrixWorld(true);
    fit(name, t);
    feet.fix(1 / 30);
    cloth.update(1 / 30, speed);
    for (const id of armIds) {
      skin.getVertexPosition(id, temp);
      arms.geometry.attributes.position.setXYZ(id, temp.x, temp.y, temp.z);
    }
    for (const m of [cape, coat, arms]) refresh(m);
    const sample = [
      hose.map((h) => hits(coat, h, 0)).some(Boolean),
      pieces.map((m) => hits(cape, m, 1)).some(Boolean),
      hits(cape, arms, 2),
      hits(cape, coat, 3),
    ];
    sample.forEach((hit, i) => {
      if (hit) {
        local[i]++;
        counts[i]++;
      }
    });
    total++;
  }
  console.log(name, n, local);
}
console.log({ total, counts, details, first });
if (counts.some(Boolean)) process.exitCode = 1;
