import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { Matrix3, Matrix4, Vector3 } from 'three';

// Gallery-only derivative. Keep the source rig, all animation samplers and
// expression targets. Rigid armour follows its original joint with one weight.
// Animated non-bone parents (face, scabbard and sword) retain their own draws.
export async function packKnight(source) {
  const end = 20 + source.readUInt32LE(12);
  const doc = JSON.parse(source.subarray(20, end));
  const data = source.subarray(end + 8);
  const parts = doc.bufferViews.map((v) =>
    data.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength),
  );
  const hash = doc.asset.extras.recordSHA256;
  if (!hash || !doc.skins?.[0] || doc.images || doc.bufferViews.some((v) => v.byteStride))
    throw Error('Expected an uncompressed Kiln knight');
  doc.asset.extras = {
    sourceRecordSHA256: hash,
    sourceGLBSHA256: createHash('sha256').update(source).digest('hex'),
  };
  function read(id) {
    const a = doc.accessors[id],
      b = parts[a.bufferView];
    if (a.byteOffset || a.sparse) throw Error('Expected contiguous knight attributes');
    const C = { 5126: Float32Array, 5123: Uint16Array, 5125: Uint32Array }[a.componentType];
    return new C(b.buffer, b.byteOffset, b.length / C.BYTES_PER_ELEMENT);
  }
  function view(bytes, target) {
    const i = parts.push(bytes) - 1;
    doc.bufferViews.push({ buffer: 0, byteLength: bytes.length, target });
    return i;
  }
  function attribute(values, width, short = false, bounds = false) {
    const array = short ? new Uint16Array(values) : new Float32Array(values);
    const record = {
      bufferView: view(Buffer.from(array.buffer), width === 1 ? 34963 : 34962),
      componentType: short ? 5123 : 5126,
      count: array.length / width,
      type: ['', 'SCALAR', 'VEC2', 'VEC3', 'VEC4'][width],
    };
    if (bounds) {
      record.min = Array(width).fill(Infinity);
      record.max = Array(width).fill(-Infinity);
      for (const [i, v] of array.entries()) {
        const k = i % width;
        record.min[k] = Math.min(record.min[k], v);
        record.max[k] = Math.max(record.max[k], v);
      }
    }
    return doc.accessors.push(record) - 1;
  }
  const parents = new Map();
  for (const [id, n] of doc.nodes.entries())
    for (const child of n.children ?? []) parents.set(child, id);
  const skin = doc.skins[0],
    ibm = read(skin.inverseBindMatrices);
  const groups = new Map(),
    palette = new Map(),
    oldMaterials = doc.materials,
    oldMeshes = doc.meshes;
  const kept = new Map();
  doc.meshes = [];
  doc.materials = [];
  for (const [id, n] of doc.nodes.entries()) {
    if (n.mesh === undefined) continue;
    const mesh = oldMeshes[n.mesh];
    const p = mesh.primitives[0],
      m = oldMaterials[p.material];
    if (mesh.primitives.length !== 1) throw Error('Expected single-surface pieces');
    if (n.skin !== undefined || p.targets || m.extensions) {
      if (!kept.has(p.material)) kept.set(p.material, doc.materials.push(m) - 1);
      n.mesh = doc.meshes.push({ ...mesh, primitives: [{ ...p, material: kept.get(p.material) }] }) - 1;
      continue;
    }
    if (
      n.children?.length ||
      n.translation ||
      n.rotation ||
      n.scale ||
      m.alphaMode ||
      Object.keys(p.attributes).some((k) => !['POSITION', 'NORMAL'].includes(k)) ||
      doc.animations.some((a) => a.channels.some((c) => c.target.node === id))
    )
      throw Error('Unsupported rigid attachment ' + n.name);
    const parent = parents.get(id),
      joint = skin.joints.indexOf(parent);
    if (parent === undefined) throw Error('Unattached piece');
    const key = (joint < 0 ? parent : 'rig') + '/' + !!m.doubleSided;
    if (!groups.has(key))
      groups.set(key, { parent: joint < 0 ? parent : null, double: !!m.doubleSided, entries: [] });
    if (!palette.has(p.material)) palette.set(p.material, palette.size);
    groups.get(key).entries.push({ n, p, joint });
    delete n.mesh;
  }
  const pixels = [];
  for (const index of palette.keys()) {
    const { roughnessFactor, metallicFactor } = oldMaterials[index].pbrMetallicRoughness;
    if (![roughnessFactor, metallicFactor].every(Number.isFinite)) throw Error('Missing paint');
    pixels.push(255, Math.round(255 * roughnessFactor), Math.round(255 * metallicFactor));
  }
  const image = await sharp(Buffer.from(pixels), {
    raw: { width: palette.size, height: 1, channels: 3 },
  })
    .png()
    .toBuffer();
  doc.images = [{ mimeType: 'image/png', bufferView: view(image) }];
  doc.textures = [{ source: 0, sampler: 0 }];
  doc.samplers = [{ magFilter: 9728, minFilter: 9728, wrapS: 33071, wrapT: 33071 }];
  const paints = new Map();
  for (const { parent, double, entries } of groups.values()) {
    const xyz = [],
      norm = [],
      colors = [],
      uv = [],
      weights = [],
      bones = [],
      indices = [],
      pieces = [];
    for (const { n, p, joint } of entries) {
      const matrix = new Matrix4();
      if (n.matrix) matrix.fromArray(n.matrix);
      if (joint >= 0) matrix.premultiply(new Matrix4().fromArray(ibm, joint * 16).invert());
      const normal = new Matrix3().getNormalMatrix(matrix);
      const pos = read(p.attributes.POSITION),
        ns = read(p.attributes.NORMAL),
        ix = read(p.indices);
      const start = xyz.length / 3,
        v = new Vector3();
      const rgb = oldMaterials[p.material].pbrMetallicRoughness.baseColorFactor.slice(0, 3);
      for (let j = 0; j < pos.length; j += 3) {
        xyz.push(...v.fromArray(pos, j).applyMatrix4(matrix).toArray());
        norm.push(...v.fromArray(ns, j).applyNormalMatrix(normal).toArray());
        colors.push(...rgb);
        uv.push((palette.get(p.material) + 0.5) / palette.size, 0.5);
        if (joint >= 0) {
          weights.push(1, 0, 0, 0);
          bones.push(joint, 0, 0, 0);
        }
      }
      pieces.push({ name: n.name, first: indices.length, count: ix.length });
      const flip = matrix.determinant() < 0;
      for (let k = 0; k < ix.length; k += 3)
        indices.push(start + ix[k], start + ix[k + (flip ? 2 : 1)], start + ix[k + (flip ? 1 : 2)]);
    }
    if (xyz.length / 3 > 65535) throw Error('Split oversized armour group');
    if (!paints.has(double))
      paints.set(
        double,
        doc.materials.push({
          name: double ? 'Plate edges' : 'Solid fittings',
          doubleSided: double,
          pbrMetallicRoughness: { metallicRoughnessTexture: { index: 0 } },
        }) - 1,
      );
    const attributes = {
      POSITION: attribute(xyz, 3, false, true),
      NORMAL: attribute(norm, 3),
      COLOR_0: attribute(colors, 3),
      TEXCOORD_0: attribute(uv, 2),
    };
    if (parent === null) {
      attributes.JOINTS_0 = attribute(bones, 4, true);
      attributes.WEIGHTS_0 = attribute(weights, 4);
    }
    const mesh =
      doc.meshes.push({
        primitives: [{ attributes, material: paints.get(double), indices: attribute(indices, 1, true) }],
        extras: { pieces },
      }) - 1;
    const id =
      doc.nodes.push({ name: 'fittings_' + mesh, mesh, skin: parent === null ? 0 : undefined }) - 1;
    if (parent === null) doc.scenes[doc.scene].nodes.push(id);
    else doc.nodes[parent].children.push(id);
  }
  return compact(doc, parts);
}

