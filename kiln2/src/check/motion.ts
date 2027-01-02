import {
  Box3,
  BufferGeometry,
  Float32BufferAttribute,
  Matrix4,
  Mesh,
  type Object3D,
  Vector3,
} from 'three';
import { MeshBVH } from 'three-mesh-bvh';

export function samples(draft: boolean, keys: number[], repeat = 0) {
  if (draft) return [0, 0.25, 0.5, 0.75, 1];
  const points = new Set([0, 0.5, 1, ...keys]);
  for (let i = 1; i < 20; i++) if (i !== 10) points.add((1 - Math.cos((i * Math.PI) / 20)) / 2);
  for (let i = 1; i < keys.length; i++) points.add((keys[i - 1] + keys[i]) / 2);
  if (repeat > 0) for (let i = 1; i <= 3; i++) points.add(i / (4 * repeat));
  return [...points].sort((a, b) => a - b);
}
type Pose = { clip: string; u: number };
type Contact = {
  clip: string;
  a: string;
  b: string;
  first: number;
  last: number;
  minimum: number;
  count: number;
};
function indexed(mesh: Mesh, changing: boolean) {
  const g = new BufferGeometry();
  const src = mesh.geometry;
  const p = src.getAttribute('position');
  g.setAttribute(
    'position',
    changing ? new Float32BufferAttribute(new Float32Array(p.count * 3), 3) : p,
  );
  if (changing) {
    const pos = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) pos.setXYZ(i, p.getX(i), p.getY(i), p.getZ(i));
  }
  g.setIndex(src.index?.clone() ?? null);
  const tree = new MeshBVH(g);
  Object.assign(g, { boundsTree: tree });
  return { g, tree };
}
// The sampler owns the pose, including combined drives. It yields after each update.
// Compare each pair in local space so common motion can reuse an exact result.
export function scanMotion(
  root: Object3D,
  poses: () => Iterable<Pose>,
  gap: number | ((a: Mesh, b: Mesh) => number) = 0,
) {
  const shared = new Map<BufferGeometry, ReturnType<typeof indexed>>();
  const parts: Mesh[] = [];
  root.traverse((o) => {
    if (o instanceof Mesh) parts.push(o);
  });
  if (parts.length < 2) throw Error('Provide at least two meshes for a movement check.');
  const v = new Vector3();
  const pieces = parts.map((mesh) => {
    const changing = !!mesh.morphTargetInfluences?.length || 'isSkinnedMesh' in mesh;
    const data = (!changing && shared.get(mesh.geometry)) || indexed(mesh, changing);
    if (!changing) shared.set(mesh.geometry, data);
    const { g, tree } = data,
      local = tree.getBoundingBox(new Box3()),
      bounds = new Box3(),
      inverse = new Matrix4();
    let version = 0,
      previous = '';
    function update() {
      const state = mesh.morphTargetInfluences?.join(',') ?? '';
      if (changing && (version === 0 || 'isSkinnedMesh' in mesh || previous !== state)) {
        const p = g.getAttribute('position');
        for (let i = 0; i < p.count; i++) {
          mesh.getVertexPosition(i, v);
          p.setXYZ(i, v.x, v.y, v.z);
        }
        tree.refit();
        tree.getBoundingBox(local);
        g.boundingBox = local;
        previous = state;
        version++;
      }
      bounds.copy(local).applyMatrix4(mesh.matrixWorld);
      inverse.copy(mesh.matrixWorld).invert();
      return version;
    }
    return { mesh, g, tree, bounds, inverse, update };
  });
  const pairs = pieces.flatMap((a, i) =>
    pieces.slice(i + 1).map((b, j) => {
      const limit = typeof gap === 'number' ? gap : gap(a.mesh, b.mesh);
      return {
        a,
        b,
        i,
        j: i + j + 1,
        limit,
        cache: new Map<string, number>(),
        byClip: new Map<string, Contact>(),
      };
    }),
  );
  let checks = 0,
    reused = 0,
    frames = 0;
  const expanded = new Box3(),
    m = new Matrix4();
  for (const { clip, u } of poses()) {
    frames++;
    root.updateMatrixWorld(true);
    const versions = pieces.map((p) => p.update());
    for (const { a, b, i, j, limit, cache, byClip } of pairs) {
      if (!expanded.copy(a.bounds).expandByScalar(limit).intersectsBox(b.bounds)) continue;
      m.multiplyMatrices(a.inverse, b.mesh.matrixWorld);
      const id = `${versions[i]}:${versions[j]}:${m.elements.join(',')}`;
      let d = cache.get(id);
      if (d === undefined) {
        checks++;
        d = a.tree.intersectsGeometry(b.g, m)
          ? 0
          : limit > 0
            ? (a.tree.closestPointToGeometry(b.g, m, undefined, undefined, 0, limit)?.distance ??
              Infinity)
            : Infinity;
        cache.set(id, d);
      } else reused++;
      if (d > 0 && d >= limit) continue;
      const c = byClip.get(clip) ?? {
        clip,
        a: a.mesh.name,
        b: b.mesh.name,
        first: u,
        last: u,
        minimum: d,
        count: 0,
      };
      c.first = Math.min(c.first, u);
      c.last = Math.max(c.last, u);
      c.minimum = Math.min(c.minimum, d);
      c.count++;
      byClip.set(clip, c);
    }
  }
  if (!frames) throw Error('The movement check received no poses.');
  return {
    poses: frames,
    meshes: pieces.length,
    checks,
    reused,
    contacts: pairs.flatMap((p) => [...p.byClip.values()]),
  };
}
