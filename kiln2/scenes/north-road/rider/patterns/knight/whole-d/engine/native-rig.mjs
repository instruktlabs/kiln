// Convert the authored rest meshes and animation curves before serialization.
// No GLB input. All geometry, bones and keyframes come from the procedural build.
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const { buildRig } = await import(pathToFileURL(resolve(process.env.KILN_SDK)).href);
const values = (a) => Array.from(a.array);
const pixels = (texture) => Buffer.from(texture.image.data).toString('base64');
export async function write(root, clips) {
  const record = {
    draft: false,
    things: [],
    shapes: [],
    surfaces: [],
    clips: [],
    joins: [],
    clears: [],
    intos: [],
    unused: [],
    stated: [],
    moves: [],
  };
  const ids = new Map(),
    nodes = [],
    paints = new Map();
  function add(m, parent) {
    m.updateMatrix();
    const id = nodes.length;
    ids.set(m.uuid, id);
    nodes.push(m);
    record.things.push({
      name: m.name,
      parent,
      matrix: m.matrix.toArray(),
      source: { file: 'knight.js', line: 1 },
    });
    for (const child of m.children) add(child, id);
  }
  for (const child of root.children) add(child, -1);
  for (const [id, m] of nodes.entries()) {
    if (!m.isMesh) continue;
    const g = m.geometry,
      a = g.attributes;
    const shape = {
      positions: values(a.position),
      normals: values(a.normal),
      indices: values(g.index),
      uv: values(a.uv),
      tangents: values(a.tangent),
      skin: {
        joints: values(a.skinIndex),
        weights: values(a.skinWeight),
        bones: m.skeleton.bones.map((b) => ids.get(b.uuid)),
      },
    };
    const { position, normal } = g.morphAttributes;
    if (position?.length) {
      const names = position.map((a, i) => a.name || 'shape_' + i);
      if (new Set(names).size !== names.length) throw Error('Duplicate shape on ' + m.name);
      shape.targets = Object.fromEntries(names.map((n, i) => [n, values(position[i])]));
      if (normal?.length)
        shape.normalTargets = Object.fromEntries(names.map((n, i) => [n, values(normal[i])]));
    }
    const surface = m.material;
    if (!paints.has(surface)) {
      const { map, roughnessMap, normalMap } = surface;
      if (map.flipY || normalMap.flipY || roughnessMap.flipY)
        throw Error('Inconsistent image direction on ' + m.name);
      const sheet = {
        size: map.image.width,
        height: map.image.height,
        rgb: pixels(map),
        orm: pixels(roughnessMap),
        normal: pixels(normalMap),
      };
      paints.set(
        surface,
        record.surfaces.push({
          name: surface.name,
          color: '#ffffff',
          sheet,
          occlusion: true,
          rough: surface.roughness,
          metal: surface.metalness,
          flat: surface.side === 2,
        }) - 1,
      );
    }
    record.things[id].surface = paints.get(surface);
    record.things[id].shape = record.shapes.push(shape) - 1;
  }
  for (const c of clips) {
    const samples = c.tracks.map((t) => {
      const [uuid, key] = t.name.split('.');
      const path = { position: 'translation', quaternion: 'rotation', morphTargetInfluences: 'weights' }[
        key
      ];
      if (!path || !ids.has(uuid)) throw Error('Unsupported track ' + t.name);
      return { id: ids.get(uuid), path, times: Array.from(t.times), values: Array.from(t.values) };
    });
    record.clips.push({ name: c.name, times: [0, c.duration], samples, tracks: [], options: {} });
  }
  console.log('Compiling rig', record.shapes.length, record.things.length, record.clips.length);
  const { glb, report } = await buildRig(record, 'knight.js');
  writeFileSync(new URL('../out/rig-report.json', import.meta.url), JSON.stringify(report, null, 2));
  console.log('Kiln rig', report.file, report.fit.faults.length, 'fit faults');
  return glb;
}
