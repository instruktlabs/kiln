import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { validateBytes } from 'gltf-validator';
import { MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
import { build } from '../dist/host/sdk.js';
import { packKnight } from '../tools/knight-gallery.mjs';
import { addMissingTangents } from '../tools/rider-tangents.mjs';
import { glb, unpack } from '../tools/scene-maps.mjs';

const parse = (b) => JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)));
test('gallery batches preserve animated rigid fittings and reference the original build', async () => {
  const source = Buffer.from(
    (
      await build({
        files: {
          'person.js': `
import {part,box} from 'kiln';
import {body} from 'kiln/people';
export function person(){
 const p=part(),man=p.add(body({age:39}));
 for(const [i,color] of ['#333','#456','#995'].entries()){
 p.add(box([.05,.05,.05],color),{at:[i*.1,1.5,.24],with:man.chest});
 }
 p.clip('breathe',[[0,man.chest.to({turn:2})],[1,man.chest.to({turn:6})]]);
 return p;
}`,
        },
        entry: 'person.js',
        draft: false,
      })
    ).glb,
  );
  const file = await packKnight(source);
  const base = parse(source),
    out = parse(file);
  const count = (g) =>
    g.nodes
      .filter((n) => n.mesh !== undefined)
      .reduce(
        (sum, n) =>
          sum + g.meshes[n.mesh].primitives.reduce((s, p) => s + g.accessors[p.indices].count, 0),
        0,
      );
  assert.equal(count(base), count(out));
  assert.deepEqual(
    out.animations.map((a) => a.channels),
    base.animations.map((a) => a.channels),
  );
  assert.equal(out.skins.length, base.skins.length);
  assert.equal(out.asset.extras.sourceRecordSHA256, base.asset.extras.recordSHA256);
  assert.equal(out.asset.extras.recordSHA256, undefined);
  assert.ok(out.materials.length < base.materials.length);
  assert.ok(out.meshes.length < base.meshes.length);
  const { issues } = await validateBytes(file);
  assert.equal(issues.numErrors + issues.numWarnings, 0, JSON.stringify(issues.messages.slice(0, 3)));
});

