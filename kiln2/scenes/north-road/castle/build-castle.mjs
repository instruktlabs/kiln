import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { settlement } from './settlement.mjs';

// The same height samples drive relief and normal mapping. Keep the seed, tile
// order and random stream local to this build, independent of the input Map.
async function weave() {
  const tiles = new Map();
  let relief;
  let seed = 837811;
  const rand = () => {
    seed = Math.imul(48271, seed) >>> 0;
    return seed / 4294967296;
  };
  const N = 768;
  const levels = [2, 4, 8, 16, 32, 64, 128, 256, 512, 768].map((n) =>
    Float32Array.from({ length: n * n }, () => rand() - 0.5),
  );
  const sat = (n) => Math.min(1, Math.max(0, n)),
    smooth = (t) => t * t * (3 - 2 * t),
    frac = (x) => x - Math.floor(x);
  function noise(u, v, l) {
    const a = levels[l],
      w = Math.sqrt(a.length),
      x = (u + 10) * w,
      y = (v + 10) * w,
      i = Math.floor(x),
      j = Math.floor(y);
    const tx = smooth(x - i),
      ty = smooth(y - j),
      l0 = i % w,
      l1 = (i + 1) % w,
      k0 = (j % w) * w,
      k1 = ((j + 1) % w) * w;
    return (
      (a[k0 + l0] * (1 - tx) + a[k0 + l1] * tx) * (1 - ty) +
      (a[k1 + l0] * (1 - tx) + a[k1 + l1] * tx) * ty
    );
  }
  for (const name of ['ashlar', 'oak', 'slate', 'water', 'cobbles']) {
    const color = Buffer.alloc(N * N * 3),
      normal = Buffer.alloc(color.length),
      height = new Float32Array(N * N);
    const rows = name === 'cobbles' ? 17 : name === 'slate' ? 14 : 15;
    const cols = name === 'cobbles' ? 13 : name === 'slate' ? 13 : 8;
    const ox = Array.from({ length: rows * cols }, () => rand() * 0.35);
    const stain = ox.map(() => rand() - 0.5),
      ripple = name === 'water';
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const u = x / N,
          v = y / N,
          i = x + N * y;
        const broad =
          noise(u, v, 0) * 0.4 + noise(u, v, 1) * 0.28 + noise(u, v, 2) * 0.25 + noise(u, v, 3) * 0.17;
        const grain =
          noise(u, v, 5) * 0.24 +
          noise(u, v, 6) * 0.17 +
          noise(u, v, 7) * 0.15 +
          noise(u, v, 8) * 0.1 +
          (rand() - 0.5) * 0.1;
        const knot = noise(u, v, 4) * 0.4 + grain;
        let tone = 0.89,
          tint = 0;
        if (name === 'oak') {
          const a = v + 0.04 * broad + 0.025 * noise(u * 0.5 + 0.1, v, 3) + 0.001 * grain;
          const line = noise(u, a * 9, 5) * 0.25 + noise(u, a * 5, 4) * 0.26 + noise(u, a * 9, 2) * 0.38;
          tone = 0.76 + 0.2 * broad + grain + line;
          height[i] = 0.5 * line + 0.12 * grain;
        } else if (ripple) {
          const r = noise(u, v * 2, 4) * 0.6 + noise(u, v * 3, 5) * 0.35 + grain * 0.4;
          tone = 0.68 + broad * 0.4 + r * 0.14;
          height[i] = r * 0.32;
        } else {
          const scale = name === 'slate' ? 0.06 : 0.49;
          const yy = v * rows + scale * (0.25 * knot + 0.13 * broad) + 0.04 * grain,
            j = Math.floor(yy + rows) % rows,
            dy = frac(yy);
          const xx = u * cols + (j % 2) * 0.5 + cols + scale * (0.09 * grain + 0.15 * broad),
            k = Math.floor(xx);
          let c = k;
          const offset = (n) => (name === 'slate' ? 0 : ox[j * cols + (n % cols)]);
          if (frac(xx) < offset(k)) c--;
          const dx = (Math.min(xx - c - offset(c), c + 1 + offset(c + 1) - xx) * rows) / cols;
          const edge = Math.min(dy, 1 - dy, dx),
            id = (c % cols) + j * cols;
          const chiselled = smooth(sat((edge - 0.006) / (0.095 + 0.08 * grain)));
          const body = smooth(sat(edge / 0.064));
          tint = stain[id];
          tone =
            (0.47 + 0.38 * body + 0.23 * tint + 0.26 * broad + knot * 0.39 + grain * 0.53) *
            (name === 'slate' ? 0.75 + dy * 0.25 : 1);
          height[i] = 0.51 * chiselled + 0.15 * knot + 0.13 * grain + 0.07 * tint;
        }
        for (let k = 0; k < 3; k++)
          color[i * 3 + k] = Math.round(sat(tone + (k - 1) * 0.095 * tint) * 255);
      }
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const i = x + y * N,
          at = (x, y) => height[((x + N) % N) + N * ((y + N) % N)];
        const a = (at(x - 1, y) - at(x + 1, y)) * 1.9,
          b = (at(x, y + 1) - at(x, y - 1)) * 1.9;
        const k = 127 / Math.hypot(a, b, 1);
        normal[3 * i] = 128 + k * a;
        normal[3 * i + 1] = 128 + k * b;
        normal[3 * i + 2] = 128 + k;
      }

    if (name === 'ashlar') {
      const heights = Buffer.from(height.map((a) => sat(a * 1.24 + 0.08) * 255));
      relief = await sharp(heights, {
        raw: { width: N, height: N, channels: 1 },
      })
        .greyscale()
        .png()
        .toBuffer();
    }
    for (const [suffix, data] of [
      ['', color],
      ['-n', normal],
    ]) {
      const jpeg = await sharp(data, {
        raw: { width: N, height: N, channels: 3 },
      })
        .jpeg({ quality: 90, chromaSubsampling: '4:4:4' })
        .toBuffer();
      tiles.set(name + suffix, jpeg);
    }
  }
  return { tiles, relief };
}

