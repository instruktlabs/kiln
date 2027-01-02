import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { BufferAttribute, BufferGeometry, MathUtils, Matrix3, Matrix4, Vector3 } from 'three';
import { compress } from '../lib/file/pack.js';
import { stitch } from '../scenes/north-road/stitch.mjs';
import { panel } from '../scenes/north-road/yoke.js';
import { addMissingTangents } from './rider-tangents.mjs';

// Gallery-only derivative. Keep the source rig, all animation samplers and
// expression targets. Rigid armour follows its original joint with one weight.
// Animated non-bone parents (face, scabbard and sword) retain their own draws.
export async function packKnight(source) {
  const original = source;
  source = addMissingTangents(source);
  const end = 20 + source.readUInt32LE(12);
  const doc = JSON.parse(source.subarray(20, end));
  const data = source.subarray(end + 8);
  const parts = doc.bufferViews.map((v) =>
    data.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength),
  );
  const hash = doc.asset.extras.recordSHA256;
  if (!hash || !doc.skins?.[0] || doc.bufferViews.some((v) => v.byteStride || v.buffer !== 0))
    throw Error('Expected an uncompressed Kiln knight');
  doc.asset.extras = {
    sourceRecordSHA256: hash,
    sourceGLBSHA256: createHash('sha256').update(original).digest('hex'),
  };
  if (doc.images?.length) {
    omitUndercloth(doc);
    galleryPose(doc, read, attribute);
    return packTextured(doc, parts);
  }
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

// The textured build already batches the armour and face. Preserve each
// vertex, joint, clip and material reference. Meshopt works best on dense
// differences, including the zero runs between sparse expression deltas.
async function packTextured(doc, parts) {
  const visited = new Set();
  function reduce(id, step) {
    if (visited.has(id)) return;
    visited.add(id);
    const a = doc.accessors[id];
    if (a.componentType !== 5126 || a.byteOffset) throw Error('Expected contiguous Kiln floats');
    const width = { VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
    const values = new Float32Array(a.count * width);
    if (a.bufferView !== undefined) {
      const b = parts[a.bufferView];
      values.set(new Float32Array(b.buffer, b.byteOffset, b.length / 4));
    }
    if (a.sparse) {
      const { indices, values: changes, count } = a.sparse,
        b = parts[indices.bufferView],
        v = parts[changes.bufferView];
      const Type = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array }[indices.componentType];
      const rows = new Type(b.buffer, b.byteOffset + (indices.byteOffset ?? 0), count);
      const deltas = new Float32Array(v.buffer, v.byteOffset + (changes.byteOffset ?? 0), count * width);
      for (const [i, k] of rows.entries())
        values.set(deltas.subarray(i * width, (i + 1) * width), k * width);
      delete a.sparse;
    }
    const rounded = (n) => (step ? Math.round(n * step) / step : n);
    for (let i = 0; i < values.length; i++) values[i] = rounded(values[i]);
    if (a.min) a.min = a.min.map(rounded);
    if (a.max) a.max = a.max.map(rounded);
    a.bufferView = parts.push(Buffer.from(values.buffer)) - 1;
    doc.bufferViews.push({ buffer: 0, byteLength: values.byteLength, target: 34962 });
  }
  for (const m of doc.meshes)
    for (const p of m.primitives) {
      for (const [key, id] of Object.entries(p.attributes)) {
        const step = { NORMAL: 16384, TANGENT: 16384 }[key];
        if (step) reduce(id, step);
      }
      for (const t of p.targets ?? [])
        for (const [key, id] of Object.entries(t)) reduce(id, key === 'POSITION' ? 0 : 4096);
    }
  for (const image of doc.images) {
    const i = image.bufferView;
    const texture = sharp(parts[i]);
    const { width, height, hasAlpha } = await texture.metadata();
    if (Math.max(width, height) <= 512) continue;
    const resized = texture.resize(1024, 1024, { fit: 'inside', withoutEnlargement: true });
    const bytes = await (hasAlpha
      ? resized.png()
      : resized.jpeg({ quality: 85, chromaSubsampling: '4:4:4' })
    ).toBuffer();
    if (bytes.length >= parts[i].length) continue;
    image.mimeType = hasAlpha ? 'image/png' : 'image/jpeg';
    parts[i] = bytes;
    doc.bufferViews[i].byteLength = bytes.length;
  }
  // Outer and under-cloth skin share many identical attributes.
  const shared = new Map();
  for (const m of doc.meshes)
    for (const p of m.primitives)
      for (const attrs of [p.attributes, ...(p.targets ?? [])]) {
        for (const [key, id] of Object.entries(attrs)) {
          const { bufferView, ...metadata } = doc.accessors[id];
          const hash = createHash('sha256').update(parts[bufferView]).digest('hex');
          const match = [key, JSON.stringify(metadata), hash].join(':');
          if (shared.has(match)) attrs[key] = shared.get(match);
          else shared.set(match, id);
        }
      }
  return compress(compact(doc, parts));
}

