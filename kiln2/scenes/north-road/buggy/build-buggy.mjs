// The North Road derivative of examples/buggy. Inputs are the two uncompressed
// program builds. Keep the rig calculation identical to the controller's.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { rig } from './rig.js';

const V = T.Vector3;
const world = (o) => o.getWorldPosition(new V());
const sourceName = (o) => o.userData.name ?? o.name;
const ext = 'EXT_meshopt_compression';
const coat = 'KHR_materials_clearcoat';
const tags = ['front_right', 'front_left', 'rear_right', 'rear_left'];
const binType = 0x004e4942;
const align = (n) => Math.ceil(n / 4) * 4;

function unpack(bytes) {
  if (
    bytes.readUInt32LE(0) !== 0x46546c67 ||
    bytes.readUInt32LE(4) !== 2 ||
    bytes.readUInt32LE(8) !== bytes.length
  )
    throw Error('Expected a binary glTF 2 program build');
  const end = 20 + bytes.readUInt32LE(12),
    g = JSON.parse(bytes.toString('utf8', 20, end));
  if (
    g.buffers.length !== 1 ||
    g.buffers[0].uri ||
    g.images?.length ||
    bytes.readUInt32LE(end + 4) !== binType
  )
    throw Error('Expected a raw self-contained program GLB with plain paints');
  return { g, bin: bytes.subarray(end + 8) };
}
function pack(g, bin) {
  const json = Buffer.from(JSON.stringify(g));
  const result = Buffer.alloc(28 + align(json.length) + align(bin.length));
  [0x46546c67, 2, result.length, align(json.length), 0x4e4f534a].forEach((n, i) => {
    result.writeUInt32LE(n, i * 4);
  });
  json.copy(result, 20);
  const end = 20 + align(json.length);
  result.fill(32, 20 + json.length, end);
  result.writeUInt32LE(align(bin.length), end);
  result.writeUInt32LE(binType, end + 4);
  bin.copy(result, end + 8);
  return result;
}
function pedalBox(bytes) {
  const { g, bin } = unpack(bytes);
  for (const [name, x] of [
    ['gas', -0.069],
    ['brake', 0.162],
  ]) {
    const pins = g.nodes.filter((n) => n.name === `${name}_pivot`);
    const pivot = pins[0];
    if (
      pins.length !== 1 ||
      !pivot.translation ||
      new V(...pivot.translation).distanceTo(new V(x, 0.023, 0)) > 0.00001 ||
      !pivot.children?.some((i) => g.nodes[i].name === name)
    )
      throw Error(`pedals.js changed the ${name} hinge`);
    pivot.name = `rack_${name}_turns`;
  }
  return pack(g, bin);
}

