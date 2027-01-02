import { createHash } from 'node:crypto';
export function unpack(bytes) {
  const n = bytes.readUInt32LE(12);
  if (
    bytes.toString('ascii', 0, 4) !== 'glTF' ||
    bytes.readUInt32LE(8) !== bytes.length ||
    bytes.readUInt32LE(20 + n) !== bytes.length - 28 - n
  )
    throw Error('Invalid GLB');
  return { json: JSON.parse(bytes.subarray(20, 20 + n)), data: bytes.subarray(28 + n) };
}
export function glb(doc, bin) {
  const json = Buffer.from(JSON.stringify(doc));
  const length = Math.ceil(json.length / 4) * 4;
  const head = Buffer.alloc(28 + length, 32);
  head.write('glTF');
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(head.length + bin.length, 8);
  head.writeUInt32LE(length, 12);
  head.write('JSON', 16);
  json.copy(head, 20);
  head.writeUInt32LE(bin.length, 20 + length);
  head.write('BIN\0', 24 + length);
  return Buffer.concat([head, bin]);
}

// The packed scene stores the compressed bytes in buffer 0. Buffer 1 is the virtual
// decoded buffer. Preserve offsets in that address space even when moving images.
export function externalize(input, threshold = 256 * 1024, prefix = 'knight') {
  const { json, data } = unpack(input);
  const maps = new Map(),
    removed = new Set(),
    remap = new Map();
  if (!json.images?.length) return { bytes: input, maps };
  for (const image of json.images) {
    const view = json.bufferViews[image.bufferView];
    if (image.mimeType !== 'image/png' || view.buffer !== 0 || view.byteLength < threshold) continue;
    const start = view.byteOffset ?? 0;
    const bytes = data.subarray(start, start + view.byteLength);
    image.uri = `${prefix}-${createHash('sha256').update(bytes).digest('hex').slice(0, 20)}.png`;
    maps.set(image.uri, bytes);
    removed.add(image.bufferView);
    delete image.bufferView;
  }
  const slices = [];
  let length = 0;
  function retain(view) {
    if (view?.buffer !== 0) return;
    const start = view.byteOffset ?? 0,
      end = start + view.byteLength;
    if (start < 0 || end > data.length) throw Error('Buffer view outside the binary chunk');
    const padding = (4 - (view.byteLength % 4)) % 4;
    slices.push(data.subarray(start, end), Buffer.alloc(padding));
    view.byteOffset = length;
    length += view.byteLength + padding;
  }
  json.bufferViews = json.bufferViews.filter((v, i) => {
    if (removed.has(i)) return false;
    remap.set(i, remap.size);
    retain(v);
    retain(v.extensions?.EXT_meshopt_compression);
    return true;
  });
  for (const ref of [
    ...json.accessors,
    ...json.images,
    ...json.accessors.flatMap((a) => (a.sparse ? [a.sparse.indices, a.sparse.values] : [])),
  ]) {
    if (ref.bufferView === undefined) continue;
    if (!remap.has(ref.bufferView)) throw Error('Shared image and accessor view');
    ref.bufferView = remap.get(ref.bufferView);
  }
  json.buffers[0].byteLength = length;
  return { bytes: glb(json, Buffer.concat(slices)), maps };
}
