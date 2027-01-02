// A GLB as plain lists and back. Nothing but the lists that are given anew changes: nodes, joints, clips, targets, extras and pictures go through untouched.
import { readFileSync, writeFileSync } from 'node:fs';

const SIZE = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 },
  KIND = {
    5120: Int8Array,
    5121: Uint8Array,
    5122: Int16Array,
    5123: Uint16Array,
    5125: Uint32Array,
    5126: Float32Array,
  },
  WIDE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
export function load(file) {
  const b = readFileSync(file),
    n = b.readUInt32LE(12),
    json = JSON.parse(b.subarray(20, 20 + n).toString());
  return { file, json, bin: b.subarray(20 + n + 8), made: new Map() };
}
const view = (g, v, off = 0) => {
  const q = g.json.bufferViews[v];
  return g.bin.subarray((q.byteOffset ?? 0) + off, (q.byteOffset ?? 0) + q.byteLength);
};
const pull = (bytes, type, count) =>
  new KIND[type](bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + count * SIZE[type]));
/** The numbers of a list, sparse ones filled in. */
export function list(g, i) {
  const m = g.made.get(i);
  if (m) return m.A;
  const a = g.json.accessors[i],
    k = WIDE[a.type],
    n = a.count * k;
  let out;
  if (a.bufferView === undefined) out = new KIND[a.componentType](n);
  else {
    const q = g.json.bufferViews[a.bufferView],
      s = q.byteStride,
      w = k * SIZE[a.componentType];
    if (s && s !== w) {
      out = new KIND[a.componentType](n);
      const src = view(g, a.bufferView, a.byteOffset ?? 0);
      for (let r = 0; r < a.count; r++) {
        const one = pull(src.subarray(r * s), a.componentType, k);
        out.set(one, r * k);
      }
    } else out = pull(view(g, a.bufferView, a.byteOffset ?? 0), a.componentType, n);
  }
  if (a.sparse) {
    const at = pull(
        view(g, a.sparse.indices.bufferView, a.sparse.indices.byteOffset ?? 0),
        a.sparse.indices.componentType,
        a.sparse.count,
      ),
      v = pull(
        view(g, a.sparse.values.bufferView, a.sparse.values.byteOffset ?? 0),
        a.componentType,
        a.sparse.count * k,
      );
    for (let r = 0; r < at.length; r++) for (let c = 0; c < k; c++) out[at[r] * k + c] = v[r * k + c];
  }
  return out;
}
/** Every drawn piece with its lists. */
export function pieces(g) {
  const out = [];
  g.json.nodes.forEach((q, node) => {
    if (q.mesh === undefined) return;
    g.json.meshes[q.mesh].primitives.forEach((p, k) => {
      const L = { P: list(g, p.attributes.POSITION) };
      for (const [key, name] of [
        ['NORMAL', 'N'],
        ['TEXCOORD_0', 'U'],
        ['TANGENT', 'T'],
        ['JOINTS_0', 'J'],
        ['WEIGHTS_0', 'V'],
        ['COLOR_0', 'C'],
      ])
        if (p.attributes[key] !== undefined) L[name] = list(g, p.attributes[key]);
      L.I = Uint32Array.from(list(g, p.indices));
      L.targets = (p.targets ?? []).map((t, i) => ({
        name: g.json.meshes[q.mesh].extras?.targetNames?.[i] ?? String(i),
        P: t.POSITION === undefined ? undefined : list(g, t.POSITION),
        N: t.NORMAL === undefined ? undefined : list(g, t.NORMAL),
      }));
      out.push({ name: q.name, node, mesh: q.mesh, prim: k, skin: q.skin, raw: p, ...L });
    });
  });
  return out;
}
const KEYS = {
  P: ['POSITION', 3, 5126],
  N: ['NORMAL', 3, 5126],
  U: ['TEXCOORD_0', 2, 5126],
  T: ['TANGENT', 4, 5126],
  J: ['JOINTS_0', 4, 5123],
  V: ['WEIGHTS_0', 4, 5126],
  C: ['COLOR_0', 4, 5123],
};
/** Gives a piece new lists. Every list of the old piece must be there again. */
export function put(g, p, L) {
  const q = g.json.meshes[p.mesh].primitives[p.prim],
    n = L.P.length / 3,
    types = { 1: 'SCALAR', 2: 'VEC2', 3: 'VEC3', 4: 'VEC4' };
  const add = (A, k, type, extra = {}) => {
    const i = g.json.accessors.length,
      a = { componentType: type, count: A.length / k, type: types[k], ...extra };
    g.json.accessors.push(a);
    g.made.set(i, { A, k, type });
    return i;
  };
  const box = (A, k) => {
    const min = Array(k).fill(Infinity),
      max = Array(k).fill(-Infinity);
    for (let i = 0; i < A.length; i++) {
      const c = i % k,
        v = Math.fround(A[i]);
      if (v < min[c]) min[c] = v;
      if (v > max[c]) max[c] = v;
    }
    return { min, max };
  };
  for (const [key, [name, k, type]] of Object.entries(KEYS)) {
    if (!L[key]) {
      if (q.attributes[name] !== undefined) throw new Error(`${p.name}: ${name} is missing`);
      continue;
    }
    const old = q.attributes[name] === undefined ? undefined : g.json.accessors[q.attributes[name]],
      t = old?.componentType ?? type;
    if (L[key].length !== n * k) throw new Error(`${p.name}: ${name} has the wrong length`);
    q.attributes[name] = add(KIND[t].from(L[key]), k, t, {
      ...(old?.normalized || (key === 'C' && !old) ? { normalized: true } : {}),
      ...(key === 'P' ? box(L.P, 3) : {}),
    });
  }
  q.indices = add(n < 65535 ? Uint16Array.from(L.I) : Uint32Array.from(L.I), 1, n < 65535 ? 5123 : 5125);
  if (q.targets) {
    if (L.targets.length !== q.targets.length) throw new Error(`${p.name}: a target is missing`);
    q.targets = L.targets.map((t) => {
      const o = {};
      if (t.P) o.POSITION = add(Float32Array.from(t.P), 3, 5126, box(t.P, 3));
      if (t.N) o.NORMAL = add(Float32Array.from(t.N), 3, 5126);
      return o;
    });
    for (const t of q.targets) for (const i of Object.values(t)) g.made.get(i).target = true;
  }
}
/** Takes the drawn piece away; its node stays, so its name stays. */
export function drop(g, p) {
  if (g.json.meshes[p.mesh].primitives.length > 1)
    throw new Error(`${p.name}: more than one piece in the mesh`);
  delete g.json.nodes[p.node].mesh;
  delete g.json.nodes[p.node].weights;
  if (!g.json.nodes.some((n) => n.mesh === p.mesh)) {
    g.json.meshes.splice(p.mesh, 1);
    for (const n of g.json.nodes) if (n.mesh > p.mesh) n.mesh--;
  }
}
/** Writes the file: every list and picture once, lists that are mostly zero only as the points that move. Gives the bytes. */
export function save(g, file) {
  const J = structuredClone(g.json),
    parts = [],
    views = [],
    _where = new Map();
  let at = 0;
  const lay = (b, o = {}) => {
    const pad = (4 - (at % 4)) % 4;
    if (pad) {
      parts.push(Buffer.alloc(pad));
      at += pad;
    }
    views.push({ buffer: 0, byteOffset: at, byteLength: b.byteLength, ...o });
    parts.push(Buffer.from(b.buffer, b.byteOffset, b.byteLength));
    at += b.byteLength;
    return views.length - 1;
  };
  const used = new Map(),
    accessors = [],
    take = (i, target) => {
      if (used.has(i)) return used.get(i);
      const a = { ...g.json.accessors[i] },
        A = list(g, i),
        k = WIDE[a.type],
        made = g.made.get(i);
      delete a.bufferView;
      delete a.byteOffset;
      delete a.sparse;
      const moved = [];
      if (k === 3 && (made?.target || g.json.accessors[i].sparse))
        for (let r = 0; r < a.count; r++) if (A[r * 3] || A[r * 3 + 1] || A[r * 3 + 2]) moved.push(r);
      if (k === 3 && (made?.target || g.json.accessors[i].sparse) && moved.length * 14 < a.count * 12) {
        if (moved.length) {
          const big = a.count > 65535,
            v = new Float32Array(moved.length * 3);
          moved.forEach((r, n) => {
            v.set(A.subarray(r * 3, r * 3 + 3), n * 3);
          });
          a.sparse = {
            count: moved.length,
            indices: {
              bufferView: lay(big ? Uint32Array.from(moved) : Uint16Array.from(moved)),
              componentType: big ? 5125 : 5123,
            },
            values: { bufferView: lay(v) },
          };
        }
      } else {
        if ((A.BYTES_PER_ELEMENT * k) % 4 && target === 34962)
          throw new Error('a list that is not a multiple of four bytes');
        a.bufferView = lay(A, target ? { target } : {});
      }
      accessors.push(a);
      used.set(i, accessors.length - 1);
      return accessors.length - 1;
    };
  for (const m of J.meshes)
    for (const p of m.primitives) {
      for (const k of Object.keys(p.attributes)) p.attributes[k] = take(p.attributes[k], 34962);
      p.indices = take(p.indices, 34963);
      for (const t of p.targets ?? []) for (const k of Object.keys(t)) t[k] = take(t[k], 34962);
    }
  for (const s of J.skins ?? []) s.inverseBindMatrices = take(s.inverseBindMatrices);
  for (const c of J.animations ?? [])
    for (const s of c.samplers) {
      s.input = take(s.input);
      s.output = take(s.output);
    }
  for (const im of J.images ?? []) im.bufferView = lay(view(g, im.bufferView));
  J.accessors = accessors;
  J.bufferViews = views;
  J.buffers = [{ byteLength: at }];
  let text = Buffer.from(JSON.stringify(J));
  text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 32)]);
  let body = Buffer.concat(parts);
  body = Buffer.concat([body, Buffer.alloc((4 - (body.length % 4)) % 4)]);
  const head = Buffer.alloc(20),
    mid = Buffer.alloc(8);
  head.write('glTF', 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(28 + text.length + body.length, 8);
  head.writeUInt32LE(text.length, 12);
  head.write('JSON', 16);
  mid.writeUInt32LE(body.length, 0);
  mid.write('BIN\0', 4);
  const bytes = Buffer.concat([head, text, mid, body]);
  if (file) writeFileSync(file, bytes);
  return bytes;
}
// ---------------------------------------------------------------- poses
const compose = (t, q, s) => {
  const [x, y, z, w] = q,
    [a, b, c] = s,
    x2 = x + x,
    y2 = y + y,
    z2 = z + z,
    xx = x * x2,
    xy = x * y2,
    xz = x * z2,
    yy = y * y2,
    yz = y * z2,
    zz = z * z2,
    wx = w * x2,
    wy = w * y2,
    wz = w * z2;
  return [
    (1 - yy - zz) * a,
    (xy + wz) * a,
    (xz - wy) * a,
    0,
    (xy - wz) * b,
    (1 - xx - zz) * b,
    (yz + wx) * b,
    0,
    (xz + wy) * c,
    (yz - wx) * c,
    (1 - xx - yy) * c,
    0,
    t[0],
    t[1],
    t[2],
    1,
  ];
};
const times = (a, b) => {
  const o = new Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++)
      o[c * 4 + r] =
        a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
};
/** Where every node stands at a time of the first clip (no time: as it lies in the file), and how much of each target is on. */
export function stand(g, time) {
  const nodes = g.json.nodes.map((n) => ({
      t: n.translation ?? [0, 0, 0],
      r: n.rotation ?? [0, 0, 0, 1],
      s: n.scale ?? [1, 1, 1],
      m: n.matrix,
    })),
    weights = new Map(),
    clip = g.json.animations?.[0];
  if (time !== undefined && clip)
    for (const c of clip.channels) {
      const s = clip.samplers[c.sampler],
        T = list(g, s.input),
        O = list(g, s.output),
        k = O.length / T.length;
      let i = 0;
      while (i < T.length - 2 && time >= T[i + 1]) i++;
      const f = Math.min(1, Math.max(0, (time - T[i]) / (T[i + 1] - T[i] || 1))),
        a = Array.from(O.subarray(i * k, i * k + k)),
        b = Array.from(O.subarray((i + 1) * k, (i + 1) * k + k)),
        n = nodes[c.target.node];
      const sign =
          c.target.path === 'rotation' && a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0
            ? -1
            : 1,
        v = a.map((x, j) => x * (1 - f) + sign * b[j] * f);
      if (c.target.path === 'rotation') {
        const l = Math.hypot(...v);
        n.r = v.map((x) => x / l);
      } else if (c.target.path === 'translation') n.t = v;
      else if (c.target.path === 'scale') n.s = v;
      else weights.set(c.target.node, v);
    }
  const M = new Array(nodes.length),
    go = (i, up) => {
      const n = nodes[i],
        m = n.m ?? compose(n.t, n.r, n.s);
      M[i] = up ? times(up, m) : m;
      for (const c of g.json.nodes[i].children ?? []) go(c, M[i]);
    };
  for (const r of g.json.scenes[g.json.scene ?? 0].nodes) go(r);
  return { M, weights };
}
/** Places and normals of a piece in a pose. looks: { name: share } wins over the clip. */
export function posed(g, p, { M, weights }, looks) {
  const n = p.P.length / 3,
    P = Float64Array.from(p.P),
    N = p.N && Float64Array.from(p.N),
    w = p.targets.map(
      (t, i) =>
        looks?.[t.name] ??
        (looks ? 0 : (weights.get(p.node)?.[i] ?? g.json.meshes[p.mesh].weights?.[i] ?? 0)),
    );
  p.targets.forEach((t, i) => {
    if (!w[i]) return;
    if (t.P) for (let k = 0; k < P.length; k++) P[k] += w[i] * t.P[k];
    if (t.N && N) for (let k = 0; k < N.length; k++) N[k] += w[i] * t.N[k];
  });
  const X = new Float64Array(n * 3),
    Y = N && new Float64Array(n * 3);
  let mats;
  if (p.skin !== undefined) {
    const s = g.json.skins[p.skin],
      B = list(g, s.inverseBindMatrices);
    mats = s.joints.map((j, i) => times(M[j], Array.from(B.subarray(i * 16, i * 16 + 16))));
  }
  const m = new Float64Array(16),
    one = M[p.node];
  for (let i = 0; i < n; i++) {
    let a = one;
    if (mats) {
      m.fill(0);
      for (let k = 0; k < 4; k++) {
        const v = p.V[i * 4 + k];
        if (!v) continue;
        const q = mats[p.J[i * 4 + k]];
        for (let c = 0; c < 16; c++) m[c] += v * q[c];
      }
      a = m;
    }
    const x = P[i * 3],
      y = P[i * 3 + 1],
      z = P[i * 3 + 2];
    X[i * 3] = a[0] * x + a[4] * y + a[8] * z + a[12];
    X[i * 3 + 1] = a[1] * x + a[5] * y + a[9] * z + a[13];
    X[i * 3 + 2] = a[2] * x + a[6] * y + a[10] * z + a[14];
    if (Y) {
      const u = N[i * 3],
        v = N[i * 3 + 1],
        w2 = N[i * 3 + 2],
        r = [
          a[0] * u + a[4] * v + a[8] * w2,
          a[1] * u + a[5] * v + a[9] * w2,
          a[2] * u + a[6] * v + a[10] * w2,
        ],
        l = Math.hypot(...r) || 1;
      Y[i * 3] = r[0] / l;
      Y[i * 3 + 1] = r[1] / l;
      Y[i * 3 + 2] = r[2] / l;
    }
  }
  return { P: X, N: Y };
}
/** The same piece with other triangles over the same points: unused points go, everything else comes along. */
export function only(p, I) {
  const n = p.P.length / 3,
    id = new Int32Array(n).fill(-1),
    keep = [],
    out = new Uint32Array(I.length);
  for (let i = 0; i < I.length; i++) {
    const v = I[i];
    if (id[v] < 0) {
      id[v] = keep.length;
      keep.push(v);
    }
    out[i] = id[v];
  }
  const pick = (A, k) => {
    if (!A) return undefined;
    const o = new A.constructor(keep.length * k);
    for (let i = 0; i < keep.length; i++) for (let c = 0; c < k; c++) o[i * k + c] = A[keep[i] * k + c];
    return o;
  };
  return {
    ...p,
    P: pick(p.P, 3),
    N: pick(p.N, 3),
    U: pick(p.U, 2),
    T: pick(p.T, 4),
    J: pick(p.J, 4),
    V: pick(p.V, 4),
    C: pick(p.C, 4),
    I: out,
    targets: p.targets.map((t) => ({ ...t, P: pick(t.P, 3), N: pick(t.N, 3) })),
    from: keep,
  };
}
/** Points at exactly the same place get the same number. */
export function weld(P, eps = 0) {
  const seen = new Map(),
    id = new Int32Array(P.length / 3);
  for (let i = 0; i < id.length; i++) {
    const k = eps
      ? `${Math.round(P[i * 3] / eps)},${Math.round(P[i * 3 + 1] / eps)},${Math.round(P[i * 3 + 2] / eps)}`
      : `${P[i * 3]},${P[i * 3 + 1]},${P[i * 3 + 2]}`;
    let v = seen.get(k);
    if (v === undefined) {
      v = i;
      seen.set(k, v);
    }
    id[i] = v;
  }
  return id;
}
/** Connected pieces over the given point numbers: a number for each triangle. */
export function groups(I, id) {
  const up = new Int32Array(
      Math.max(
        ...[0],
        I.reduce((m, v) => Math.max(m, v), 0),
      ) + 1,
    ).map((_, i) => i),
    top = (a) => {
      while (up[a] !== a) a = up[a] = up[up[a]];
      return a;
    };
  for (let t = 0; t < I.length; t += 3) {
    const a = top(id ? id[I[t]] : I[t]);
    for (const k of [1, 2]) {
      const b = top(id ? id[I[t + k]] : I[t + k]);
      if (a !== b) up[b] = a;
    }
  }
  const names = new Map(),
    out = new Int32Array(I.length / 3);
  for (let t = 0; t < out.length; t++) {
    const r = top(id ? id[I[t * 3]] : I[t * 3]);
    if (!names.has(r)) names.set(r, names.size);
    out[t] = names.get(r);
  }
  return { of: out, count: names.size };
}
