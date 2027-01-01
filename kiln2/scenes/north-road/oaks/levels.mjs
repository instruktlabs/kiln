import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { validateBytes } from 'gltf-validator';
import { MeshoptSimplifier } from 'meshoptimizer';
import { glb } from '../../../lib/file/glb.js';

const channels = { positions: 3, normals: 3, wind: 4, uv: 2, colors: 3, tangents: 4 };
function select(shape, indices) {
  const [remap, count] = MeshoptSimplifier.compactMesh(indices);
  const next = { indices: Array.from(indices) };
  for (const [name, stride] of Object.entries(channels)) {
    const data = shape[name];
    if (!data || data.length * 3 !== shape.positions.length * stride)
      throw Error('Incomplete oak channel ' + name);
    const dst = new Array(count * stride);
    remap.forEach((to, from) => {
      if (to < count) for (let i = 0; i < stride; i++) dst[stride * to + i] = data[stride * from + i];
    });
    next[name] = dst;
  }
  return next;
}

function bark(shape, level) {
  const fraction = level === 1 ? 0.16 : 0.065;
  const [indices] = MeshoptSimplifier.simplify(
    Uint32Array.from(shape.indices),
    Float32Array.from(shape.positions),
    3,
    Math.max(12, Math.floor((shape.indices.length * fraction) / 3) * 3),
    level === 1 ? 0.007 : 0.017,
    ['Prune', 'Permissive', 'PreserveFolds'],
  );
  return select(shape, indices);
}
// Each shoot is a pair of outward-lit 3 by 3 grids. Reduce whole shoots
// together, keeping their origins, grain, wind phase and front/back pairing.
function leaves(shape, level) {
  if (shape.positions.length % 54) throw Error('Expected paired leaf cards');
  const count = shape.positions.length / 54;
  const step = level === 1 ? 5 : 15,
    factor = level === 1 ? 1.95 : 3.15;
  const indices = [],
    positions = shape.positions.slice();
  for (let i = 0; i < count; i += step) {
    const start = 18 * i;
    for (const side of [0, 9]) {
      const a = start + side;
      for (const offset of [0, 2, 6, 8])
        for (let k = 0; k < 3; k++) {
          const at = positions[3 * (a + 1) + k],
            j = 3 * (a + offset) + k;
          positions[j] = Math.fround(at + (shape.positions[j] - at) * factor);
        }
      if (!side) indices.push(a, a + 2, a + 8, a, a + 8, a + 6);
      else indices.push(a, a + 8, a + 2, a, a + 6, a + 8);
    }
  }
  return select({ ...shape, positions }, Uint32Array.from(indices));
}
export async function oakLevels(record) {
  if (
    record.draft ||
    record.shapes.length !== 2 ||
    record.surfaces[0].name !== 'bark' ||
    !record.surfaces[1].mask
  )
    throw Error('Expected a finished tree with wood and cutout leaves');
  await MeshoptSimplifier.ready;
  const [wood, crown] = record.shapes;
  return [
    record,
    ...[1, 2].map((level) => ({ ...record, shapes: [bark(wood, level), leaves(crown, level)] })),
  ];
}
export async function writeTree(record, dir, kind) {
  const levels = await oakLevels(record);
  mkdirSync(dir, { recursive: true });
  const stats = [];
  for (const [index, lod] of levels.entries()) {
    const b = await glb(lod),
      name = kind + '-' + index + '.glb';
    const { issues } = await validateBytes(b);
    if (issues.numErrors || issues.numWarnings)
      throw Error(name + ' ' + JSON.stringify(issues.messages.slice(0, 3)));
    writeFileSync(join(dir, name), b);
    stats.push({ name, bytes: b.length, triangles: lod.shapes.map((s) => s.indices.length / 3) });
  }
  return stats;
}