// Use one texel per paint, shared by the still geometry and all moving joints.
// Keep authored roughness and metal rather than averaging across a wheel.
async function writer(paints) {
  const data = [],
    nodes = [],
    materials = [],
    meshes = [],
    accessors = [],
    bufferViews = [],
    images = [],
    textures = [],
    animations = [];
  const g = {
    asset: { version: '2.0', generator: 'Kiln 2 / North Road buggy' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes,
    materials,
    meshes,
    accessors,
    bufferViews,
    images,
    textures,
    animations,
    samplers: [{ magFilter: 9728, minFilter: 9728, wrapS: 33071, wrapT: 33071 }],
    extensionsUsed: [ext, coat, 'KHR_materials_emissive_strength'],
    extensionsRequired: [ext],
  };
  let offset = 0,
    decoded = 0;
  function append(bytes) {
    const segment = { buffer: 0, byteOffset: offset, byteLength: bytes.length };
    data.push(bytes, Buffer.alloc(align(bytes.length) - bytes.length));
    offset += align(bytes.length);
    return segment;
  }
  for (const palette of [
    paints.flatMap((m) =>
      new T.Color(m.color)
        .convertLinearToSRGB()
        .toArray()
        .map((x) => Math.round(255 * x)),
    ),
    paints.flatMap((m) => [255, Math.round(255 * m.roughness), Math.round(255 * m.metalness)]),
  ]) {
    const png = await sharp(Buffer.from(palette), {
      raw: { width: paints.length, height: 1, channels: 3 },
    })
      .png()
      .toBuffer();
    textures.push({ sampler: 0, source: images.length });
    images.push({
      mimeType: 'image/png',
      bufferView: bufferViews.push(append(png)) - 1,
    });
  }
  const pbr = {
    baseColorTexture: { index: 0 },
    metallicRoughnessTexture: { index: 1 },
  };
  materials.push(
    { name: 'Paints', pbrMetallicRoughness: pbr },
    {
      name: 'Bonnet',
      pbrMetallicRoughness: pbr,
      extensions: {
        [coat]: { clearcoatFactor: 1, clearcoatRoughnessFactor: 0.11 },
      },
    },
    {
      name: 'Glass',
      alphaMode: 'BLEND',
      doubleSided: true,
      pbrMetallicRoughness: { ...pbr, baseColorFactor: [1, 1, 1, 0.2] },
    },
    {
      name: 'Bulbs',
      pbrMetallicRoughness: pbr,
      extensions: { KHR_materials_emissive_strength: { emissiveStrength: 2.5 } },
      emissiveFactor: [1, 1, 1],
      emissiveTexture: { index: 0 },
    },
  );
  function accessor(array, width, mode, bounds = false, bits = 0) {
    const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
    const count = array.length / width,
      byteStride = width * array.BYTES_PER_ELEMENT;
    let view;
    if (mode) {
      // Float positions lie on a 1/65536 m grid. Leave the refitted wire
      // positions alone to retain exact end coordinates and accessor bounds.
      const filtered = bits
        ? MeshoptEncoder.encodeFilterExp(array, count, byteStride, bits, 'SharedComponent')
        : bytes;
      const enc = MeshoptEncoder.encodeGltfBuffer(filtered, count, byteStride, mode);
      view = {
        buffer: 1,
        byteOffset: decoded,
        byteLength: bytes.length,
        extensions: {
          [ext]: { ...append(enc), byteStride, count, mode, filter: bits ? 'EXPONENTIAL' : undefined },
        },
      };
      if (mode === 'ATTRIBUTES') view.byteStride = byteStride;
      decoded += align(bytes.length);
    } else view = append(bytes);
    const a = {
      bufferView: bufferViews.push(view) - 1,
      count,
      componentType: array instanceof Float32Array ? 5126 : array instanceof Uint16Array ? 5123 : 5125,
      type: ['', 'SCALAR', 'VEC2', 'VEC3', 'VEC4'][width],
    };
    if (bounds) {
      a.min = Array(width).fill(Infinity);
      a.max = Array(width).fill(-Infinity);
      for (let i = 0; i < array.length; i++) {
        const j = i % width;
        a.min[j] = Math.min(a.min[j], array[i]);
        a.max[j] = Math.max(a.max[j], array[i]);
      }
    }
    return accessors.push(a) - 1;
  }
  const encoded = [];
  function geometry(mesh, material) {
    const geom = mesh.geometry;
    const a = geom.attributes;
    // Only byte-identical local meshes may share an index. In particular,
    // never alias the two handed wheel shapes or different coil morphs.
    const bytes = [
      geom.index,
      a.position,
      a.normal,
      a.tangent,
      a.uv,
      geom.morphAttributes.position?.[0],
    ].map((attr) => {
      if (!attr) return null;
      const x = attr.array;
      return Buffer.from(x.buffer, x.byteOffset, x.byteLength);
    });
    const found = encoded.findIndex(
      (m) =>
        m.material === material &&
        bytes.every((x, i) => (x && m.bytes[i] ? x.equals(m.bytes[i]) : x === m.bytes[i])),
    );
    if (found !== -1) return found;
    encoded.push({ material, bytes });
    const attributes = {};
    for (const [id, key] of [
      ['POSITION', 'position'],
      ['NORMAL', 'normal'],
      ['TANGENT', 'tangent'],
      ['TEXCOORD_0', 'uv'],
    ]) {
      if (a[key])
        attributes[id] = accessor(
          a[key].array,
          a[key].itemSize,
          'ATTRIBUTES',
          id === 'POSITION',
          id === 'POSITION'
            ? geom.morphAttributes.position
              ? 0
              : 19
            : id === 'TEXCOORD_0'
              ? 0
              : id === 'TANGENT'
                ? 15
                : 16,
        );
    }
    const prim = {
      attributes,
      material,
      indices: accessor(geom.index.array, 1, 'TRIANGLES'),
    };
    const out = { primitives: [prim] };
    if (geom.morphAttributes.position) {
      prim.targets = [
        {
          POSITION: accessor(geom.morphAttributes.position[0].array, 3, 'ATTRIBUTES', true),
        },
      ];
      out.weights = [0];
    }
    return meshes.push(out) - 1;
  }
  function finish() {
    g.buffers = [
      { byteLength: offset },
      { byteLength: decoded, extensions: { [ext]: { fallback: true } } },
    ];
    return pack(g, Buffer.concat(data));
  }
  return { nodes, meshes, animations, geometry, accessor, finish };
}

// Build the exported joint hierarchy from the *placed* program. The frames
// stay axis-aligned in bind pose, including on the mirrored half.
function assemble(root, paints, palette) {
  const scene = new T.Group();
  scene.name = 'buggy';
  const labels = new Map(),
    bundles = new Map(),
    springs = new Map();
  const named = (p, ...names) => p.children.find((o) => names.includes(sourceName(o)));
  function pivot(parent, name, point) {
    const o = new T.Group();
    o.name = name;
    o.position.copy(point).sub(world(parent));
    parent.add(o);
    return o;
  }
  function fixed(src, name, parent, at) {
    if (!src) throw Error(`Missing buggy part ${name}`);
    const o = pivot(parent, name, at);
    labels.set(src, `${name}_wheels`);
    bundles.set(`${name}_wheels`, { parent: o, pieces: [], material: 0 });
    return o;
  }
  function bucket(name, material, parent = scene) {
    bundles.set(name, { parent, material, pieces: [] });
  }
  bucket('buggy_frame,', 0);
  bucket('buggy_coated', 1);
  bucket('buggy_glass', 2);
  bucket('buggy_glow', 3);
  bucket('driver_rails', 0);
  const steering = named(root, 'steer', 'steering');
  const chassis = named(root, 'chassis', 'frame');
  if (!steering || !chassis) throw Error('Expected buggy.js with steering and chassis');
  const rackPart = named(steering, 'rack'),
    rimPart = named(steering, 'wheel', 'handwheel');
  if (!rackPart || !rimPart) throw Error('Missing steering.js rack or rim');
  const rack = fixed(rackPart, 'rack_front', scene, world(rackPart.children[0]));
  fixed(rimPart, 'wheel_front_right', scene, world(rimPart));
  const corners = root.children.filter((o) => named(o, 'knuckle'));
  if (corners.length !== 4) throw Error('Expected four buggy corners');
  const mapped = new Set();
  for (const corner of corners) {
    const knuckle = named(corner, 'knuckle'),
      low = named(knuckle, 'lowBall');
    const tyre = named(knuckle, 'one', 'wheel') ?? knuckle.children.find((o) => named(o, 'tyre'));
    if (!low || !tyre) throw Error('Missing buggy lowBall or wheel');
    const hub = world(tyre),
      front = hub.z > 0;
    const tag = (front ? 'front_' : 'rear_') + (hub.x > 0 ? 'right' : 'left');
    if (
      mapped.has(tag) ||
      Math.abs(Math.abs(hub.x) - 0.755) > 0.001 ||
      Math.abs(hub.y - 0.36) > 0.001 ||
      Math.abs(Math.abs(hub.z) - 1.15) > 0.001
    )
      throw Error(`Unexpected buggy hub placement ${tag}: ${hub.toArray()}`);
    mapped.add(tag);
    // During a mirrored copy variable names may coalesce to the same name
    // (two wishbones and four bolts). The low and high pins are selected by
    // their actual mounting positions, independent of sibling ordering.
    const pins = corner.children
      .map((o) => named(o, 'pin'))
      .filter(Boolean)
      .map(world)
      .filter((p) => p.z > hub.z)
      .sort((a, b) => a.y - b.y);
    if (pins.length !== 2) throw Error(`Missing arm mounts at ${tag}`);
    const arms = corner.children.filter((o) => named(o, 'cup'));
    const lo = named(corner, 'lower') ?? arms.find((o) => named(o, 'foot'));
    const hi = named(corner, 'upper') ?? arms.find((o) => o !== lo);
    const lower = fixed(lo, `lower_${tag}`, scene, pins[0]);
    fixed(hi, `upper_${tag}`, scene, pins[1]);
    const upright = fixed(knuckle, `knuckle_${tag}`, lower, world(low));
    fixed(tyre, `one_${tag}`, upright, hub);
    const tie = named(corner, 'tie'),
      shaft = named(corner, 'shaft'),
      damper = named(corner, 'damper'),
      spring = named(corner, 'spring');
    if (!tie || !shaft || !damper || !spring) throw Error(`Missing corner.js linkage at ${tag}`);
    fixed(tie, `tie_${tag}`, front ? rack : scene, world(named(tie, 'inner')));
    fixed(shaft, `shaft_${tag}`, lower, world(shaft));
    const top = fixed(damper, `damper_${tag}`, scene, world(damper));
    const key = `spring_damper_${tag}`;
    labels.set(spring, key);
    bucket(key, 0, top);
    springs.set(key, world(shaft).sub(world(damper)));
  }
  let rails = 0;
  function collect(o, label) {
    label = labels.get(o) ?? label;
    if (o.isMesh) {
      const color = `#${o.material.color.getHexString()}`;
      let name =
        label ??
        {
          '#a83a12': 'buggy_coated',
          '#45555a': 'buggy_glass',
          '#ffe9bd': 'buggy_glow',
        }[color] ??
        'buggy_frame,';
      // Identify each whole source tube before batching. The indices of the
      // tessellated cylinder sides and its caps may change between builds.
      if (name === 'buggy_frame,' && color === '#26282b') {
        const b = new T.Box3().setFromObject(o, true);
        const c = b.getCenter(new V());
        if (
          c.x > 0.53 &&
          c.x < 0.58 &&
          (Math.abs(c.y - 0.62) < 0.003 || Math.abs(c.y - 0.84) < 0.003) &&
          b.min.z < -0.3 &&
          b.max.z > 0.46 &&
          b.max.y - b.min.y < 0.04
        ) {
          name = 'driver_rails';
          rails++;
        }
      }
      bundles.get(name).pieces.push(o);
    }
    for (const child of o.children) collect(child, label);
  }
  collect(root);
  if (rails !== 2) throw Error(`Expected both driver side rails in frame.js, found ${rails}`);
  const materials = new Map();
  for (const [name, { parent, pieces, material }] of bundles) {
    if (!pieces.length) throw Error(`Empty buggy group ${name}`);
    const base = world(parent);
    const parts = pieces.map((o) =>
      pieceGeometry(o, base, palette.get(o.material), paints.length, name.endsWith('_wheels')),
    );
    const chunks = name === 'buggy_frame,' ? frameChunks(parts) : [parts];
    for (const [number, chunk] of chunks.entries()) {
      const geom = mergeGeometries(chunk);
      if (springs.has(name)) compressSpring(geom, springs.get(name));
      const m = new T.Mesh(geom);
      m.name = number ? `buggy_frame_${number}` : name;
      parent.add(m);
      materials.set(m, material);
    }
  }
  return { scene, materials };
}

// Frame and engine parts are rigid. Keep each part intact in a 16-bit index range.
export function frameChunks(parts) {
  const chunks = [];
  let count = 0;
  for (const part of parts) {
    const n = part.attributes.position.count;
    if (n > 65535) throw Error('A single buggy frame part needs wider indices');
    if (!chunks.length || count + n > 65535) {
      chunks.push([]);
      count = 0;
    }
    chunks.at(-1).push(part);
    count += n;
  }
  return chunks;
}

// The tread embossing has distinct vertices on almost coplanar faces.
// Weld only matching positions and paint on the same rubber part. Compare
// against a fixed seed so a sequence of small turns cannot round a corner.
export function joinRubber(g) {
  const { position, normal, uv } = g.attributes;
  const limit = Math.cos((10 * Math.PI) / 180);
  const cells = new Map(),
    groups = [],
    remap = [];
  for (let i = 0; i < position.count; i++) {
    const key = [position.getX(i), position.getY(i), position.getZ(i), uv.getX(i), uv.getY(i)].join('/');
    const n = new V().fromBufferAttribute(normal, i).normalize();
    if (!cells.has(key)) cells.set(key, []);
    const at = cells.get(key);
    let hit = at.find((v) => v.seed.dot(n) >= limit);
    if (!hit) {
      hit = { id: groups.length, source: i, seed: n, total: new V() };
      groups.push(hit);
      at.push(hit);
    }
    hit.total.add(n);
    remap.push(hit.id);
  }
  const p = [],
    norm = [],
    tex = [];
  for (const { source: i, total } of groups) {
    p.push(position.getX(i), position.getY(i), position.getZ(i));
    norm.push(...total.normalize().toArray());
    tex.push(uv.getX(i), uv.getY(i));
  }
  const out = new T.BufferGeometry();
  out.setAttribute('position', new T.Float32BufferAttribute(p, 3));
  out.setAttribute('normal', new T.Float32BufferAttribute(norm, 3));
  out.setAttribute('uv', new T.Float32BufferAttribute(tex, 2));
  out.setIndex(Array.from(g.index.array, (i) => remap[i]));
  return out;
}

function pieceGeometry(o, base, paint, count, moving) {
  const g = o.geometry.clone();
  for (const k of Object.keys(g.attributes))
    if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  const mat = new T.Matrix4().makeTranslation(-base.x, -base.y, -base.z).multiply(o.matrixWorld);
  g.applyMatrix4(mat);
  if (!g.attributes.normal) g.computeVertexNormals();
  const m = mergeVertices(g, 0.000001);
  const { position, normal } = m.attributes;
  let indices = new Uint32Array(m.index.array);
  if (mat.determinant() < 0)
    for (let k = 0; k < indices.length; k += 3) {
      const tmp = indices[k];
      indices[k] = indices[k + 1];
      indices[k + 1] = tmp;
    }
  if (indices.length >= 600) {
    // Bonnet and pressed wheel discs showed ripples at seams in the close
    // views. Preserve the normals there, even when the triangle count rises.
    const reflect = ['a83a12', 'a9a7a0', '45555a'].includes(o.material.color.getHexString());
    const w = reflect ? 0.1 : 0.002;
    [indices] = MeshoptSimplifier.simplifyWithAttributes(
      indices,
      position.array,
      3,
      normal.array,
      3,
      [w, w, w],
      null,
      Math.floor((indices.length * 0.25) / 3) * 3,
      reflect ? 0.00013 : 0.0004,
      reflect ? ['ErrorAbsolute', 'PreserveFolds'] : ['ErrorAbsolute', 'PreserveFolds', 'Permissive'],
    );
  }
  const [remap, n] = MeshoptEncoder.reorderMesh(indices, true, true);
  const p = new Float32Array(3 * n),
    norm = new Float32Array(3 * n),
    uv = new Float32Array(2 * n);
  const v = new V(),
    t = new V();
  for (let i = 0; i < remap.length; i++) {
    const j = remap[i];
    if (j >= n) continue;
    v.fromBufferAttribute(position, i);
    for (let k = 0; k < 3; k++) p[3 * j + k] = Math.round(v.getComponent(k) * 65536) / 65536;
    v.fromBufferAttribute(normal, i).normalize();
    if (!Number.isFinite(v.lengthSq()) || v.lengthSq() < 0.5)
      throw Error(`Invalid normal at ${sourceName(o)}`);
    for (let k = 0; k < 3; k++) norm[3 * j + k] = Math.round(v.getComponent(k) * 32768) / 32768;
    uv[2 * j] = (paint + 0.5) / count;
    uv[2 * j + 1] = 0.5;
  }
  const out = new T.BufferGeometry();
  out.setAttribute('position', new T.BufferAttribute(p, 3));
  out.setAttribute('normal', new T.BufferAttribute(norm, 3));
  out.setAttribute('uv', new T.BufferAttribute(uv, 2));
  out.setIndex(new T.BufferAttribute(indices, 1));
  if (!moving) return out;
  const wheel = o.material.color.getHexString() === '171718' ? joinRubber(out) : out;
  // Constant palette UVs have no gradient. Build an orthogonal tangent
  // from the final normal after welding the rubber.
  const normals = wheel.attributes.normal;
  const tan = new Float32Array(4 * normals.count);
  for (let j = 0; j < normals.count; j++) {
    v.fromBufferAttribute(normals, j);
    if (Math.abs(v.x) < 0.9) t.set(1, 0, 0);
    else t.set(0, 1, 0);
    t.cross(v).normalize();
    for (let k = 0; k < 3; k++) tan[4 * j + k] = Math.round(t.getComponent(k) * 32768) / 32768;
    tan[4 * j + 3] = 1;
  }
  wheel.setAttribute('tangent', new T.BufferAttribute(tan, 4));
  return wheel;
}

// The moving seat is 54 mm from the lower eye. The fixed cap ends 66 mm
// below the upper eye. Fit the two wire ends to those actual bearing faces.
function compressSpring(g, vector) {
  const length = vector.length(),
    axis = vector.clone().normalize();
  const pos = g.attributes.position,
    v = new V();
  let low = Infinity,
    high = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    const t = v.fromBufferAttribute(pos, i).dot(axis);
    low = Math.min(low, t);
    high = Math.max(high, t);
  }
  if (Math.abs(low - 0.066) > 0.015 || Math.abs(high - (length - 0.054)) > 0.015)
    throw Error(`Spring does not reach cap and seat: ${[low, high, length]}`);
  const delta = new T.BufferAttribute(new Float32Array(3 * pos.count), 3);
  for (let i = 0; i < pos.count; i++) {
    const t = v.fromBufferAttribute(pos, i).dot(axis);
    const u = (t - low) / (high - low);
    v.addScaledVector(axis, 0.066 + u * (length - 0.12) - t);
    pos.setXYZ(i, v.x, v.y, v.z);
    v.copy(axis).multiplyScalar(-0.08 * u);
    delta.setXYZ(i, v.x, v.y, v.z);
  }
  g.morphTargetsRelative = true;
  g.morphAttributes.position = [delta];
}

