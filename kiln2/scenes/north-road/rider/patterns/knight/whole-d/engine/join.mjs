// join(bytes, head, { under, at }): puts another GLB under a node of this one. Its bytes are copied as they are, so pictures are not encoded again and the head can be exchanged by its file name.
const LISTS = [
  'accessors',
  'bufferViews',
  'images',
  'samplers',
  'textures',
  'materials',
  'meshes',
  'nodes',
  'skins',
  'cameras',
];
const open = (b) => {
  const v = new DataView(b.buffer, b.byteOffset),
    n = v.getUint32(12, true);
  return {
    g: JSON.parse(new TextDecoder().decode(b.subarray(20, 20 + n))),
    bin: b.subarray(28 + n, 28 + n + v.getUint32(20 + n, true)),
  };
};
export function join(bytes, more, { under, at, name }) {
  const A = open(bytes),
    B = open(more),
    g = A.g,
    h = B.g,
    off = Object.fromEntries(LISTS.map((k) => [k, g[k]?.length ?? 0])),
    pad = (4 - (A.bin.length % 4)) % 4,
    first = A.bin.length + pad;
  for (const v of h.bufferViews) v.byteOffset = (v.byteOffset ?? 0) + first;
  for (const a of h.accessors) {
    if (a.bufferView !== undefined) a.bufferView += off.bufferViews;
    if (a.sparse) {
      a.sparse.indices.bufferView += off.bufferViews;
      a.sparse.values.bufferView += off.bufferViews;
    }
  }
  for (const i of h.images ?? []) if (i.bufferView !== undefined) i.bufferView += off.bufferViews;
  for (const t of h.textures ?? []) {
    if (t.source !== undefined) t.source += off.images;
    if (t.sampler !== undefined) t.sampler += off.samplers;
  }
  const pictures = (o) => {
    for (const [k, v] of Object.entries(o))
      if (v && typeof v === 'object') {
        if (/texture$/i.test(k) && v.index !== undefined) v.index += off.textures;
        pictures(v);
      }
  };
  for (const m of h.materials ?? []) pictures(m);
  for (const m of h.meshes)
    for (const p of m.primitives) {
      for (const o of [p.attributes, ...(p.targets ?? [])])
        for (const k of Object.keys(o)) o[k] += off.accessors;
      if (p.indices !== undefined) p.indices += off.accessors;
      if (p.material !== undefined) p.material += off.materials;
    }
  for (const n of h.nodes) {
    if (n.mesh !== undefined) n.mesh += off.meshes;
    if (n.skin !== undefined) n.skin += off.skins;
    if (n.children) n.children = n.children.map((c) => c + off.nodes);
  }
  for (const s of h.skins ?? []) {
    s.joints = s.joints.map((j) => j + off.nodes);
    if (s.inverseBindMatrices !== undefined) s.inverseBindMatrices += off.accessors;
    if (s.skeleton !== undefined) s.skeleton += off.nodes;
  }
  const roots = h.scenes[h.scene ?? 0].nodes.map((n) => n + off.nodes);
  for (const k of LISTS) if (h[k]?.length) g[k] = [...(g[k] ?? []), ...h[k]];
  for (const k of ['extensionsUsed', 'extensionsRequired'])
    if (h[k]) g[k] = [...new Set([...(g[k] ?? []), ...h[k]])];
  const parent = g.nodes.find((n) => n.name === under);
  if (!parent) throw new Error(`join: no node "${under}"`);
  g.nodes.push({ name, translation: at, children: roots });
  parent.children = [...(parent.children ?? []), g.nodes.length - 1];
  const bin = new Uint8Array(first + B.bin.length + ((4 - (B.bin.length % 4)) % 4));
  bin.set(A.bin);
  bin.set(B.bin, first);
  g.buffers = [{ byteLength: bin.length }];
  let text = JSON.stringify(g);
  while (new TextEncoder().encode(text).length % 4) text += ' ';
  const json = new TextEncoder().encode(text),
    all = new Uint8Array(28 + json.length + bin.length),
    w = new DataView(all.buffer);
  w.setUint32(0, 0x46546c67, true);
  w.setUint32(4, 2, true);
  w.setUint32(8, all.length, true);
  w.setUint32(12, json.length, true);
  w.setUint32(16, 0x4e4f534a, true);
  all.set(json, 20);
  w.setUint32(20 + json.length, bin.length, true);
  w.setUint32(24 + json.length, 0x004e4942, true);
  all.set(bin, 28 + json.length);
  return all;
}
/** Adds movements to clips that are in a file already. tracks: { clip, node, path: 'rotation' or 'weights', times, values }. A node that has a matrix gets its place and turn instead, as the format asks. */
export function animate(bytes, tracks) {
  const { g, bin } = open(bytes),
    more = [];
  let size = bin.length;
  const put = (A) => {
    const pad = (4 - (size % 4)) % 4;
    if (pad) {
      more.push(new Uint8Array(pad));
      size += pad;
    }
    g.bufferViews.push({ buffer: 0, byteOffset: size, byteLength: A.byteLength });
    more.push(new Uint8Array(A.buffer, A.byteOffset, A.byteLength));
    size += A.byteLength;
    return g.bufferViews.length - 1;
  };
  for (const { clip, node, path, times, values } of tracks) {
    const c = g.animations.find((a) => a.name === clip),
      n = g.nodes.findIndex((q) => q.name === node);
    if (!c || n < 0) throw new Error(`animate: no clip "${clip}" or no node "${node}"`);
    const q = g.nodes[n];
    if (q.matrix) {
      const m = q.matrix,
        w = Math.sqrt(Math.max(0, 1 + m[0] + m[5] + m[10])) / 2;
      q.translation = m.slice(12, 15);
      q.rotation = [(m[6] - m[9]) / (4 * w), (m[8] - m[2]) / (4 * w), (m[1] - m[4]) / (4 * w), w];
      delete q.matrix;
    }
    const T = Float32Array.from(times),
      V = Float32Array.from(values);
    g.accessors.push(
      {
        bufferView: put(T),
        componentType: 5126,
        count: T.length,
        type: 'SCALAR',
        min: [T[0]],
        max: [T.at(-1)],
      },
      {
        bufferView: put(V),
        componentType: 5126,
        count: path === 'weights' ? V.length : V.length / 4,
        type: path === 'weights' ? 'SCALAR' : 'VEC4',
      },
    );
    c.samplers.push({
      input: g.accessors.length - 2,
      output: g.accessors.length - 1,
      interpolation: 'LINEAR',
    });
    c.channels.push({ sampler: c.samplers.length - 1, target: { node: n, path } });
  }
  const pad = (4 - (size % 4)) % 4;
  if (pad) {
    more.push(new Uint8Array(pad));
    size += pad;
  }
  g.buffers = [{ byteLength: size }];
  let text = JSON.stringify(g);
  while (new TextEncoder().encode(text).length % 4) text += ' ';
  const json = new TextEncoder().encode(text),
    all = new Uint8Array(28 + json.length + size),
    w = new DataView(all.buffer);
  w.setUint32(0, 0x46546c67, true);
  w.setUint32(4, 2, true);
  w.setUint32(8, all.length, true);
  w.setUint32(12, json.length, true);
  w.setUint32(16, 0x4e4f534a, true);
  all.set(json, 20);
  w.setUint32(20 + json.length, size, true);
  w.setUint32(24 + json.length, 0x004e4942, true);
  let o = 28 + json.length;
  all.set(bin, o);
  o += bin.length;
  for (const b of more) {
    all.set(b, o);
    o += b.length;
  }
  return all;
}
