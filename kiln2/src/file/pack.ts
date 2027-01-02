import { MeshoptEncoder } from 'meshoptimizer';

interface Document {
  extensionsUsed?: string[];
  extensionsRequired?: string[];
  buffers: { byteLength: number; uri?: string; extensions?: Record<string, unknown> }[];
  accessors: { bufferView?: number; type: string; componentType: number }[];
  images?: { bufferView?: number }[];
  bufferViews: {
    byteOffset?: number;
    byteLength: number;
    buffer: number;
    byteStride?: number;
    target?: number;
    extensions?: Record<string, unknown>;
  }[];
}
function unpack(bytes: Buffer) {
  const n = bytes.readUInt32LE(12);
  if (
    bytes.toString('ascii', 0, 4) !== 'glTF' ||
    bytes.readUInt32LE(4) !== 2 ||
    bytes.toString('ascii', 16, 20) !== 'JSON' ||
    bytes.toString('ascii', 24 + n, 28 + n) !== 'BIN\0' ||
    bytes.readUInt32LE(8) !== bytes.length ||
    bytes.readUInt32LE(20 + n) !== bytes.length - 28 - n
  )
    throw Error('Invalid GLB');
  return {
    json: JSON.parse(bytes.toString('utf8', 20, 20 + n)) as Document,
    data: bytes.subarray(28 + n),
  };
}
function glb(doc: Document, bin: Buffer) {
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

const extension = 'EXT_meshopt_compression';
const widths: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const componentSize: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };

// The cloth binding relies on triangle and vertex order. Encode the index
// sequence without reordering, and avoid quantising the skin and clip data.
export async function compress(source: Buffer) {
  await MeshoptEncoder.ready;
  const { json, data } = unpack(source);
  if (json.extensionsUsed?.includes(extension)) throw Error('Model already compressed');
  if (json.buffers.length !== 1 || json.buffers[0].uri) throw Error('Expected one embedded buffer');
  const accessors = new Map(json.accessors.map((a) => [a.bufferView, a]));
  const images = new Set(json.images?.map((i) => i.bufferView));
  const parts: Buffer[] = [];
  let offset = 0,
    decoded = 0;
  for (const [i, view] of json.bufferViews.entries()) {
    const start = view.byteOffset ?? 0;
    let bytes: Uint8Array = data.subarray(start, start + view.byteLength);
    if (view.buffer !== 0 || bytes.length !== view.byteLength) throw Error('Invalid buffer view');
    const a = accessors.get(i);
    const stride = view.byteStride ?? (a ? widths[a.type] * componentSize[a.componentType] : 0);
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
    parts.push(Buffer.from(bytes), Buffer.alloc(padding));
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
