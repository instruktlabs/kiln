import assert from 'node:assert/strict';
import test from 'node:test';
import { BufferAttribute, Vector3 } from 'three';
import { density } from '../lib/check/density.js';

test('bark mapping retains a vertical grain on a tapered branch with badly stretched strips', async () => {
  const { barkCoordinates } = await import('../tools/bark.mjs');
  const P = [],
    U = [],
    I = [];
  for (let j = 0; j < 17; j++)
    for (let i = 0; i <= 12; i++) {
      const a = (i * Math.PI) / 6,
        r = 0.026 - j * 0.0009;
      P.push(r * Math.sin(a), 0.052 * j, r * Math.cos(a));
      U.push(i / 12, (j * 0.052) / 0.7);
      if (i && j) {
        const a = i + 13 * j;
        I.push(a - 14, a - 13, a, a - 14, a, a - 1);
      }
    }
  const v = barkCoordinates(P, U, I);
  assert.deepEqual(v, barkCoordinates(P, U, I));
  assert.equal(v.length, U.length);
  const sample = density(new BufferAttribute(v, 2), 512, 1024);
  for (let i = 0; i < I.length; i += 3) {
    const a = I[i],
      b = I[i + 1],
      c = I[i + 2];
    const point = (j) => new Vector3().fromArray(P, 3 * j);
    sample.add(a, b, c, point(a), point(b), point(c), true);
  }
  const report = sample.result();
  assert(report.stretched < 0.01, JSON.stringify(report));
  assert(Math.abs(report.median - 512) < 80, JSON.stringify(report));
  for (let j = 0; j < 17; j++) assert(v[26 * j + 24] > v[26 * j]);
  for (let k = 1; k < v.length - 26; k += 2) assert(v[k + 26] > v[k]);
});
test('a broad trunk keeps matching grain on both sides of its wrap', async () => {
  const { barkCoordinates } = await import('../tools/bark.mjs');
  const p = [],
    uv = [],
    tri = [];
  for (let j = 0; j <= 12; j++)
    for (let i = 0; i <= 20; i++) {
      const a = i === 20 ? 0 : (i * Math.PI) / 10,
        r = 0.52 - 0.004 * j;
      p.push(r * Math.sin(a), 0.1 * j, r * Math.cos(a));
      uv.push((i * 3) / 20, j * 0.05);
      if (i && j) {
        const v = j * 21 + i;
        tri.push(v - 22, v - 21, v, v - 22, v, v - 1);
      }
    }
  const result = barkCoordinates(p, uv, tri);
  for (let j = 0; j <= 12; j++) {
    const start = 42 * j;
    assert(Math.abs(result[start + 40] - result[start] - 3) < 0.002);
    assert(Math.abs(result[start + 41] - result[start + 1]) < 0.002);
  }
});

test('the oak packer fits only bark, preserves positions and can run twice', async () => {
  const { glb, unpack } = await import('../tools/scene-maps.mjs');
  const { packOak } = await import('../tools/scene-pack.mjs');
  const { fitBark } = await import('../tools/bark.mjs');
  const arr = [
    Float32Array.of(0, 0, 0, 1, 0, 0, 0, 1, 0),
    Float32Array.of(0, 0, 8, 0, 0, 0.5),
    Uint16Array.of(0, 1, 2, 0),
  ];
  const bin = Buffer.concat(arr.map((a) => Buffer.from(a.buffer)));
  const doc = {
    asset: { version: '2.0' },
    meshes: [{ primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 }, indices: 2, material: 0 }] }],
    materials: [{ name: 'bark' }],
    images: [],
    buffers: [{ byteLength: bin.length }],
    accessors: ['VEC3', 'VEC2', 'SCALAR'].map((type, id) => ({
      bufferView: id,
      type,
      count: 3,
      componentType: id === 2 ? 5123 : 5126,
    })),
    bufferViews: arr.map((a, i) => ({
      buffer: 0,
      byteLength: a.byteLength,
      byteOffset: [0, 36, 60][i],
    })),
  };
  const before = glb(doc, bin);
  const { bytes } = await packOak(before);
  const { data } = unpack(bytes);
  assert.deepEqual(data.subarray(0, 36), bin.subarray(0, 36));
  assert.deepEqual(data.subarray(60), bin.subarray(60));
  assert(Math.abs(data.readFloatLE(44) - data.readFloatLE(36) - 1) < 0.001);
  assert.deepEqual(fitBark(bytes), bytes);
  assert.deepEqual(unpack(before).data, bin);
  doc.materials[0].name = 'leaves';
  assert.deepEqual(fitBark(glb(doc, bin)), glb(doc, bin));
});
