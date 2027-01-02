import { comb } from '../../examples/portraits/finish.mjs';
import { bind, shape } from '../../examples/zombies/body.js';
import { cut } from '../../examples/zombies/builds.js';
import { bake, frames, travels } from '../../examples/zombies/walk.js';

// Offsets are float counts. Movement follows all three sets of geometry.
export function makeRig(meshes) {
  const { table } = bake();
  const lod = [],
    data = [];
  for (let level = 0; level < 3; level++) {
    const g = shape(level);
    if (meshes) {
      const mesh = meshes[level];
      if (meshes.length !== 3 || !mesh) throw Error(`Missing Kiln crowd level ${level}`);
      if (
        mesh.indices.length !== g.triangles.length ||
        mesh.indices.some((v, i) => v !== g.triangles[i])
      )
        throw Error(`Crowd triangle correspondence changed at level ${level}`);
      if (
        mesh.positions.length !== g.positions.length ||
        mesh.normals.length !== g.normals.length ||
        mesh.positions.some((v, i) => v !== Math.fround(g.positions[i]))
      )
        throw Error(`Crowd vertices no longer match the skin at level ${level}`);
      g.positions = mesh.positions.slice();
      g.normals = mesh.normals.slice();
      g.triangles = mesh.indices.slice();
    }
    const row = {};
    for (const [key, items] of Object.entries(comb(cut(g)))) {
      row[key] = [data.length, items.length];
      data.push(...items);
    }
    lod.push(row);
  }
  return {
    metadata: { bind, travels, frames, lod, offset: data.length },
    values: new Float32Array([...data, ...table]),
  };
}
