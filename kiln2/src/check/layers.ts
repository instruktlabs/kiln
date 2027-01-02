import { InstancedMesh, Mesh, MeshStandardMaterial, type Object3D, Vector3 } from 'three';

export function change(before: Uint8Array, after: Uint8Array) {
  if (!before.length || before.length !== after.length || before.length % 3)
    throw Error('Expected two RGB images of equal nonzero size.');
  let changed = 0;
  for (let i = 0; i < before.length; i += 3)
    for (let k = i; k < i + 3; k++)
      if (Math.abs(before[k] - after[k]) > 6) {
        changed++;
        break;
      }
  const pixels = before.length / 3;
  return { pixels, changed, share: changed / pixels };
}
interface Spot {
  name: string;
  piece: string;
  id: number;
  area: number;
  center: Vector3;
  normal: Vector3;
  maps: string[];
}
// Adjacent triangles with the same normal make one planar face. A curved
// surface uses its largest individual facet. Measure after applying transforms.
export function faceSamples(root: Object3D) {
  const best = new Map<MeshStandardMaterial, Spot>();
  let order = 0;
  root.traverseVisible((mesh) => {
    if (!(mesh instanceof Mesh)) return;
    const id = order++;
    const material = mesh.material;
    if (!(material instanceof MeshStandardMaterial) || mesh instanceof InstancedMesh)
      throw Error('Expected a solid with one material per primitive.');
    const g = mesh.geometry,
      n = g.attributes.position.count,
      ix = g.index;
    const points = Array.from({ length: n }, (_, i) =>
      mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld),
    );
    const edges = new Map<number, number>(),
      parent: number[] = [],
      normals: Vector3[] = [],
      areas: number[] = [],
      centers: Vector3[] = [];
    const find = (k: number) => {
      while (parent[k] !== k) {
        parent[k] = parent[parent[k]];
        k = parent[k];
      }
      return k;
    };
    const index = (k: number) => (ix ? ix.getX(k) : k);
    for (let i = 0; i < (ix?.count ?? n); i += 3) {
      const a = index(i),
        b = index(i + 1),
        c = index(i + 2);
      const normal = points[b].clone().sub(points[a]).cross(points[c].clone().sub(points[a]));
      const area = normal.length() / 2;
      if (!area) continue;
      const t = parent.length;
      parent.push(t);
      normals.push(normal.normalize());
      areas.push(area);
      centers.push(
        points[a]
          .clone()
          .add(points[b])
          .add(points[c])
          .multiplyScalar(area / 3),
      );
      const edge = (u: number, v: number) => {
        const key = Math.min(u, v) * n + Math.max(u, v);
        const other = edges.get(key);
        if (other !== undefined && normal.dot(normals[other]) > 1 - 1e-10) parent[find(other)] = find(t);
        edges.set(key, t);
      };
      edge(a, b);
      edge(b, c);
      edge(c, a);
    }
    for (let i = 0; i < parent.length; i++) {
      const p = find(i);
      if (p === i) continue;
      areas[p] += areas[i];
      centers[p].add(centers[i]);
    }
    for (let i = 0; i < parent.length; i++)
      if (parent[i] === i && areas[i] > (best.get(material)?.area ?? 0)) {
        best.set(material, {
          name: material.name,
          id,
          piece: mesh.name,
          area: areas[i],
          normal: normals[i],
          center: centers[i].multiplyScalar(1 / areas[i]),
          maps: [
            ...(material.normalMap ? ['height'] : []),
            ...(material.roughnessMap ? ['roughness'] : []),
          ],
        });
      }
  });
  if (!best.size) throw Error('No surface to examine.');
  return [...best.values()];
}