// The two closed halves of each fruit meet on a planar cap. Its matching
// triangles are buried. Cancel only exact opposite winding within one stall.
export function outerFaces(points, indices) {
  const live = new Uint8Array(indices.length / 3).fill(1);
  const pending = new Map();
  const key = (i) =>
    points
      .slice(3 * i, 3 * i + 3)
      .map(Math.fround)
      .join(',');
  for (let t = 0; t < live.length; t++) {
    const v = indices.slice(3 * t, 3 * t + 3).map(key);
    const first = v.indexOf([...v].sort()[0]);
    const a = v[first],
      b = v[(first + 1) % 3],
      c = v[(first + 2) % 3];
    const reverse = pending.get([a, c, b].join('/'));
    if (reverse?.length) {
      live[reverse.pop()] = live[t] = 0;
    } else {
      const face = [a, b, c].join('/');
      if (!pending.has(face)) pending.set(face, []);
      pending.get(face).push(t);
    }
  }
  return indices.filter((_, i) => live[Math.floor(i / 3)]);
}

// Compact in original order. A cap has separate normals and UVs at its rim.
export function compact(b) {
  const live = new Uint8Array(b.p.length / 3);
  for (const i of b.ix) live[i] = 1;
  const remap = new Uint32Array(live.length);
  let count = 0;
  const streams = [
    [b.p, 3],
    [b.n, 3],
    [b.c, 3],
    [b.uv, 2],
  ];
  for (let i = 0; i < live.length; i++) {
    if (!live[i]) continue;
    remap[i] = count;
    if (count !== i)
      for (const [values, width] of streams)
        for (let k = 0; k < width; k++) values[count * width + k] = values[i * width + k];
    count++;
  }
  for (const [values, width] of streams) values.length = count * width;
  b.ix = b.ix.map((i) => remap[i]);
}

