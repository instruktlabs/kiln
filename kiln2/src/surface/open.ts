import { type BufferGeometry, DoubleSide, type Matrix4, Ray, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';

type Part = {
  geometry?: BufferGeometry | undefined;
  world: Matrix4;
  children: Part[];
  moves: { piece: Part }[];
  ink: string | { seeThrough?: number };
};
const reach = 0.25;
// Only bake neighbours that stay with the painted part when its hinges turn.
export function neighbours(root: Part, target: Part) {
  const moving = new Set<Part>();
  const visit = (p: Part) => {
    for (const m of p.moves) moving.add(m.piece);
    for (const c of p.children) visit(c);
  };
  visit(root);
  const frames = new Map<Part, Part>();
  function frame(p: Part, base: Part) {
    const next = moving.has(p) ? p : base;
    frames.set(p, next);
    for (const c of p.children) frame(c, next);
  }
  frame(root, root);
  if (!target.geometry) return [];
  target.geometry.computeBoundingBox();
  const around = target.geometry.boundingBox?.clone().expandByScalar(reach);
  if (!around) return [];
  const span = target.geometry.boundingBox?.getSize(new Vector3());
  const texel = span ? Math.max(span.x, span.y, span.z) / 512 : 0;
  const local = target.world.invert();
  const trees: MeshBVH[] = [];
  for (const [piece, parent] of frames) {
    if (
      piece === target ||
      !piece.geometry ||
      parent !== frames.get(target) ||
      (typeof piece.ink !== 'string' && piece.ink.seeThrough)
    )
      continue;
    const matrix = local.clone().multiply(piece.world);
    piece.geometry.computeBoundingBox();
    const box = piece.geometry.boundingBox?.clone().applyMatrix4(matrix);
    if (box?.intersectsBox(around)) {
      // A speck smaller than a texel can land exactly on a coarse probe.
      // Do not spread that one hit across a whole interpolation cell.
      const extent = box.getSize(new Vector3());
      if (Math.max(extent.x, extent.y, extent.z) < texel) continue;
      const g = piece.geometry.clone().applyMatrix4(matrix);
      trees.push(new MeshBVH(g));
    }
  }
  return trees;
}
export function openness(
  trees: MeshBVH[],
  normalAt: (u: number, v: number) => Vector3,
  point: (axis: number, u: number, v: number) => number,
) {
  if (!trees.length) return () => 1;
  const n = 24,
    stride = n + 1,
    grid = new Float32Array(stride * stride);
  const ray = new Ray();
  // Trace at the same precision as the positions in a saved mesh. Otherwise
  // round-off can put the ray on opposite sides of a touching end cap.
  const store = (v: Vector3) => v.set(Math.fround(v.x), Math.fround(v.y), Math.fround(v.z));

  for (let y = 0; y <= n; y++)
    for (let x = 0; x <= n; x++) {
      const u = x / n,
        v = y / n;
      const normal = normalAt(u, v);
      const right = new Vector3()
        .crossVectors(Math.abs(normal.y) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0), normal)
        .normalize();
      const up = new Vector3().crossVectors(normal, right);
      // Fixed cosine-weighted spiral. Interpolate the visibility field in UV space.
      const rays = Array.from({ length: 20 }, (_, i) => {
        const r = Math.sqrt((i + 0.5) / 20),
          a = i * 2.399963229728653;
        return normal
          .clone()
          .multiplyScalar(Math.sqrt(1 - r * r))
          .addScaledVector(right, r * Math.cos(a))
          .addScaledVector(up, r * Math.sin(a));
      });
      ray.origin.set(point(0, u, v), point(1, u, v), point(2, u, v)).addScaledVector(normal, 0.00001);
      store(ray.origin);
      let visible = 0;
      for (const d of rays) {
        store(ray.direction.copy(d));
        let nearest = reach;
        for (const tree of trees) {
          const hit = tree.raycastFirst(ray, DoubleSide, 0, nearest);
          if (hit) nearest = Math.min(nearest, hit.distance);
        }
        visible += nearest / reach;
      }
      grid[x + y * stride] = visible / rays.length;
    }
  return (u: number, v: number) => {
    const i = Math.min(n - 1, Math.floor(u * n)),
      j = Math.min(n - 1, Math.floor(v * n)),
      du = u * n - i,
      dv = v * n - j,
      k = i + j * stride;
    const row = (offset: number) => grid[offset] * (1 - du) + grid[offset + 1] * du;
    return row(k) * (1 - dv) + row(k + stride) * dv;
  };
}
