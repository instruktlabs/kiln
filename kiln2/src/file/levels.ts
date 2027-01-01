import { MeshoptSimplifier as reduce } from 'meshoptimizer';
import type { RecordData, Shape } from '../record/data.js';

// Each distance starts with the original surface. Keep the vertex splits at
// sharp edges and the border of open skins, and remap all channels together.
export async function thin(shape: Shape, distance: number): Promise<Shape> {
  if (!(distance > 0 && Number.isFinite(distance))) throw Error('Choose a positive viewing distance.');
  if (shape.indices.length <= 36 || shape.box) return shape;
  // The distance budget can exceed the actual thickness of a cover.
  // Limit how far the outer face can move toward its support.
  const tolerance = Math.min(distance * 0.00025, (shape.wrapClearance ?? Infinity) / 8);
  if (tolerance === 0) return shape;
  await reduce.ready;
  const p = Float32Array.from(shape.positions),
    src = Uint32Array.from(shape.indices);
  const [indices] = reduce.simplify(src, p, 3, 12, tolerance, [
    'ErrorAbsolute',
    'LockBorder',
    'PreserveFolds',
  ]);
  if (!indices.length || indices.length === src.length) return shape;
  const [remap, count] = reduce.compactMesh(indices);
  const compact = (input: number[], stride: number) => {
    const out = new Array<number>(count * stride);
    for (let i = 0; i < remap.length; i++) {
      const dest = remap[i];
      if (dest >= count) continue;
      for (let j = 0; j < stride; j++) out[dest * stride + j] = input[i * stride + j];
    }
    return out;
  };
  return {
    ...shape,
    positions: compact(shape.positions, 3),
    normals: compact(shape.normals, 3),
    indices: Array.from(indices),
    ...(shape.uv ? { uv: compact(shape.uv, 2) } : {}),
    ...(shape.tangents ? { tangents: compact(shape.tangents, 4) } : {}),
  };
}
export async function levels(full: RecordData, stem: string) {
  if (full.draft || full.levels) throw Error('Start from a full final record.');
  if (!full.shapes.length) throw Error('Cannot measure an empty model.');
  const close = full.use?.close ?? 1.5;
  const table = [1, 4, 12, 40].map((factor, i) => ({
    name: stem + (i ? '-' + factor + 'x' : '') + '.glb',
    distance: factor * close,
  }));
  const results = [];
  for (const level of table) {
    const shapes = await Promise.all(full.shapes.map((shape) => thin(shape, level.distance)));
    results.push({ ...level, record: { ...full, shapes, levels: table } });
  }
  return results;
}