test('textured gallery knight keeps the rig, sparse expressions, clips and source identity', async () => {
  const png = await sharp({ create: { width: 64, height: 64, channels: 3, background: '#948665' } })
    .png()
    .toBuffer();
  const values = new Float32Array([0.032, 0.094, 0.002]);
  const parts = [
    Buffer.from(new Float32Array(1024 * 3).buffer),
    Buffer.from(new Uint16Array([0, 1, 2]).buffer),
    Buffer.from(new Uint16Array([517]).buffer),
    Buffer.from(values.buffer),
    Buffer.from(new Float32Array(16).buffer),
    Buffer.from(new Float32Array([0, 1]).buffer),
    Buffer.from(new Float32Array([0, 0, 0, 0, 1, 0]).buffer),
    png,
  ];
  let offset = 0;
  const bufferViews = parts.map((bytes, i) => {
    const v = { buffer: 0, byteOffset: offset, byteLength: bytes.length };
    if (i < 2) v.target = i === 0 ? 34962 : 34963;
    offset += bytes.length + (-bytes.length & 3);
    return v;
  });
  const doc = {
    asset: { version: '2.0', extras: { recordSHA256: 'a'.repeat(64) } },
    buffers: [{ byteLength: offset }],
    bufferViews,
    images: [{ mimeType: 'image/png', bufferView: 7 }],
    textures: [{ source: 0 }],
    materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }],
    nodes: [{ name: 'hips' }, { name: 'face', skin: 0, mesh: 0 }],
    skins: [{ joints: [0], inverseBindMatrices: 3 }],
    meshes: [
      {
        primitives: [
          { material: 0, attributes: { POSITION: 0 }, indices: 1, targets: [{ POSITION: 2 }] },
        ],
      },
    ],
    accessors: [
      { type: 'VEC3', count: 1024, componentType: 5126, bufferView: 0 },
      { type: 'SCALAR', count: 3, componentType: 5123, bufferView: 1 },
      {
        type: 'VEC3',
        count: 1024,
        componentType: 5126,
        sparse: { count: 1, indices: { bufferView: 2, componentType: 5123 }, values: { bufferView: 3 } },
      },
      { type: 'MAT4', count: 1, componentType: 5126, bufferView: 4 },
      { type: 'SCALAR', count: 2, componentType: 5126, bufferView: 5 },
      { type: 'VEC3', count: 2, componentType: 5126, bufferView: 6 },
    ],
    animations: [
      {
        name: 'stand',
        channels: [{ sampler: 0, target: { node: 0, path: 'translation' } }],
        samplers: [{ input: 4, output: 5 }],
      },
    ],
  };
  const source = glb(doc, Buffer.concat(parts.flatMap((b) => [b, Buffer.alloc(-b.length & 3)])));
  const hash = createHash('sha256').update(source).digest('hex');
  const file = await packKnight(source);
  const { json: out, data } = unpack(file);
  assert.equal(out.asset.extras.sourceGLBSHA256, hash);
  assert.equal(out.asset.extras.sourceRecordSHA256, doc.asset.extras.recordSHA256);
  assert.equal(out.asset.extras.recordSHA256, undefined);
  assert.deepEqual(out.nodes, doc.nodes);
  assert.deepEqual(out.skins[0].joints, [0]);
  assert.deepEqual(out.animations[0].channels, doc.animations[0].channels);
  assert.deepEqual(out.materials, doc.materials);
  assert.equal(out.images.length, 1);
  const morph = out.meshes[0].primitives[0].targets[0].POSITION;
  const view = out.bufferViews[out.accessors[morph].bufferView];
  const ext = view.extensions.EXT_meshopt_compression;
  const raw = Buffer.alloc(view.byteLength);
  await MeshoptDecoder.ready;
  MeshoptDecoder.decodeGltfBuffer(
    raw,
    ext.count,
    ext.byteStride,
    data.subarray(ext.byteOffset, ext.byteOffset + ext.byteLength),
    ext.mode,
  );
  for (const [j, v] of values.entries())
    assert(Math.abs(raw.readFloatLE(517 * 12 + 4 * j) - v) < 0.00001);
  assert.equal(raw.readFloatLE(516 * 12), 0);
  assert.equal(createHash('sha256').update(source).digest('hex'), hash);
  assert(file.length < source.length);

  // North Road hides a second copy of the skin beneath the tunic.
  doc.meshes.unshift(structuredClone(doc.meshes[0]));
  doc.skins.unshift(structuredClone(doc.skins[0]));
  doc.nodes[1].mesh = doc.nodes[1].skin = 1;
  doc.nodes.push({ name: 'flesh under cloth', mesh: 0, skin: 0 });
  doc.animations[0].channels.push({ sampler: 1, target: { node: 2, path: 'weights' } });
  doc.animations[0].samplers.push({ input: 4, output: 4 });
  const dressed = parse(await packKnight(glb(doc, unpack(source).data)));
  assert.equal(dressed.meshes.length, 1);
  assert.equal(dressed.skins.length, 1);
  assert.deepEqual(dressed.nodes[1], out.nodes[1]);
  assert.equal(dressed.nodes[2].mesh, undefined);
  assert.deepEqual(dressed.animations[0].channels, out.animations[0].channels);
  assert.equal(dressed.animations[0].samplers.length, 1);
});

test('add missing tangent frames without reordering imported face vertices or touching existing frames', () => {
  const parts = [
    new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
    new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
    new Float32Array([0, 0, 1, 0, 0, 1]),
    new Uint16Array([0, 1, 2]),
  ];
  const source = glb(
    {
      asset: { version: '2.0' },
      buffers: [{ byteLength: 104 }],
      bufferViews: parts.map((p, i) => ({
        buffer: 0,
        byteOffset: [0, 36, 72, 96][i],
        byteLength: p.byteLength,
      })),
      accessors: parts.map((_p, i) => ({
        bufferView: i,
        count: 3,
        componentType: i === 3 ? 5123 : 5126,
        type: ['VEC3', 'VEC3', 'VEC2', 'SCALAR'][i],
      })),
      materials: [{ normalTexture: { index: 0 } }],
      meshes: [
        {
          primitives: [
            { attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 }, indices: 3, material: 0 },
          ],
        },
      ],
    },
    Buffer.concat([...parts.map((p) => Buffer.from(p.buffer)), Buffer.alloc(2)]),
  );
  const result = addMissingTangents(source);
  const { json, data } = unpack(result);
  assert.deepEqual(data.subarray(0, 104), unpack(source).data);
  assert.equal(json.meshes[0].primitives[0].attributes.TANGENT, 4);
  assert.deepEqual(
    [...new Float32Array(data.buffer, data.byteOffset + 104, 12)],
    Array(3).fill([1, 0, 0, 1]).flat(),
  );
  assert.deepEqual(addMissingTangents(result), result);
});
