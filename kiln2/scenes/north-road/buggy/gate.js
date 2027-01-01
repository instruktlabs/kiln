import * as T from 'three';

// The two tubes share the frame atlas. Split complete tube
// islands, including the welded collars, without copying triangles twice.
export function sideGate(scene) {
  // Regenerated rigs keep the two authored tubes together in car space.
  const rails = scene.getObjectByName('driver_rails');
  if (rails) {
    const pivot = new T.Vector3(0.556, 0.676, -0.36);
    const v = new T.Vector3(),
      positions = rails.geometry.attributes.position;
    for (let i = 0; i < positions.count; i++) {
      v.fromBufferAttribute(positions, i);
      if (v.y > 0.8) {
        v.y -= 0.116;
        v.z -= 0.019 * (v.z + 0.36);
      }
      v.sub(pivot);
      positions.setXYZ(i, v.x, v.y, v.z);
    }
    positions.needsUpdate = true;
    rails.geometry.computeBoundingBox();
    rails.geometry.computeBoundingSphere();
    rails.name = 'driver_gate';
    rails.position.copy(pivot);
    scene.add(rails);
    return rails;
  }
  const frame = scene.getObjectByName('buggy_frame,'),
    g = frame.geometry,
    pos = g.attributes.position;
  const p = Uint32Array.from({ length: pos.count }, (_, i) => i);
  function root(i) {
    while (i !== p[i]) {
      p[i] = p[p[i]];
      i = p[i];
    }
    return i;
  }
  for (let k = 0; k < g.index.count; k += 3) {
    const r = root(g.index.getX(k));
    p[root(g.index.getX(k + 1))] = r;
    p[root(g.index.getX(k + 2))] = r;
  }
  const bounds = new Map(),
    v = new T.Vector3();
  for (let k = 0; k < p.length; k++) {
    const r = root(k);
    if (!bounds.has(r)) bounds.set(r, new T.Box3());
    bounds.get(r).expandByPoint(v.fromBufferAttribute(pos, k));
  }
  const selected = new Set();
  for (const [i, { min, max }] of bounds) {
    if (
      min.x > 0.53 &&
      max.x < 0.58 &&
      min.z > -0.4 &&
      max.z < 0.53 &&
      max.z > 0.47 &&
      ((min.y > 0.6 && max.y < 0.64) || (min.y > 0.82 && max.y < 0.86))
    )
      selected.add(i);
  }
  if (selected.size !== 4) throw Error('Side rails changed, remap before attaching the driver gate');
  const door = new T.BufferGeometry(),
    moving = [],
    fixed = [],
    remap = new Map();
  for (let k = 0; k < g.index.count; k++) {
    const index = g.index.getX(k);
    if (selected.has(root(index))) {
      if (!remap.has(index)) remap.set(index, remap.size);
      moving.push(remap.get(index));
    } else fixed.push(index);
  }
  g.setIndex(fixed);
  const pivot = new T.Vector3(0.556, 0.676, -0.36);
  for (const [key, a] of Object.entries(g.attributes)) {
    const b = new T.BufferAttribute(new Float32Array(remap.size * a.itemSize), a.itemSize);
    for (const [i, j] of remap) {
      for (let k = 0; k < a.itemSize; k++) b.setComponent(j, k, a.getComponent(i, k));
      if (key === 'position') {
        v.fromBufferAttribute(b, j);
        // Lower the top rail for the armoured elbow and retain the pillar contact.
        if (v.y > 0.8) {
          v.y -= 0.116;
          v.z -= 0.019 * (v.z + 0.36);
        }
        v.sub(pivot);
        b.setXYZ(j, v.x, v.y, v.z);
      }
    }
    door.setAttribute(key, b);
  }
  door.setIndex(moving);
  const gate = new T.Mesh(door, frame.material);
  gate.castShadow = gate.receiveShadow = true;
  gate.name = 'driver_gate';
  gate.position.copy(pivot);
  scene.add(gate);
  return gate;
}
