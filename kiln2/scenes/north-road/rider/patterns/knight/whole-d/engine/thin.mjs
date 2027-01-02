// thin(glb): shape targets store only the points they move (glTF calls it sparse). Any viewer reads it; nothing changes but the size.
export function thin(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset),
    jl = view.getUint32(12, true),
    g = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jl))),
    bin = bytes.subarray(28 + jl, 28 + jl + view.getUint32(20 + jl, true));
  const shapes = new Set(
      g.meshes.flatMap((m) =>
        m.primitives.flatMap((p) => (p.targets ?? []).flatMap((t) => Object.values(t))),
      ),
    ),
    used = new Map(); // which view belongs to which accessor
  g.accessors.forEach((a, i) => {
    if (a.bufferView !== undefined) {
      if (!used.has(a.bufferView)) used.set(a.bufferView, []);
      used.get(a.bufferView).push(i);
    }
  });
  const out = [],
    views = [];
  let size = 0;
  const put = (data, more = {}) => {
    const pad = (4 - (size % 4)) % 4;
    if (pad) {
      out.push(new Uint8Array(pad));
      size += pad;
    }
    views.push({ buffer: 0, byteOffset: size, byteLength: data.byteLength, ...more });
    out.push(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
    size += data.byteLength;
    return views.length - 1;
  };
  const moved = new Map();
  g.bufferViews.forEach((v, n) => {
    const from = bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength),
      list = used.get(n) ?? [],
      a = g.accessors[list[0]];
    if (list.length === 1 && shapes.has(list[0]) && (v.byteStride ?? 12) === 12) {
      const D = new Float32Array(from.slice().buffer),
        at = [],
        V = [];
      for (let i = 0; i < a.count; i++)
        if (D[i * 3] || D[i * 3 + 1] || D[i * 3 + 2]) {
          at.push(i);
          V.push(D[i * 3], D[i * 3 + 1], D[i * 3 + 2]);
        }
      if (at.length * 14 < a.count * 12) {
        delete a.bufferView;
        delete a.byteOffset;
        if (at.length) {
          const big = a.count > 65535;
          a.sparse = {
            count: at.length,
            indices: {
              bufferView: put((big ? Uint32Array : Uint16Array).from(at)),
              componentType: big ? 5125 : 5123,
            },
            values: { bufferView: put(Float32Array.from(V)) },
          };
        }
        return;
      }
    }
    const { buffer: _, byteOffset: __, byteLength: ___, ...more } = v;
    moved.set(n, put(from.slice(), more));
  });
  for (const a of g.accessors) if (a.bufferView !== undefined) a.bufferView = moved.get(a.bufferView);
  for (const i of g.images ?? []) if (i.bufferView !== undefined) i.bufferView = moved.get(i.bufferView);
  const pad = (4 - (size % 4)) % 4;
  if (pad) {
    out.push(new Uint8Array(pad));
    size += pad;
  }
  g.bufferViews = views;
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
  for (const b of out) {
    all.set(b, o);
    o += b.length;
  }
  return all;
}
