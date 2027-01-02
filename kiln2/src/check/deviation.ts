import { BufferGeometry, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { readSolids } from './outline.js';

type Model = Awaited<ReturnType<typeof readSolids>>;
function part(m: Model, id: number) {
  const { start, end, name } = m.parts[id];
  const vertices = m.indices.slice(start, end).map((i) => m.points[i]);
  const geometry = new BufferGeometry().setFromPoints(vertices);
  const tree = new MeshBVH(geometry);
  const areas = [];
  const ab = new Vector3(),
    ac = new Vector3();
  let area = 0;
  for (let i = 0; i < vertices.length; i += 3) {
    const a = vertices[i],
      b = vertices[i + 1],
      c = vertices[i + 2];
    const size = ab.subVectors(b, a).cross(ac.subVectors(c, a)).length() * 0.5;
    areas.push(size);
    area += size;
  }
  if (!(area > 0)) throw Error('No area for ' + name);
  return { vertices, areas, area, tree, name };
}

// Bidirectional, area-weighted samples. Every nonempty triangle gets at least
// three probes. A small piece still has its own report, regardless of area.
function scan(a: ReturnType<typeof part>, b: ReturnType<typeof part>, limit: number) {
  const hit = { point: new Vector3(), distance: 0, faceIndex: 0 },
    p = new Vector3();
  let missed = 0,
    max = 0,
    samples = 0;
  for (let i = 0; i < a.areas.length; i++) {
    const size = a.areas[i];
    if (!size) continue;
    const count = Math.max(3, Math.ceil((4096 * size) / a.area));
    const v = a.vertices[i * 3],
      w = a.vertices[i * 3 + 1],
      z = a.vertices[i * 3 + 2];
    for (let k = 0; k < count; k++) {
      const u = Math.sqrt((k + 0.5) / count),
        t = (0.25 + 0.6180339887498949 * k) % 1;
      p.copy(v)
        .multiplyScalar(1 - u)
        .addScaledVector(w, u * (1 - t))
        .addScaledVector(z, u * t);
      if (!b.tree.closestPointToPoint(p, hit)) throw Error('No surface to measure for ' + a.name);
      samples++;
      if (hit.distance > limit) missed += size / count;
      max = Math.max(max, hit.distance);
    }
  }
  return { area: a.area, missed, max, samples, fraction: Math.max(0, 1 - missed / a.area) };
}
export async function surfaceDistances(original: Uint8Array, level: Uint8Array, limit: number) {
  if (!(limit > 0 && Number.isFinite(limit))) throw Error('Choose a positive surface tolerance.');
  const left = await readSolids(original),
    right = await readSolids(level);
  if (left.parts.length !== right.parts.length) throw Error('The files have different parts.');
  let area = 0,
    missed = 0,
    samples = 0;
  const parts = left.parts.map(({ name }, i) => {
    const a = part(left, i),
      b = part(right, i);
    if (a.name !== b.name) throw Error('The parts are in a different order.');
    const forward = scan(a, b, limit),
      back = scan(b, a, limit);
    const fraction = Math.min(forward.fraction, back.fraction);
    area += a.area;
    missed += a.area * (1 - fraction);
    samples += forward.samples + back.samples;
    return { name, max: Math.max(forward.max, back.max), fraction, forward, back };
  });
  return { parts, limit, samples, fraction: 1 - missed / area };
}
