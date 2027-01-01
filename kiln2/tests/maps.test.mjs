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