function clips(scene, out, ids) {
  const { apply, wheels } = rig(scene);
  const times = Float32Array.from({ length: 33 }, (_, i) => i / 32);
  const input = out.accessor(times, 1, null, true);
  function clip(name, update) {
    const channels = [],
      samplers = [],
      tracks = [];
    for (const [o, id] of ids) {
      if (o.morphTargetInfluences) tracks.push([o, id, 'weights', []]);
      else if (o.name === 'rack_front') tracks.push([o, id, 'translation', []]);
      else if (o !== scene && !o.isMesh) tracks.push([o, id, 'rotation', []]);
    }
    for (const t of times) {
      for (const w of wheels) {
        w.travel = 0;
        w.spin = 0;
      }
      update(t);
      for (const [o, , path, values] of tracks) {
        if (path === 'weights') values.push(o.morphTargetInfluences[0]);
        else if (path === 'translation') values.push(...o.position.toArray());
        else values.push(...o.quaternion.toArray());
      }
    }
    for (const [, node, path, values] of tracks) {
      const width = values.length / times.length;
      if (values.every((x, i) => Math.abs(x - values[i % width]) < 1e-7)) continue;
      if (!values.every(Number.isFinite)) throw Error(`Invalid ${name} track ${node}`);
      const output = out.accessor(new Float32Array(values), width);
      const sampler = samplers.push({ input, output, interpolation: 'LINEAR' }) - 1;
      channels.push({ sampler, target: { node, path } });
    }
    out.animations.push({ name, channels, samplers });
  }
  clip('steer', (t) => apply(2 * t - 1));
  for (const [i, tag] of tags.entries())
    clip(`bump ${tag.replace('_', ' ')}`, (t) => {
      wheels[i].travel = -0.1 + 0.21 * t;
      apply(0);
    });
  clip('roll', (t) => {
    for (const w of wheels) w.spin = 2 * Math.PI * t;
    apply(0);
  });
}

