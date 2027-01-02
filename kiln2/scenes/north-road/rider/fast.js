import * as T from 'three';
import { solver } from '../kernels.js';
import { stitch } from '../stitch.mjs';
import { underSteel } from './garments.js';
import { coatPanels } from './panels.js';
import { fall, panel, tailor } from './yoke.js';

const V = T.Vector3;
const X = 25,
  Y = 31;
function dynamic(original, body) {
  const g = original.geometry.clone();
  g.morphAttributes = {};
  for (const k of ['skinIndex', 'skinWeight', 'tangent']) g.deleteAttribute(k);
  const m = new T.Mesh(g, original.material);
  m.frustumCulled = false;
  m.castShadow = m.receiveShadow = true;
  m.name = original.name + '_live';
  body.add(m);
  original.visible = false;
  g.attributes.position.setUsage(T.DynamicDrawUsage);
  return {
    original,
    m,
    g,
    P: g.attributes.position,
    finish() {
      g.attributes.position.needsUpdate = true;
      g.computeVertexNormals();
    },
  };
}
function link(a, b, r) {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    dz = b.z - a.z;
  return {
    a,
    d: new V(dx, dy, dz),
    r,
    len: dx * dx + dy * dy + dz * dz || 1,
    x: Math.min(a.x, b.x) - r,
    X: Math.max(a.x, b.x) + r,
    y: Math.min(a.y, b.y) - r,
    Y: Math.max(a.y, b.y) + r,
    z: Math.min(a.z, b.z) - r,
    Z: Math.max(a.z, b.z) + r,
  };
}
export async function clothes(body, binding, wasm) {
  const get = (n) => body.getObjectByName(n);
  const cloak = dynamic(get('cloak'), body),
    coat = dynamic(get('coat'), body);
  const { map, nx, ny } = binding ?? stitch(cloak.g.index.array, cloak.P.count);
  const inv = new T.Matrix4(),
    matrix = new T.Matrix4();
  const J = {},
    names = [
      'hips',
      'chest',
      'neck',
      'hook',
      ...['', 'right_'].flatMap((k) =>
        ['upper', 'fore', 'palm', 'thigh', 'shin', 'foot'].map((n) => k + n),
      ),
    ];
  for (const n of names) J[n] = new V();
  const bones = Object.fromEntries(names.map((n) => [n, get(n)]));
  const bind = cloak.original.geometry.attributes.position,
    coarse = [],
    weights = [];
  if (map.length !== bind.count) throw Error('rebuild binding for this cloak');
  const idx = Array(nx * ny).fill(-1);
  map.forEach((k, i) => {
    idx[k] = i;
  });
  for (let y = 0; y < Y; y++)
    for (let x = 0; x < X; x++) {
      const sx = Math.round((x * (nx - 1)) / (X - 1)),
        sy = Math.round((y * (ny - 1)) / (Y - 1));
      let i = idx[sy * nx + sx];
      if (i < 0) {
        let best = Infinity;
        for (let k = 0; k < idx.length; k++)
          if (idx[k] >= 0) {
            const d = (sx - (k % nx)) ** 2 + (sy - Math.floor(k / nx)) ** 2;
            if (d < best) {
              best = d;
              i = idx[k];
            }
          }
      }
      if (i < 0) throw Error('missing cloak sample');
      const rest = panel(x / (X - 1), y / (Y - 1));
      coarse.push({ rest, p: new V(), last: new V(), goal: new V(), u: x / (X - 1), v: y / (Y - 1), i });
    }
  for (const k of map) {
    const u = ((k % nx) * (X - 1)) / (nx - 1),
      v = (Math.floor(k / nx) * (Y - 1)) / (ny - 1),
      x = Math.min(Math.floor(u), X - 2),
      y = Math.min(Math.floor(v), Y - 2);
    weights.push([y * X + x, u - x, v - y]);
  }
  const links = [];
  for (let i = 0; i < coarse.length; i++)
    for (const stride of [1, X, X + 1, X - 1, 2, 2 * X]) {
      const j = i + stride;
      if (j >= coarse.length || Math.abs((j % X) - (i % X)) > 2) continue;
      const a = coarse[i],
        b = coarse[j];
      links.push([a, b, a.rest.distanceTo(b.rest), stride === 1 || stride === X ? 0.48 : 0.18]);
    }
  const detail = weights.map(([j, x, y], i) =>
    panel((map[i] % nx) / (nx - 1), Math.floor(map[i] / nx) / (ny - 1))
      .sub(
        new V()
          .lerpVectors(coarse[j].rest, coarse[j + 1].rest, x)
          .lerp(new V().lerpVectors(coarse[j + X].rest, coarse[j + X + 1].rest, x), y),
      )
      .clampLength(0, 0.03),
  );
  const colliders = [];
  const sleeve = underSteel(body, coat, J, matrix),
    panels = coatPanels(coat, J, body);
  coat.fit = (out) => {
    sleeve(out);
    panels(out);
  };
  cloak.fall = fall(coarse);
  cloak.fit = tailor(body, cloak, map, nx);
  const kernel = await solver(coat, cloak, coarse, links, weights, detail, wasm);
  let lastYaw = 0,
    ready = false,
    acc = 0;
  const lastHips = new V(),
    transport = new V();
  function update(dt, speed, defer = false) {
    inv.copy(body.matrixWorld).invert();
    for (const n of names) J[n].setFromMatrixPosition(bones[n].matrixWorld).applyMatrix4(inv);
    // The integration frame travels with the pelvis. This prevents a retreat
    // or a change of gait from carrying a leg straight through the back panel.
    if (ready) {
      transport.subVectors(J.hips, lastHips);
    }
    lastHips.copy(J.hips);
    colliders.length = 0;
    colliders.push(link(J.hips, J.chest, 0.218), link(J.chest, J.neck, 0.182));
    for (const k of ['', 'right_']) {
      const leg = link(J[k + 'thigh'], J[k + 'shin'], 0.127);

      colliders.push(
        link(J.neck, J[k + 'upper'], 0.133),
        leg,
        link(J[k + 'shin'], J[k + 'foot'], 0.084),
        link(J[k + 'upper'], J[k + 'fore'], 0.135),
        link(J[k + 'fore'], J[k + 'palm'], 0.089),
        link(J[k + 'palm'], J[k + 'palm'], 0.105),
      );
    }
    matrix.multiplyMatrices(inv, bones.hook.matrixWorld);
    colliders.push(link(J.hook, new V(0, -0.8, 0).applyMatrix4(matrix), 0.061));
    acc += Math.min(0.0667, dt);
    let ticks = 0;
    while (acc >= 1 / 60) {
      ticks++;
      acc -= 1 / 60;
    }
    // The solver lives in the actor frame. A pure turn leaves every
    // local joint fixed, so carry the angular velocity into the wind.
    const e = body.matrixWorld.elements,
      yaw = Math.atan2(e[8], e[10]);
    const angle = yaw - lastYaw;
    const turn = ready && dt > 0 && !defer ? Math.atan2(Math.sin(angle), Math.cos(angle)) / dt : 0;
    lastYaw = yaw;
    cloak.fall.tick(dt, speed, turn);
    kernel(dt, speed, J, bones.hips.quaternion, colliders, transport, !ready, ticks, defer);
    ready = true;
  }
  return { update, coat, cloak, coarse };
}
