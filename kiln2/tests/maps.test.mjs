import assert from 'node:assert/strict';
import test from 'node:test';
import { externalize, glb, unpack } from '../tools/scene-maps.mjs';

test('external images do not shift accessor data or a compressed payload', () => {
  const bin = Buffer.from([1, 2, 3, 4, 9, 9, 9, 0, 5, 6, 7, 8, 9, 9, 9, 0, 11, 12, 13, 14]);
  const doc = {
    asset: { version: '2.0' },
    buffers: [{ byteLength: 20 }, { byteLength: 100 }],
    bufferViews: [
      { buffer: 0, byteLength: 4 },
      { buffer: 0, byteOffset: 4, byteLength: 3 },
      {
        buffer: 1,
        byteOffset: 8,
        byteLength: 92,
        extensions: { EXT_meshopt_compression: { buffer: 0, byteOffset: 8, byteLength: 4 } },
      },
      { buffer: 0, byteOffset: 12, byteLength: 3 },
      { buffer: 0, byteOffset: 16, byteLength: 4 },
    ],
    images: [
      { bufferView: 1, mimeType: 'image/png' },
      { bufferView: 3, mimeType: 'image/png' },
    ],
    accessors: [{ bufferView: 0 }, { bufferView: 2 }, { bufferView: 4 }],
  };
  const { bytes, maps } = externalize(glb(doc, bin), 1);
  const { json, data } = unpack(bytes);
  assert.equal(maps.size, 1);
  const oak = externalize(glb(doc, bin), 1, 'oak');
  assert.match([...oak.maps.keys()][0], /^oak-[0-9a-f]{20}\.png$/);
  assert.deepEqual(maps.get(json.images[0].uri), Buffer.from([9, 9, 9]));
  assert.equal(json.images[0].uri, json.images[1].uri);
  assert.equal(json.images[0].bufferView, undefined);
  assert.deepEqual(
    json.accessors.map((a) => a.bufferView),
    [0, 1, 2],
  );
  assert.equal(json.bufferViews[1].byteOffset, 8);
  assert.equal(json.bufferViews[1].extensions.EXT_meshopt_compression.byteOffset, 4);
  assert.equal(json.bufferViews[2].byteOffset, 8);
  assert.deepEqual(data, Buffer.from([1, 2, 3, 4, 5, 6, 7, 8, 11, 12, 13, 14]));
  assert.throws(() => externalize(glb({ ...doc, accessors: [{ bufferView: 1 }] }, bin), 1), /image/);
});

test('web compression preserves index order, positions, sparse data and embedded textures', async () => {
  const { compress } = await import('../tools/scene-pack.mjs');
  const { MeshoptDecoder } = await import('meshoptimizer');
  await MeshoptDecoder.ready;
  const positions = Buffer.from(new Float32Array(2304).map((_, i) => i % 3).buffer);
  const indices = Buffer.from(new Uint16Array(768).map((_, i) => 767 - i).buffer);
  const small = Buffer.from([4, 6, 8, 11]);
  const image = Buffer.alloc(300, 7);
  const parts = [positions, indices, small, image];
  const bufferViews = parts.map((data, i) => ({
    buffer: 0,
    byteOffset: parts.slice(0, i).reduce((n, b) => n + b.length, 0),
    byteLength: data.length,
  }));
  bufferViews[1].target = 34963;
  const all = Buffer.concat(parts);
  const raw = glb(
    {
      asset: { version: '2.0' },
      bufferViews,
      buffers: [{ byteLength: all.length }],
      accessors: [
        { type: 'VEC3', componentType: 5126, bufferView: 0 },
        { type: 'SCALAR', componentType: 5123, bufferView: 1 },
      ],
      images: [{ mimeType: 'image/png', bufferView: 3 }],
    },
    all,
  );
  const packed = await compress(raw);
  assert(packed.length < raw.length);
  const { json, data } = unpack(packed);
  for (const [i, view] of json.bufferViews.entries()) {
    const codec = view.extensions?.EXT_meshopt_compression;
    if (i < 2) assert(codec);
    let result = data.subarray(view.byteOffset, view.byteOffset + view.byteLength);
    if (codec) {
      result = Buffer.alloc(view.byteLength);
      MeshoptDecoder.decodeGltfBuffer(
        result,
        codec.count,
        codec.byteStride,
        data.subarray(codec.byteOffset, codec.byteOffset + codec.byteLength),
        codec.mode,
      );
    }
    assert.deepEqual(result, parts[i]);
  }
  await assert.rejects(compress(packed), /already/);
});