/** Write the two North Road files from a fresh build of buggy.js and pedals.js. */
export async function buildBuggy(components, destination) {
  for (const name of ['buggy', 'pedals'])
    if (!Buffer.isBuffer(components.get(name))) throw Error(`Missing ${name}.js program build`);
  const pedals = pedalBox(components.get('pedals'));
  const raw = components.get('buggy');
  const { g } = unpack(raw);
  if (g.nodes[g.scenes[g.scene ?? 0].nodes[0]].name !== 'buggy') throw Error('Expected buggy.js');
  await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
  const model = await new GLTFLoader().parseAsync(
    raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength),
    '',
  );
  model.scene.updateMatrixWorld(true);
  const paints = [],
    palette = new Map();
  let sourceTriangles = 0;
  model.scene.traverse((o) => {
    if (o.isMesh) {
      const m = o.material;
      let index = paints.findIndex(
        (p) => p.color.equals(m.color) && p.roughness === m.roughness && p.metalness === m.metalness,
      );
      if (index === -1) index = paints.push(m) - 1;
      palette.set(m, index);
      sourceTriangles += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3;
    }
  });
  const { scene, materials } = assemble(model.scene.children[0], paints, palette);
  const out = await writer(paints),
    ids = new Map();
  let triangles = 0;
  function add(o) {
    const node = { name: o.name };
    const id = out.nodes.push(node) - 1;
    ids.set(o, id);
    if (o.position.lengthSq()) node.translation = o.position.toArray();
    if (o.isMesh) {
      node.mesh = out.geometry(o, materials.get(o));
      triangles += o.geometry.index.count / 3;
    }
    if (o.children.length) node.children = o.children.map(add);
    return id;
  }
  add(scene);
  clips(scene, out, ids);
  const buggy = out.finish();
  await mkdir(destination, { recursive: true });
  await writeFile(join(destination, 'buggy-web.glb'), buggy);
  await writeFile(join(destination, 'pedals.glb'), pedals);
  return {
    sourceTriangles,
    triangles,
    meshInstances: materials.size,
    meshes: out.meshes.length,
    clips: out.animations.length,
    buggyBytes: buggy.length,
    pedalBytes: pedals.length,
  };
}