// Project each face in metres after placing the piece. For a cylindrical tower,
// unwrap all corners around the first corner of the triangle. An integer number
// of repeats (three courses or five roof tiles) closes the angular seam.
function batch(groups, root, asset, moving) {
  root.updateMatrixWorld();
  const P = new T.Vector3(),
    N = new T.Vector3();
  const start = Object.fromEntries(Object.entries(groups).map(([key, b]) => [key, b.ix.length]));
  root.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry,
      m = o.material,
      c = m.color,
      hex = c.getHexString();
    let kind =
      {
        a29581: 'ashlar',
        cdb995: 'ashlar',
        '736b62': 'ashlar',
        415060: 'slate',
        586571: 'slate',
        '74503a': 'oak',
        996744: 'oak',
        473328: 'oak',
        345653: 'water',
        d6993d: 'hardware',
        373338: 'hardware',
      }[hex] || 'cloth';
    if (asset === 'paths') kind = 'cobbles';
    if (['ff7735', 'ffd17d', 'f99e3a'].includes(hex)) kind = 'flame';
    const normal = new T.Matrix3().getNormalMatrix(o.matrixWorld);
    const positions = g.attributes.position,
      norms = g.attributes.normal,
      count = g.index?.count || positions.count,
      table = new Map();
    for (let i = 0; i < count; ) {
      const at = (i) => (g.index ? g.index.getX(i) : i);
      N.fromBufferAttribute(norms, at(i)).applyNormalMatrix(normal);
      const name = asset === 'moat' && N.y > 0.9 && kind !== 'water' ? 'cobbles' : kind;
      const face = Math.abs(N.y) > 0.8 ? 'y' : Math.abs(N.z) > Math.abs(N.x) ? 'z' : 'x';
      const radius = asset === 'tower' && Math.abs(N.y) < 0.8 && (kind === 'slate' || kind === 'ashlar');
      const ref = P.fromBufferAttribute(positions, at(i)).applyMatrix4(o.matrixWorld);
      const base = Math.atan2(ref.x - root.position.x, ref.z - root.position.z);
      const k = `${moving}/${name}`;
      groups[k] ??= { p: [], n: [], uv: [], c: [], ix: [] };
      const b = groups[k];
      for (let j = 0; j < 3; j++, i++) {
        const v = at(i);
        P.fromBufferAttribute(positions, v).applyMatrix4(o.matrixWorld);
        N.fromBufferAttribute(norms, v).applyNormalMatrix(normal);
        const [x, y, z] = P.toArray();
        let [u, t] = face === 'x' ? [z, y] : face === 'z' ? [x, y] : [x, z];
        if (radius) {
          const a = Math.atan2(x - root.position.x, z - root.position.z);
          const scale = kind === 'ashlar' ? 5.85 * 3 : 4.2 * 5;
          u = (a / (Math.PI * 2) + Math.round((base - a) / (Math.PI * 2))) * scale;
          t = y;
        }
        const f = name === 'ashlar' ? 5.85 : name === 'oak' ? 2.1 : name === 'water' ? 6.5 : 4.2;
        const key = `${v}:${face}:${name}:${u}`;
        const ix = table.get(key);
        if (ix !== undefined) {
          b.ix.push(ix);
          continue;
        }
        table.set(key, b.p.length / 3);
        b.ix.push(b.p.length / 3);
        b.p.push(x, y, z);
        b.n.push(N.x, N.y, N.z);
        b.uv.push(u / f, t / f);
        let gain = name === 'cloth' || name === 'hardware' ? 1 : name === 'water' ? 1.05 : 1.28;
        if (name === 'ashlar' && y < 2) gain *= 0.54 + 0.46 * Math.max(0, y / 2);
        if (name === 'ashlar' && Math.abs(x) < 3.3 && z > 36.6 && z < 43.4) gain *= 0.62;
        if (name === 'cobbles') gain = asset === 'paths' ? 1.4 : 0.91;
        let tone = c;
        if (asset === 'stall' && hex === '9b2c22')
          tone = new T.Color(
            root.position.z === 57
              ? root.position.x > 0
                ? 0x326269
                : 0x376948
              : root.position.z === 63
                ? 0xbc7132
                : 0x953424,
          );
        if (asset === 'house' && hex === 'c6a777' && root.position.z === 75)
          tone = new T.Color(0xe2c6ab);
        if (asset === 'hall' && z > 82.5 && z < 91.2) gain *= 1.29;
        if (asset === 'house' && x < -12.22) gain *= 1.46;
        b.c.push(...[tone.r, tone.g, tone.b].map((v) => Math.min(1, v * gain)));
      }
    }
  });
  if (asset === 'stall') {
    for (const name of ['cloth', 'hardware']) {
      const key = `${moving}/${name}`;
      const b = groups[key];
      if (!b) continue;
      const indices = b.ix.splice(start[key] ?? 0);
      b.ix.push(...outerFaces(b.p, indices));
    }
  }
}

// Keep each finish in one draw, with separate vertex budgets for the
// building and furnishings. The moving hardware stays with its deck.
export function finishGroup(node, name) {
  return node === 'stonework' && (name === 'cloth' || name === 'hardware') ? 'furnishings' : node;
}

