import { MeshoptSimplifier as reduce } from 'meshoptimizer';
import { BufferAttribute, BufferGeometry, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import type { RecordData, Shape } from '../record/data.js';

// Each distance starts with the original surface. Keep the vertex splits at
// sharp edges and the border of open skins, and remap all channels together.
export async function thin(shape: Shape, distance: number): Promise<Shape> {
  if (!(distance > 0 && Number.isFinite(distance))) throw Error('Choose a positive viewing distance.');
  if (shape.indices.length <= 36 || shape.box) return shape;
  // The distance budget can exceed the actual thickness of a cover.
  // Limit how far the outer face can move toward its support.
  // The quadric error is a cost, not a maximum spatial displacement.
  // Reserve headroom for high curvature, then measure the delivered result.
  const tolerance = Math.min((distance * 0.00025) / 3, (shape.wrapClearance ?? Infinity) / 8);
  if (tolerance === 0) return shape;
  await reduce.ready;
  const p = Float32Array.from(shape.positions),
    src = Uint32Array.from(shape.indices);
  const flags: import('meshoptimizer').SimplifierFlags[] = [
    'ErrorAbsolute',
    'LockBorder',
    'PreserveFolds',
  ];
  let [indices] = reduce.simplify(src, p, 3, 12, tolerance, flags);
  let keep: Uint8Array | undefined;
  if (indices.length && indices.length < src.length) {
    keep = lostDetail(src, p, indices, distance * 0.00025 * 0.65);
    if (keep)
      [indices] = reduce.simplifyWithAttributes(
        src,
        p,
        3,
        new Float32Array(0),
        0,
        [],
        keep,
        12,
        tolerance,
        flags,
      );
  }
  // A collapse can leave a thin triangle facing against the surviving
  // normals. Protect its neighbourhood on the original surface and rerun.
  if (!indices.length || indices.length === src.length) return shape;
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3(),
    normal = new Vector3();
  const lock = keep ?? new Uint8Array(p.length / 3);
  for (let pass = 0; ; pass++) {
    let changed = false;
    for (let i = 0; i < indices.length; i += 3) {
      const x = indices[i],
        y = indices[i + 1],
        z = indices[i + 2];
      a.fromArray(p, x * 3);
      b.fromArray(p, y * 3)
        .sub(a)
        .cross(c.fromArray(p, z * 3).sub(a));
      normal
        .fromArray(shape.normals, x * 3)
        .add(a.fromArray(shape.normals, y * 3))
        .add(c.fromArray(shape.normals, z * 3));
      if (b.dot(normal) > 0) continue;
      lock[x] = lock[y] = lock[z] = 1;
      changed = true;
    }
    if (!changed) break;
    if (pass === 3) return shape;
    const prior = lock.slice();
    for (let i = 0; i < src.length; i += 3) {
      const x = src[i],
        y = src[i + 1],
        z = src[i + 2];
      if (prior[x] || prior[y] || prior[z]) lock[x] = lock[y] = lock[z] = 1;
    }
    [indices] = reduce.simplifyWithAttributes(
      src,
      p,
      3,
      new Float32Array(0),
      0,
      [],
      lock,
      12,
      // The error budget at long distances can swallow a whole small detail.
      Math.min(tolerance, reduce.getScale(p, 3) * 0.02),
      flags,
    );
    if (!indices.length || indices.length === src.length) return shape;
  }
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
    ...(shape.targets
      ? {
          targets: Object.fromEntries(
            Object.entries(shape.targets).map(([name, array]) => [name, compact(array, 3)]),
          ),
        }
      : {}),
    ...(shape.colors ? { colors: compact(shape.colors, 3) } : {}),
    ...(shape.wind ? { wind: compact(shape.wind, 4) } : {}),
    ...(shape.skin
      ? {
          skin: {
            ...shape.skin,
            joints: compact(shape.skin.joints, 4),
            weights: compact(shape.skin.weights, 4),
          },
        }
      : {}),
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

// Check removed vertices against the replacement triangles. A local ridge can
// vanish even with little average error. Preserve its incident faces and run
// again from the source so the next collapse cannot move the ridge sideways.
export function lostDetail(
  source: Uint32Array,
  positions: Float32Array,
  next: Uint32Array,
  limit: number,
) {
  const gone = new Uint8Array(positions.length / 3).fill(1);
  for (const i of next) gone[i] = 0;
  const g = new BufferGeometry()
    .setAttribute('position', new BufferAttribute(positions, 3))
    .setIndex(new BufferAttribute(next.slice(), 1));
  const tree = new MeshBVH(g);
  const p = new Vector3(),
    hit = { point: new Vector3(), distance: 0, faceIndex: 0 };
  let any = false;
  for (let i = 0; i < gone.length; i++)
    if (gone[i]) {
      const near = tree.closestPointToPoint(p.fromArray(positions, i * 3), hit, limit, limit);
      if (near && near.distance <= limit) gone[i] = 0;
      else any = true;
    }
  if (!any) return;
  const keep = gone.slice();
  for (let i = 0; i < source.length; i += 3) {
    const a = source[i],
      b = source[i + 1],
      c = source[i + 2];
    if (gone[a] || gone[b] || gone[c]) keep[a] = keep[b] = keep[c] = 1;
  }
  return keep;
}
