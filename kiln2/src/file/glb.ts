import { Matrix4, Quaternion, Vector3 } from 'three';
import { mechanismClips } from '../moves/clips.js';
import { png } from '../picture/png.js';
import type { Finish, RecordData } from '../record/data.js';
import { pixels } from '../surface/pixels.js';

const encoder = new TextEncoder();
export async function fingerprint(bytes: Uint8Array<ArrayBuffer>) {
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), (v) => v.toString(16).padStart(2, '0')).join('');
}
function material(s: Finish, texture?: number, normal?: number, orm?: number) {
  const hex =
    s.color.length === 4
      ? s.color
          .slice(1)
          .split('')
          .map((x) => x + x)
          .join('')
      : s.color.slice(1);
  const rgb = [0, 2, 4].map((i) => {
    const x = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    // Encode the same float that the renderer will see. Math.pow can differ by one double ULP.
    return Math.fround(x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
  });
  const extensions = {
    ...(s.coat ? { KHR_materials_clearcoat: { clearcoatFactor: s.coat } } : {}),
    ...(s.fuzz
      ? {
          KHR_materials_sheen: {
            sheenColorFactor: [s.fuzz, s.fuzz, s.fuzz],
            sheenRoughnessFactor: s.rough ?? 0.74,
          },
        }
      : {}),
  };
  return {
    name: s.name ?? s.color,
    ...(s.mask ? { alphaMode: 'MASK', alphaCutoff: s.mask } : {}),
    ...(s.occlusion && orm !== undefined ? { occlusionTexture: { index: orm } } : {}),
    ...(s.seeThrough ? { alphaMode: 'BLEND' } : {}),
    ...(Object.keys(extensions).length ? { extensions } : {}),
    ...(normal === undefined ? {} : { normalTexture: { index: normal } }),
    ...(s.flat ? { doubleSided: true } : {}),
    pbrMetallicRoughness: {
      ...(orm === undefined ? {} : { metallicRoughnessTexture: { index: orm } }),
      baseColorFactor: [...rgb, 1 - (s.seeThrough ?? 0)],
      ...(texture === undefined ? {} : { baseColorTexture: { index: texture } }),
      roughnessFactor: s.rough ?? 0.74,
      metallicFactor: s.metal ?? 0,
    },
  };
}
interface Node {
  skin?: number;
  name: string;
  matrix?: number[];
  children?: number[];
  mesh?: number;
  translation?: number[];
  rotation?: number[];
  scale?: number[];
}
const aligned = (n: number) => 4 * Math.ceil(n / 4);
export async function glb(record: RecordData) {
  const recordSHA256 = await fingerprint(encoder.encode(JSON.stringify(record)));
  const blocks: Uint8Array[] = [];
  const bufferViews: object[] = [],
    accessors: object[] = [],
    meshes: object[] = [];
  let cursor = 0;
  function attribute(data: number[], size: number, target?: number, extents = false, joints = false) {
    if (!data.length || data.length % size || !data.every(Number.isFinite))
      throw Error('Incomplete or non-finite geometry.');
    const indices = target === 34963;
    const array = joints
      ? Uint16Array.from(data)
      : indices
        ? data.some((i) => i >= 65535)
          ? Uint32Array.from(data)
          : Uint16Array.from(data)
        : Float32Array.from(data);
    const componentType = indices || joints ? (array.BYTES_PER_ELEMENT === 2 ? 5123 : 5125) : 5126;
    const bufferView =
      bufferViews.push({ buffer: 0, byteOffset: cursor, byteLength: array.byteLength, target }) - 1;
    const min = Array(size).fill(Infinity),
      max = Array(size).fill(-Infinity);
    if (extents)
      array.forEach((v, i) => {
        const k = i % size;
        min[k] = Math.min(v, min[k]);
        max[k] = Math.max(v, max[k]);
      });
    blocks.push(new Uint8Array(array.buffer));
    cursor += aligned(array.byteLength);
    return (
      accessors.push({
        bufferView,
        componentType,
        count: array.length / size,
        type: size === 16 ? 'MAT4' : ['', 'SCALAR', 'VEC2', 'VEC3', 'VEC4'][size],
        ...(extents ? { min, max } : {}),
      }) - 1
    );
  }
  const skins: object[] = [];
  const rest: Matrix4[] = [];
  for (const t of record.things) {
    const m = new Matrix4().fromArray(t.matrix);
    rest.push(t.parent < 0 ? m : m.premultiply(rest[t.parent]));
  }
  const shapes = record.shapes.map((s) => {
    if (
      s.positions.length !== s.normals.length ||
      s.indices.length % 3 ||
      s.indices.some((i) => i < 0 || !Number.isInteger(i) || i >= s.positions.length / 3)
    )
      throw Error('An index or normal is missing from this mesh.');
    for (const [name, values] of Object.entries(s.normalTargets ?? {})) {
      if (!s.targets?.[name] || values.length !== s.positions.length)
        throw Error('Missing or incomplete morph normal ' + name);
    }
    return {
      ...(s.targets
        ? {
            targets: Object.entries(s.targets).map(([name, data]) => ({
              POSITION: attribute(data, 3, 34962, true),
              ...(s.normalTargets?.[name] ? { NORMAL: attribute(s.normalTargets[name], 3, 34962) } : {}),
            })),
          }
        : {}),
      attributes: {
        ...(s.tangents ? { TANGENT: attribute(s.tangents, 4, 34962) } : {}),
        ...(s.skin
          ? {
              JOINTS_0: attribute(s.skin.joints, 4, 34962, false, true),
              WEIGHTS_0: attribute(s.skin.weights, 4, 34962),
            }
          : {}),
        POSITION: attribute(s.positions, 3, 34962, true),
        NORMAL: attribute(s.normals, 3, 34962),
        ...(s.colors ? { COLOR_0: attribute(s.colors, 3, 34962) } : {}),
        ...(s.wind ? { _WIND: attribute(s.wind, 4, 34962) } : {}),
        ...(s.uv ? { TEXCOORD_0: attribute(s.uv, 2, 34962) } : {}),
      },
      indices: attribute(s.indices, 1, 34963),
    };
  });
  const pairs = new Map<string, number>();
  const roots: number[] = [];
  const nodes: Node[] = record.things.map((t) => {
    const node: Node = { name: t.name, matrix: [...t.matrix] };
    if (t.shape !== undefined) {
      const key = `${t.shape}/${t.surface}`;
      let id = pairs.get(key);
      if (id === undefined) {
        const targets = record.shapes[t.shape].targets;
        id =
          meshes.push({
            ...(targets ? { extras: { targetNames: Object.keys(targets) } } : {}),
            primitives: [{ ...shapes[t.shape], material: t.surface }],
          }) - 1;
        pairs.set(key, id);
      }
      node.mesh = id;
    }
    return node;
  });
  for (const [id, t] of record.things.entries()) {
    const skin = t.shape === undefined ? undefined : record.shapes[t.shape].skin;
    if (!skin) continue;
    const inverse = skin.bones.flatMap((i) => rest[i].clone().invert().multiply(rest[id]).toArray());
    const node = nodes[id];
    delete node.matrix;
    node.skin = skins.push({ joints: skin.bones, inverseBindMatrices: attribute(inverse, 16) }) - 1;
  }
  const samplers: object[] = [],
    channels: object[] = [];
  const times = record.moves.length ? attribute([0, 1, 2], 1, undefined, true) : 0;
  for (const [i, t] of record.things.entries()) {
    let outer = i;
    for (const m of record.moves.filter((m) => m.id === i)) {
      const matrix = nodes[outer].matrix;
      if (!matrix) throw Error('Multiple rotations need separate pivots.');
      for (let k = 0; k < 3; k++) matrix[12 + k] -= m.pivot[k];
      outer = nodes.push({ name: `${t.name}_pivot`, translation: m.pivot, children: [outer] }) - 1;
      const half = (m.degrees * Math.PI) / 360;
      const q = [...m.axis.map((n) => n * Math.sin(half)), Math.cos(half)];
      const output = attribute([0, 0, 0, 1, ...q, 0, 0, 0, 1], 4);
      const sampler = samplers.push({ input: times, output, interpolation: 'LINEAR' }) - 1;
      channels.push({ sampler, target: { node: outer, path: 'rotation' } });
    }
    if (t.parent < 0 || nodes[i].skin !== undefined) roots.push(outer);
    else {
      const parent = nodes[t.parent];
      parent.children ??= [];
      parent.children.push(outer);
    }
  }
  for (const n of nodes) if (n.matrix?.every((v, i) => v === (i % 5 === 0 ? 1 : 0))) delete n.matrix;
  const animations = channels.length ? [{ name: 'moves', samplers, channels }] : [];
  for (const clip of [...mechanismClips(record), ...(record.clips ?? [])]) {
    const input = clip.tracks.length ? attribute(clip.times, 1, undefined, true) : -1;
    const samplers: object[] = [],
      channels: object[] = [];
    function animateNode(id: number) {
      const node = nodes[id];
      if (node.matrix) {
        const p = new Vector3(),
          q = new Quaternion(),
          scale = new Vector3();
        new Matrix4().fromArray(node.matrix).decompose(p, q, scale);
        node.translation = p.toArray();
        node.rotation = q.normalize().toArray();
        node.scale = scale.toArray();
        delete node.matrix;
      }
    }
    for (const { id, translations, rotations } of clip.tracks) {
      animateNode(id);
      for (const [path, data, width] of [
        ['translation', translations, 3],
        ['rotation', rotations, 4],
      ] as const) {
        const sampler =
          samplers.push({ input, output: attribute(data, width), interpolation: 'LINEAR' }) - 1;
        channels.push({ sampler, target: { node: id, path } });
      }
    }
    // A rigid plate, a cloth fold and the underlying skeleton can each
    // have a different sample rate. Keep their source clocks intact.
    const sampled = 'samples' in clip ? clip.samples : undefined;
    const clocks = new Map<string, number>();
    if (Array.isArray(sampled))
      for (const { id, path, times, values } of sampled) {
        const shape = record.things[id]?.shape;
        const weights = shape === undefined ? 0 : Object.keys(record.shapes[shape].targets ?? {}).length;
        const width = path === 'rotation' ? 4 : path === 'translation' ? 3 : weights;
        if (!width || values.length !== times.length * width)
          throw Error('Invalid ' + path + ' samples for node ' + id);
        if (
          !times.length ||
          times.some(
            (t: number, i: number) => t < 0 || (i > 0 && Math.fround(t) <= Math.fround(times[i - 1])),
          )
        )
          throw Error('Key times must increase.');
        animateNode(id);
        const key = times.join(',');
        let input = clocks.get(key);
        if (input === undefined) {
          input = attribute(times, 1, undefined, true);
          clocks.set(key, input);
        }
        const sampler =
          samplers.push({
            input,
            output: attribute(values, path === 'weights' ? 1 : width),
            interpolation: 'LINEAR',
          }) - 1;
        channels.push({ sampler, target: { node: id, path } });
      }
    animations.push({ name: clip.name, samplers, channels });
  }
  const images: object[] = [],
    textures: object[] = [];
  const materials = record.surfaces.map((s) => {
    if (!s.sheet) return material(s);
    const { size, height = size, rgb, normal, orm } = s.sheet;
    function texture(rgb: string | number[]) {
      const data = png(size, height, pixels(rgb));
      const bufferView =
        bufferViews.push({ buffer: 0, byteOffset: cursor, byteLength: data.length }) - 1;
      blocks.push(data);
      cursor += aligned(data.length);
      const source = images.push({ bufferView, mimeType: 'image/png' }) - 1;
      return textures.push({ source }) - 1;
    }
    return material(
      s,
      texture(rgb),
      normal ? texture(normal) : undefined,
      orm ? texture(orm) : undefined,
    );
  });
  const used = [...new Set(materials.flatMap((m) => Object.keys(m.extensions ?? {})))];
  const doc = {
    ...(used.length ? { extensionsUsed: used } : {}),
    asset: {
      version: '2.0',
      generator: 'Kiln 2',
      extras: {
        recordSHA256,
        ...(record.sway ? { sway: record.sway } : {}),
        ...(record.mechanism ? { mechanism: record.mechanism } : {}),
        ...(record.levels ? { levels: record.levels } : {}),
        ...(record.use ? { use: record.use } : {}),
      },
    },
    scene: 0,
    scenes: [{ nodes: roots }],
    nodes,
    meshes,
    ...(skins.length ? { skins } : {}),
    materials,
    ...(images.length ? { images, textures } : {}),
    accessors,
    bufferViews,
    buffers: [{ byteLength: cursor }],
    ...(animations.length ? { animations } : {}),
  };
  const json = encoder.encode(JSON.stringify(doc)),
    length = aligned(json.length);
  const bytes = new Uint8Array(28 + length + cursor),
    view = new DataView(bytes.buffer);
  function word(offset: number, n: number) {
    view.setUint32(offset, n, true);
  }
  word(0, 0x46546c67);
  word(4, 2);
  word(8, bytes.length);
  word(12, length);
  word(16, 0x4e4f534a);
  bytes.set(json, 20);
  bytes.fill(32, 20 + json.length, 20 + length);
  word(20 + length, cursor);
  word(24 + length, 0x004e4942);
  let offset = 28 + length;
  for (const block of blocks) {
    bytes.set(block, offset);
    offset += aligned(block.byteLength);
  }
  return bytes;
}