// Retain only referenced accessors and image bytes. Node IDs do not change.
function compact(doc, parts) {
  const views = doc.bufferViews,
    accessors = doc.accessors;
  doc.bufferViews = [];
  doc.accessors = [];
  let offset = 0;
  const segments = [],
    remapped = new Map(),
    used = new Map();
  function view(id) {
    if (!used.has(id)) {
      const bytes = parts[id],
        pad = -bytes.length & 3;
      used.set(id, doc.bufferViews.push({ ...views[id], byteOffset: offset }) - 1);
      segments.push(bytes, Buffer.alloc(pad));
      offset += bytes.length + pad;
    }
    return used.get(id);
  }
  function use(id) {
    if (!remapped.has(id)) {
      const a = accessors[id];
      remapped.set(id, doc.accessors.push({ ...a, bufferView: view(a.bufferView) }) - 1);
    }
    return remapped.get(id);
  }
  for (const mesh of doc.meshes)
    for (const p of mesh.primitives) {
      for (const attrs of [p.attributes, ...(p.targets ?? [])])
        for (const k of Object.keys(attrs)) attrs[k] = use(attrs[k]);
      p.indices = use(p.indices);
    }
  for (const skin of doc.skins) skin.inverseBindMatrices = use(skin.inverseBindMatrices);
  for (const a of doc.animations)
    for (const s of a.samplers) {
      s.input = use(s.input);
      s.output = use(s.output);
    }
  for (const image of doc.images) image.bufferView = view(image.bufferView);
  doc.buffers = [{ byteLength: offset }];
  const text = Buffer.from(JSON.stringify(doc));
  const json = Buffer.concat([text, Buffer.alloc(-text.length & 3, 32)]);
  const header = Buffer.alloc(20),
    bin = Buffer.alloc(8);
  header.write('glTF');
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(28 + json.length + offset, 8);
  header.writeUInt32LE(json.length, 12);
  header.write('JSON', 16);
  bin.writeUInt32LE(offset);
  bin.write('BIN', 4);
  return Buffer.concat([header, json, bin, ...segments]);
}
