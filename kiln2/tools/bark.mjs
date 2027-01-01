import { glb, unpack } from './scene-maps.mjs';

// Recover grain direction from each original triangle, then fit a continuous
// map to those directions in metres. The tile is a metre wide and two high.
// The solver runs when packing the model. No extra geometry or vertex work.
export function barkCoordinates(p, uv, idx) {
  const n = uv.length / 2;
  const degree = new Float64Array(n),
    edges = [];
  const U = new Float64Array(n),
    V = new Float64Array(n);
  function edge(a, b, x, y, w) {
    edges.push(a, b, w);
    degree[a] += w;
    degree[b] += w;
    U[a] -= x * w;
    U[b] += x * w;
    V[a] -= y * w;
    V[b] += y * w;
  }
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i],
      b = idx[i + 1],
      c = idx[i + 2];
    let L = 0,
      M = 0,
      F = 0;
    for (let k = 0; k < 3; k++) {
      const x = p[3 * b + k] - p[3 * a + k],
        y = p[3 * c + k] - p[3 * a + k];
      L += x * x;
      M += y * y;
      F += x * y;
    }
    const twice = Math.sqrt(Math.max(0, L * M - F * F));
    if (twice < 1e-14) continue;
    const h = Math.sqrt(L),
      s = F / h,
      t = twice / h;
    const ux = (uv[b * 2] - uv[a * 2]) / h,
      vx = (2 * (uv[2 * b + 1] - uv[2 * a + 1])) / h;
    const uy = (uv[2 * c] - uv[2 * a] - ux * s) / t,
      vy = (2 * (uv[c * 2 + 1] - uv[2 * a + 1]) - vx * s) / t;
    const sign = ux * vy >= uy * vx ? 1 : -1;
    const x = ux + sign * vy,
      y = vx - sign * uy,
      len = Math.hypot(x, y);
    const co = len ? x / len : 1,
      si = len ? y / len : 0;
    const bx = h * co,
      by = h * si,
      cx = s * co - sign * t * si,
      cy = s * si + sign * t * co;
    const weight = twice / (L + M - F);
    edge(a, b, bx, by, weight);
    edge(a, c, cx, cy, weight);
    edge(b, c, cx - bx, cy - by, weight);
  }
  const result = new Float32Array(uv.length);
  function solve(axis, vector) {
    const x = new Float64Array(n),
      d = new Float64Array(n),
      q = new Float64Array(n);
    const mul = (v) => {
      q.fill(0);
      for (let i = 0; i < edges.length; i += 3) {
        const a = edges[i],
          b = edges[i + 1],
          y = (v[a] - v[b]) * edges[i + 2];
        q[a] += y;
        q[b] -= y;
      }
    };
    for (let i = 0; i < n; i++) x[i] = uv[2 * i + axis] * (1 + axis);
    mul(x);
    let norm = 0;
    for (let i = 0; i < n; i++) {
      vector[i] -= q[i];
      d[i] = vector[i] / (degree[i] || 1);
      norm += vector[i] * d[i];
    }
    for (let step = 0; step < 140 && norm > 1e-16; step++) {
      mul(d);
      let dot = 0;
      for (let i = 0; i < n; i++) dot += d[i] * q[i];
      if (dot < 1e-20) break;
      const alpha = norm / dot;
      let next = 0;
      for (let i = 0; i < n; i++) {
        x[i] += alpha * d[i];
        vector[i] -= alpha * q[i];
        next += (vector[i] * vector[i]) / (degree[i] || 1);
      }
      for (let i = 0; i < n; i++) d[i] = vector[i] / (degree[i] || 1) + (next / norm) * d[i];
      norm = next;
    }
    for (let i = 0; i < n; i++) result[2 * i + axis] = x[i] / (axis + 1);
  }
  const priorU = U.slice(),
    priorV = V.slice();
  solve(0, U);
  solve(1, V);
  // A complete turn on the trunk should wrap to a whole number of tiles.
  // Only weld seams with a viable one-tile span. A narrow twig forced to one
  // full wrap would lose the physical scale we just recovered.
  const original = edges.slice(),
    at = new Map(),
    parent = Int32Array.from({ length: n }, (_, i) => i);
  const du = new Float64Array(n);
  let pairs = 0;
  for (let i = 0; i < n; i++) {
    const key = [0, 1, 2].map((k) => Math.round(p[3 * i + k] * 1e5)).join(',');
    if (!at.has(key)) {
      at.set(key, i);
      continue;
    }
    const j = at.get(key);
    const delta = uv[2 * i] - uv[2 * j];
    if (Math.abs(delta - Math.round(delta)) > 0.0001 || Math.abs(uv[2 * i + 1] - uv[2 * j + 1]) > 0.0001)
      continue;
    const width = result[2 * i] - result[2 * j];
    if (
      Math.abs(width) < 0.76 ||
      Math.abs(delta - width) > 0.56 ||
      Math.abs(result[2 * i + 1] - result[2 * j + 1]) > 0.18
    )
      continue;
    parent[i] = j;
    du[i] = Math.round(delta);
    pairs++;
  }
  if (pairs) {
    edges.length = 0;
    degree.fill(0);
    U.set(priorU);
    V.set(priorV);
    for (let i = 0; i < n; i++)
      if (i !== parent[i]) {
        U[parent[i]] += U[i];
        V[parent[i]] += V[i];
        U[i] = 0;
        V[i] = 0;
      }
    for (let k = 0; k < original.length; k += 3) {
      const a = original[k],
        b = original[k + 1];
      if (parent[a] !== parent[b]) edge(parent[a], parent[b], du[a] - du[b], 0, original[k + 2]);
    }
    solve(0, U);
    solve(1, V);
    for (let i = 0; i < n; i++)
      if (parent[i] !== i) {
        result[2 * i] = result[2 * parent[i]] + du[i];
        result[2 * i + 1] = result[2 * parent[i] + 1];
      }
  }
  return result;
}
export function fitBark(bytes) {
  const { json, data } = unpack(Buffer.from(bytes));
  if (json.asset.extras?.barkVersion) return bytes;
  const prim = json.meshes
    .flatMap((m) => m.primitives)
    .find((p) => json.materials[p.material].name === 'bark');
  if (!prim) return bytes;
  const read = (id) => {
    const a = json.accessors[id],
      v = json.bufferViews[a.bufferView];
    const Type = { 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }[a.componentType];
    const stride = { SCALAR: 1, VEC2: 2, VEC3: 3 }[a.type];
    if (
      !Type ||
      !stride ||
      v.buffer !== 0 ||
      (v.byteStride && v.byteStride !== stride * Type.BYTES_PER_ELEMENT)
    )
      throw Error('Expected unpacked oak attributes.');
    return new Type(
      data.buffer,
      data.byteOffset + (v.byteOffset ?? 0) + (a.byteOffset ?? 0),
      a.count * stride,
    );
  };
  const target = prim.attributes.TEXCOORD_0,
    uv = read(target);
  const mapped = barkCoordinates(read(prim.attributes.POSITION), uv, read(prim.indices));
  const min = [Infinity, Infinity],
    max = [-Infinity, -Infinity];
  for (const [i, x] of mapped.entries()) {
    if (!Number.isFinite(x)) throw Error('Invalid bark coordinates.');
    min[i % 2] = Math.min(x, min[i % 2]);
    max[i % 2] = Math.max(x, max[i % 2]);
  }
  uv.set(mapped);
  Object.assign(json.accessors[target], { min, max });
  json.asset.extras = { ...json.asset.extras, barkVersion: 1 };
  return glb(json, data);
}
