import { createHash } from 'node:crypto';
import { validateBytes } from 'gltf-validator';
export const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');

// Read only saved data. A disconnected library mesh contributes no triangles.
export async function measure(file, record, expected) {
  const fingerprint = sha(file);
  if (expected && fingerprint !== expected) throw Error('GLB fingerprint mismatch');
  if (
    file.readUInt32LE(0) !== 0x46546c67 ||
    file.readUInt32LE(4) !== 2 ||
    file.readUInt32LE(8) !== file.length ||
    file.readUInt32LE(16) !== 0x4e4f534a
  )
    throw Error('Invalid GLB header');
  const doc = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString());
  if (doc.asset?.extras?.recordSHA256 !== sha(record)) throw Error('Wrong record for GLB');
  const saved = JSON.parse(record);
  if (saved.draft !== false || !saved.shapes?.length) throw Error('No final shapes in record');
  const { issues } = await validateBytes(new Uint8Array(file), {
    maxIssues: 10,
    externalResourceFunction: async () => {
      throw Error('External file');
    },
  });
  if (issues.numErrors || issues.numWarnings) throw Error(JSON.stringify(issues));
  let triangles = 0,
    points = 0,
    draws = 0;
  const joints = new Set(),
    materials = new Set(),
    meshes = new Set();
  function walk(id) {
    const node = doc.nodes[id];
    if (node.skin !== undefined) for (const bone of doc.skins[node.skin].joints) joints.add(bone);
    if (node.mesh !== undefined) {
      const inst = node.extensions?.EXT_mesh_gpu_instancing?.attributes;
      const copies = inst ? doc.accessors[Object.values(inst)[0]].count : 1;
      for (const p of doc.meshes[node.mesh].primitives) {
        if ((p.mode ?? 4) !== 4) throw Error('Expected a triangle mesh');
        const a = doc.accessors[p.attributes.POSITION],
          n = doc.accessors[p.indices ?? p.attributes.POSITION].count;
        if (!a.count || !n || n % 3) throw Error('Missing triangles');
        triangles += (n / 3) * copies;
        if (!meshes.has(node.mesh)) points += a.count;
        materials.add(p.material);
        draws++;
      }
      meshes.add(node.mesh);
    }
    for (const child of node.children ?? []) walk(child);
  }
  for (const id of doc.scenes[doc.scene ?? 0].nodes) walk(id);
  if (!triangles) throw Error('No visible triangles');
  return {
    fingerprint,
    record: sha(record),
    bytes: file.length,
    triangles,
    points,
    draws,
    materials: materials.size,
    bones: joints.size,
    clips: doc.animations?.map((a) => a.name) ?? [],
    sheets: doc.images?.length ?? 0,
  };
}
