import * as T from 'three';
// Select actual tread and panel vertices in the bind pose. Flecks remember
// their local coordinates so they stay on the same lugs, even in a jump.
export function mudKit(scene) {
  let seed = 37219;
  function random() {
    seed = (seed * 48271) % 2147483647;
    return seed / 2147483647;
  }
  const patches = [];
  const v = new T.Vector3(),
    n = v.clone(),
    q = new T.Quaternion(),
    axis = new T.Vector3(0, 1, 0);
  const rows = ['front_right', 'front_left', 'rear_right', 'rear_left'];
  function attach(m, wheel, attempts, pick) {
    const { position, normal } = m.geometry.attributes;
    for (let j = 0; j < attempts; j++) {
      const index = Math.floor(random() * position.count);
      v.fromBufferAttribute(position, index);
      n.fromBufferAttribute(normal, index).normalize();
      const zone = pick(v, n, wheel);
      if (zone === null) continue;
      q.setFromUnitVectors(axis, n);
      const radius = 0.003 + random() ** 3 * 0.018;
      const size = new T.Vector3(radius, 0.001 + radius * 0.16, radius * (0.76 + random() * 0.78));
      const matrix = new T.Matrix4().compose(v.clone().addScaledVector(n, 0.00065), q, size);
      const color = new T.Color(0x47301c).multiplyScalar(0.52 + random() * 0.9);
      patches.push({
        id: zone,
        matrix,
        color,
        threshold: random(),
        anchor: wheel === null ? null : m.parent,
      });
    }
  }
  rows.forEach((tag, j) => {
    attach(scene.getObjectByName(`one_${tag}_wheels`), j, 440, (p, _n, i) =>
      Math.hypot(p.y, p.z) > 0.244 ? i : null,
    );
  });
  attach(scene.getObjectByName('buggy_coated'), null, 830, (p, _n) =>
    Math.abs(p.x) < 0.28 || p.y > 0.82 ? null : p.x > 0 ? 0 : 1,
  );
  attach(scene.getObjectByName('buggy_frame,'), null, 1720, (p, _n) =>
    p.y > 0.57 || Math.abs(p.x) < 0.22 ? null : (p.x > 0 ? 0 : 1) + (p.z < 0 ? 2 : 0),
  );
  const flecks = new T.InstancedMesh(
    new T.IcosahedronGeometry(1, 0),
    new T.MeshStandardMaterial({ roughness: 0.59 }),
    patches.length,
  );
  flecks.name = 'wheel_spray';
  flecks.frustumCulled = false;
  flecks.receiveShadow = true;
  flecks.instanceMatrix.setUsage(T.DynamicDrawUsage);
  flecks.count = 0;
  flecks.visible = false;
  scene.add(flecks);
  const level = [0, 0, 0, 0],
    inverse = new T.Matrix4(),
    matrix = new T.Matrix4();
  const transforms = rows.map(() => new T.Matrix4());
  function update(dt, wheels, speed) {
    for (const [i, w] of wheels.entries()) {
      const wet = w.surface === 'mud' && w.load > 0.05;
      level[i] = T.MathUtils.clamp(level[i] + (wet ? 0.135 : -0.0014) * Math.abs(speed) * dt, 0, 1);
    }
    if (!level.some((x) => x > 0)) {
      flecks.visible = false;
      flecks.count = 0;
      return;
    }
    inverse.copy(scene.matrixWorld).invert();
    for (let i = 0; i < 4; i++)
      transforms[i].multiplyMatrices(inverse, scene.getObjectByName(`one_${rows[i]}`).matrixWorld);
    let count = 0;
    for (const a of patches) {
      if (a.threshold >= level[a.id]) continue;
      flecks.setMatrixAt(
        count,
        a.anchor ? matrix.multiplyMatrices(transforms[a.id], a.matrix) : a.matrix,
      );
      flecks.setColorAt(count++, a.color);
    }
    flecks.count = count;
    flecks.visible = count > 0;
    flecks.instanceMatrix.needsUpdate = true;
    if (count) flecks.instanceColor.needsUpdate = true;
  }
  return { flecks, update, level };
}