// Keep images embedded and align every buffer view to a four-byte boundary.
function encode(groups, tiles, axle) {
  const json = {
    asset: { version: '2.0', generator: 'Kiln 2 castle assembly' },
    scene: 0,
    scenes: [{ name: 'Rookhaven', nodes: [0, 1, 2] }],
    nodes: [
      { name: 'stonework', mesh: 0 },
      { name: 'leaf', mesh: 1, translation: axle },
      { name: 'furnishings', mesh: 2 },
    ],
    meshes: [
      { name: 'stonework', primitives: [] },
      { name: 'leaf', primitives: [] },
      { name: 'furnishings', primitives: [] },
    ],
    materials: [],
    textures: [],
    images: [],
    samplers: [{ wrapS: 10497, wrapT: 10497 }],
    accessors: [],
    bufferViews: [],
    buffers: [],
  };
  const chunks = [];
  let length = 0;
  function view(bytes, target) {
    const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const id =
      json.bufferViews.push({
        buffer: 0,
        byteOffset: length,
        byteLength: b.length,
        target,
      }) - 1;
    const padding = -b.length & 3;
    chunks.push(b, Buffer.alloc(padding));
    length += b.length + padding;
    return id;
  }
  function accessor(attribute, type, bounds) {
    const array = attribute.array;
    const componentType =
      array instanceof Uint16Array ? 5123 : array instanceof Uint32Array ? 5125 : 5126;
    return (
      json.accessors.push({
        bufferView: view(array, type === 'SCALAR' ? 34963 : 34962),
        componentType,
        count: attribute.count,
        type,
        ...bounds,
      }) - 1
    );
  }
  function texture(name) {
    const source =
      json.images.push({
        name,
        mimeType: 'image/jpeg',
        bufferView: view(tiles.get(name)),
      }) - 1;
    const index = json.textures.push({ source, sampler: 0 }) - 1;
    return { index };
  }
  function finish(name) {
    const found = json.materials.findIndex((m) => m.name === name);
    if (found >= 0) return found;
    const pbr = {
      roughnessFactor: name === 'water' ? 0.22 : name === 'hardware' ? 0.48 : 0.87,
      metallicFactor: name === 'hardware' ? 0.46 : 1,
    };
    const material = { name, pbrMetallicRoughness: pbr };
    if (name === 'flame') material.emissiveFactor = [1, 0.27, 0.045];
    if (tiles.has(name)) {
      pbr.baseColorTexture = texture(name);
      material.normalTexture = {
        ...texture(`${name}-n`),
        scale: name === 'water' ? 0.45 : 0.82,
      };
    }
    return json.materials.push(material) - 1;
  }
  for (const [key, b] of Object.entries(groups)) {
    const [node, name] = key.split('/');
    const g = new T.BufferGeometry();
    if (name === 'cloth' || name === 'hardware') compact(b);
    g.setIndex(b.ix);
    g.setAttribute('position', new T.Float32BufferAttribute(b.p, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(b.n, 3));
    g.computeBoundingBox();
    const attributes = {
      POSITION: accessor(g.attributes.position, 'VEC3', {
        min: g.boundingBox.min.toArray(),
        max: g.boundingBox.max.toArray(),
      }),
      NORMAL: accessor(g.attributes.normal, 'VEC3'),
      COLOR_0: accessor(new T.Float32BufferAttribute(b.c, 3), 'VEC3'),
    };
    if (tiles.has(name)) {
      g.setAttribute('uv', new T.Float32BufferAttribute(b.uv, 2));
      g.computeTangents();
      attributes.TEXCOORD_0 = accessor(g.attributes.uv, 'VEC2');
      attributes.TANGENT = accessor(g.attributes.tangent, 'VEC4');
    }
    json.meshes
      .find((m) => m.name === finishGroup(node, name))
      .primitives.push({
        attributes,
        indices: accessor(g.index, 'SCALAR'),
        material: finish(name),
      });
  }
  json.buffers.push({ byteLength: length });
  const text = Buffer.from(JSON.stringify(json));
  const padded = Buffer.concat([text, Buffer.alloc(-text.length & 3, 32)]);
  const header = Buffer.alloc(20);
  header.write('glTF');
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(28 + padded.length + length, 8);
  header.writeUInt32LE(padded.length, 12);
  header.write('JSON', 16);
  const bin = Buffer.alloc(8);
  bin.writeUInt32LE(length);
  bin.write('BIN', 4);
  return Buffer.concat([header, padded, bin, ...chunks]);
}

export async function buildCastle(components, destination) {
  const pieces = settlement();
  const loader = new GLTFLoader();
  const sources = new Map();
  // hall already contains hearth. Only draw what the settlement places.
  for (const name of new Set(pieces.map((p) => p.name))) {
    const bytes = components.get(name);
    if (!(bytes instanceof Uint8Array)) throw new Error(`Missing castle component: ${name}`);
    const scene = (await loader.parseAsync(Uint8Array.from(bytes).buffer, '')).scene;
    sources.set(name, scene);
  }
  const groups = {};
  let axle;
  for (const { name, x, z, turn, scale, pivotHeight } of pieces) {
    const piece = sources.get(name);
    const moving = name === 'drawbridge';
    if (moving) axle = [x, 0, z];
    piece.scale.fromArray(scale);
    piece.rotation.y = turn;
    piece.position.set(moving ? 0 : x, -pivotHeight, moving ? 0 : z);
    batch(groups, piece, name, moving ? 'leaf' : 'stonework');
  }
  const { tiles, relief } = await weave();
  const glb = encode(groups, tiles, axle);
  await mkdir(destination, { recursive: true });
  await writeFile(join(destination, 'rookhaven.glb'), glb);
  await writeFile(join(destination, 'relief.png'), relief);
}
