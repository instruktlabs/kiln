import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MeshoptEncoder } from 'meshoptimizer';
import { fitBark } from './bark.mjs';
import { externalize, glb, unpack } from './scene-maps.mjs';

const extension = 'EXT_meshopt_compression';
const widths = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const componentSize = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };

// The cloth binding relies on triangle and vertex order. Encode the index
// sequence without reordering, and avoid quantising the skin and clip data.
export async function compress(source) {
  await MeshoptEncoder.ready;
  const { json, data } = unpack(source);
  if (json.extensionsUsed?.includes(extension)) throw Error('Model already compressed');
  if (json.buffers.length !== 1 || json.buffers[0].uri) throw Error('Expected one embedded buffer');
  const accessors = new Map(json.accessors.map((a) => [a.bufferView, a]));
  const images = new Set(json.images?.map((i) => i.bufferView));
  const parts = [];
  let offset = 0,
    decoded = 0;
  for (const [i, view] of json.bufferViews.entries()) {
    const start = view.byteOffset ?? 0;
    let bytes = data.subarray(start, start + view.byteLength);
    if (view.buffer !== 0 || bytes.length !== view.byteLength) throw Error('Invalid buffer view');
    const a = accessors.get(i);
    const stride = view.byteStride ?? (a && widths[a.type] * componentSize[a.componentType]);
    const mode = view.target === 34963 ? 'INDICES' : 'ATTRIBUTES';
    const supported =
      mode === 'INDICES'
        ? stride === 2 || stride === 4
        : stride > 0 && stride <= 256 && stride % 4 === 0;
    view.byteOffset = offset;
    if (supported && !images.has(i) && bytes.length >= 96 && bytes.length % stride === 0) {
      const count = bytes.length / stride;
      const coded = MeshoptEncoder.encodeGltfBuffer(bytes, count, stride, mode);
      if (coded.length + 135 < bytes.length) {
        view.buffer = 1;
        view.byteOffset = decoded;
        decoded += Math.ceil(bytes.length / 4) * 4;
        view.extensions = {
          ...view.extensions,
          [extension]: {
            buffer: 0,
            byteOffset: offset,
            byteLength: coded.length,
            byteStride: stride,
            count,
            mode,
          },
        };
        bytes = coded;
      }
    }
    const padding = (4 - (bytes.length % 4)) % 4;
    parts.push(bytes, Buffer.alloc(padding));
    offset += bytes.length + padding;
  }
  if (!decoded) return source;
  json.buffers = [
    { byteLength: offset },
    { byteLength: decoded, extensions: { [extension]: { fallback: true } } },
  ];
  json.extensionsUsed = [...(json.extensionsUsed ?? []), extension];
  json.extensionsRequired = [...(json.extensionsRequired ?? []), extension];
  return glb(json, Buffer.concat(parts));
}

export async function packOak(source) {
  const { bytes, maps } = externalize(fitBark(source), 0, 'oak');
  return { bytes: await compress(bytes), maps };
}
export async function packRoadModels(media, knight) {
  const models = new Map();
  for (const [name, file] of [
    ['knight-full.glb', knight],
    ['rookhaven.glb', join(media, 'castle/rookhaven.glb')],
    ['pedals.glb', join(media, 'buggy/pedals.glb')],
  ]) {
    models.set(name, await compress(readFileSync(file)));
  }
  models.set('buggy-web.glb', readFileSync(join(media, 'buggy/buggy-web.glb')));
  for (let kind = 0; kind < 3; kind++)
    for (let level = 0; level < 3; level++) {
      const name = `${kind}-${level}.glb`;
      const { bytes, maps } = await packOak(readFileSync(join(media, 'oaks', name)));
      for (const [key, value] of maps) models.set(key, value);
      models.set(name, bytes);
    }
  return models;
}