// The independent viewer has no world cloth simulation. Use the same
// tailoring pattern in the rest pose. Keep the neck fastenings and the
// thickness of the facing. Original skin weights and animation remain.
function galleryPose(doc, read, attribute) {
  const node = doc.nodes.find((n) => n.name === 'cloak' && n.skin !== undefined);
  if (!node) return;
  const skin = doc.skins[node.skin],
    neck = skin.joints.findIndex((i) => doc.nodes[i].name === 'neck');
  const origin = new Vector3().setFromMatrixPosition(
    new Matrix4().fromArray(read(skin.inverseBindMatrices), neck * 16).invert(),
  );
  const p = doc.meshes[node.mesh].primitives[0],
    a = p.attributes;
  const pos = read(a.POSITION).slice(),
    indices = read(p.indices);
  const { map, nx, ny } = stitch(indices, pos.length / 3);
  const centres = Array.from({ length: nx * ny }, () => new Vector3()),
    count = new Uint16Array(nx * ny);
  const v = new Vector3();
  for (const [i, k] of map.entries()) {
    centres[k].add(v.fromArray(pos, i * 3));
    count[k]++;
  }
  for (const [k, c] of centres.entries()) c.divideScalar(count[k]);
  for (const [i, k] of map.entries()) {
    const y = Math.floor(k / nx);
    const target = panel((k % nx) / (nx - 1), y / (ny - 1)).add(origin);
    target.z -= 0.205 * MathUtils.smoothstep(y, 15, 72);
    v.fromArray(pos, i * 3)
      .addScaledVector(target.sub(centres[k]), MathUtils.smoothstep(y, 1, 14))
      .toArray(pos, i * 3);
  }
  const g = new BufferGeometry();
  g.setIndex(new BufferAttribute(indices, 1));
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('uv', new BufferAttribute(read(a.TEXCOORD_0), 2));
  g.computeVertexNormals();
  g.computeTangents();
  a.POSITION = attribute(pos, 3, false, true);
  a.NORMAL = attribute(g.attributes.normal.array, 3);
  a.TANGENT = attribute(g.attributes.tangent.array, 4);
  // These shapes record cloth travel during the draw. Average over the
  // row to retain the swing and keep the new loose drape free of pinches.
  for (const t of p.targets) {
    const motion = read(t.POSITION),
      rows = Array.from({ length: ny }, () => new Vector3());
    for (const [i, k] of map.entries())
      rows[Math.floor(k / nx)].addScaledVector(v.fromArray(motion, i * 3), 0.32 / (nx * count[k]));
    const delta = motion.slice();
    for (const [i, k] of map.entries()) {
      const row = Math.floor(k / nx);
      v.copy(rows[row])
        .multiplyScalar(MathUtils.smoothstep(row, 9, 38))
        .toArray(delta, i * 3);
    }
    t.POSITION = attribute(delta, 3, false, true);
    const posed = new BufferGeometry();
    posed.setIndex(g.index);
    posed.setAttribute(
      'position',
      new BufferAttribute(
        pos.map((x, i) => x + delta[i]),
        3,
      ),
    );
    posed.computeVertexNormals();
    t.NORMAL = attribute(
      posed.attributes.normal.array.map((x, i) => x - g.attributes.normal.array[i]),
      3,
    );
  }
}

// Leave node numbers stable. Discard the hidden duplicate body's geometry,
// its private skin and the duplicate weight channel on each clip.
function omitUndercloth(doc) {
  const id = doc.nodes.findIndex((n) => n.name === 'flesh under cloth');
  if (id < 0) return;
  const hidden = doc.nodes[id];
  for (const [key, list] of [
    ['mesh', doc.meshes],
    ['skin', doc.skins],
  ]) {
    const index = hidden[key];
    delete hidden[key];
    if (index === undefined || doc.nodes.some((n) => n[key] === index)) continue;
    list.splice(index, 1);
    for (const n of doc.nodes) if (n[key] > index) n[key]--;
  }
  for (const animation of doc.animations) {
    animation.channels = animation.channels.filter((c) => c.target.node !== id);
    const old = animation.samplers;
    animation.samplers = animation.channels.map((c, i) => {
      const s = old[c.sampler];
      c.sampler = i;
      return s;
    });
  }
}
