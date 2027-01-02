import * as T from 'three';
import { buildCollision } from './collision.js';
import { cacheTown } from './shadows.js';

export async function createCastle(ctx) {
  const root = new T.Group();
  root.name = 'Rookhaven';
  const { scene } = ctx.models.get('rookhaven.glb');
  root.add(scene);
  const bridge = scene.getObjectByName('leaf');
  let water;
  scene.traverse((o) => {
    if (!o.isMesh) return;
    if (o.material.name === 'water') water = o.material;
    for (const tex of [o.material.map, o.material.normalMap]) if (tex) tex.anisotropy = 4;
  });
  const iron = new T.MeshStandardMaterial({
    color: 0x453d32,
    metalness: 0.53,
    roughness: 0.59,
  });
  const links = new T.InstancedMesh(new T.TorusGeometry(0.085, 0.025, 4, 8), iron, 190),
    link = new T.Object3D();
  links.frustumCulled = false;
  root.add(links);
  const pin = new T.Mesh(new T.CylinderGeometry(0.125, 0.125, 6.62, 12), iron);
  pin.rotation.z = Math.PI / 2;
  pin.position.set(0, 0, 36);
  root.add(pin);
  function pose(t) {
    const a = t * t * (3 - 2 * t) * Math.PI * 0.475;
    bridge.rotation.x = a;
    let n = 0;
    for (const s of [-1, 1]) {
      const x = 2.5 * s,
        y = 8 * Math.sin(a) + 0.185 * Math.cos(a),
        z = 36 - 8 * Math.cos(a) + 0.185 * Math.sin(a);
      const d = Math.hypot(8.42 - y, 35.9 - z),
        count = Math.ceil(d / 0.176);
      for (let i = 0; i < count; i++) {
        const f = (i + 0.5) / count;
        link.position.set(x, y + (8.42 - y) * f, z + (35.9 - z) * f);
        link.rotation.set(Math.atan2(35.9 - z, 8.42 - y), i % 2 ? 0 : 1.57, 0, 'XYZ');
        link.scale.set(0.86, 1.65, 0.86);
        link.updateMatrix();
        links.setMatrixAt(n++, link.matrix);
      }
    }
    links.count = n;
    links.instanceMatrix.needsUpdate = true;
  }
  pose(0);
  root.traverse((o) => {
    if (o.isMesh) o.castShadow = o.receiveShadow = true;
  });
  const animate = await (await import('./surfaces.js')).surfaces(scene, ctx.comparison);
  ctx.scene.add(root);
  const shadows = cacheTown(ctx, root, bridge, links);
  let t = 0,
    target = 0;
  const open = () => !target && !t;
  const physics = buildCollision(open);
  return {
    ...physics,
    shadows,
    root,
    get bridgeOpen() {
      return open();
    },
    get fraction() {
      return t;
    },
    interact(position) {
      const { x, z } = position;
      if (t !== target || Math.abs(x) > 4 || !((z >= 22 && z <= 25.7) || (z >= 36.3 && z <= 42)))
        return false;
      target = 1 - target;
      return true;
    },
    update(dt, _frame) {
      if (animate) animate(dt);
      else if (water) {
        water.normalMap.offset.x += dt * 0.018;
        water.normalMap.offset.y += dt * 0.011;
      }
      if (t === target) return;
      t = T.MathUtils.clamp(t + ((target ? 1 : -1) * dt) / 3.2, 0, 1);
      pose(t);
      shadows.moveBridge();
    },
  };
}
