// All that is worn and has a layout of its own goes onto one sheet of pictures and into one mesh: steel, leather, brass and mail are told apart by the pictures alone. A mirrored piece shares the picture of the first one.
import '../../../look/page.mjs';
import sharp from 'sharp';
import * as THREE from 'three';
import { relax } from '../../../look/relax.mjs';
import { bake, pack } from './bake.mjs';
import { back } from './rig.mjs';
import { tangents } from './tangent.mjs';

const pick = (A, from, k = 3, Kind = Float64Array) => {
  const o = new Kind(from.length * k);
  for (let i = 0; i < from.length; i++) for (let c = 0; c < k; c++) o[i * k + c] = A[from[i] * k + c];
  return o;
};
/** Relaxes a layout. Points that lie on each other in the layout count as one, or the rolled edge of a plate would stay behind while the plate inside it spreads. */
function eased(m) {
  const id = new Map(),
    to = [],
    first = [];
  for (let i = 0; i < m.chart.length; i++) {
    const k = [m.chart[i], ...[0, 1].map((c) => Math.round(m.flat[i * 2 + c] * 1e6))].join();
    if (!id.has(k)) {
      id.set(k, first.length);
      first.push(i);
    }
    to.push(id.get(k));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pick(m.P, first), 3));
  g.setIndex(Array.from(m.I, (i) => to[i]));
  const { flat } = relax(
    g,
    Array.from(pick(m.flat, first, 2)),
    first.map((i) => m.chart[i]),
    { rounds: 5, steps: 30 },
  );
  return to.flatMap((i) => [flat[i * 2], flat[i * 2 + 1]]);
}
/** What covers him all the way round is counted on the sheet as it unrolls, not by angle and height: where a neck widens into shoulders, lines of one angle run aslant, and rings of mail counted along them are pulled into strokes. */
function unrolled(m, flat) {
  let top = 1e9;
  for (let i = 1; i < flat.length; i += 2) top = Math.min(top, flat[i]);
  return {
    ...m,
    along: m.along.map((_, i) => flat[i * 2 + 1] - top),
    across: m.along.map((_, i) => flat[i * 2]),
    girth: m.along.map(() => 0.524),
  };
}
/** How far every point of a plate is from its rolled edge, in metres on the steel. */
function toEdge(m) {
  const n = m.chart.length,
    edge = [],
    o = new Float64Array(n);
  for (let i = m.outside; i < n; i++) if (m.chart[i] === 0) edge.push(i);
  const bead = new Set(edge);
  for (let i = 0; i < n; i++) {
    if (bead.has(i)) continue;
    let d = 1e9;
    for (const e of edge)
      d = Math.min(
        d,
        Math.hypot(
          m.P[i * 3] - m.P[e * 3],
          m.P[i * 3 + 1] - m.P[e * 3 + 1],
          m.P[i * 3 + 2] - m.P[e * 3 + 2],
        ),
      );
    o[i] = d;
  }
  return o;
}
/** `made`: what was laid, thing by thing. Places are taken as he stands, so that what lies under something is dark there. */
export async function sheetOf(made, MS, { size, grid, rays, note, more = [] }) {
  const entries = [...made],
    own = entries.flatMap(([t, m], i) => (!t.twin && m.flat ? [[m, i]] : [])),
    pieces = own.map(([m, index], k) => {
      const flat = m.size && m.I.length > 900 ? eased(m) : m.flat;
      if (m.girth) m = unrolled(m, flat);
      return {
        index,
        name: m.name,
        P: m.held === undefined ? m.P : m.P.map((v, i) => (i % 3 ? v : v + 9 + m.held)),
        /* what is drawn is not dark because it lay in its scabbard */ N: m.N,
        I: m.I,
        W: m.W,
        flat,
        chart: m.chart,
        look: m.look,
        seed: k * 7.31,
        along: Float64Array.from(m.along),
        round: Float64Array.from(m.rimBy === 'across' ? m.across : m.round),
        across: Float64Array.from(m.across),
        girth: m.girth && Float64Array.from(m.girth),
        edge: m.outside && toEdge(m),
        long: m.long || 1,
        rims: m.rims && Float64Array.from(m.rims),
        rim: m.rim ?? (() => 1),
        more: (c) =>
          (m.outside && c === 1 ? 0.35 : m.girth ? 1.35 : m.size || m.rim ? 1 : 1.3) * (m.finer ?? 1),
      };
    });
  const texels = pack(pieces, size);
  for (const p of pieces) {
    const t = await tangents(p.P, p.N, p.uv, p.I);
    Object.assign(p, {
      P: pick(p.P, t.from),
      N: pick(p.N, t.from),
      uv: pick(p.uv, t.from, 2, Float32Array),
      I: t.I,
      T: t.T,
      chart: Array.from(t.from, (i) => p.chart[i]),
      along: pick(p.along, t.from, 1),
      round: pick(p.round, t.from, 1),
      across: pick(p.across, t.from, 1),
      girth: p.girth && pick(p.girth, t.from, 1),
      rims: p.rims && pick(p.rims, t.from, 1),
      edge: p.edge && pick(p.edge, t.from, 1),
      from: t.from,
    });
    p.true = (i, j, k, u, v, out) => {
      const w = 1 - u - v;
      for (let q = 0; q < 3; q++) out[q] = p.N[i * 3 + q] * u + p.N[j * 3 + q] * v + p.N[k * 3 + q] * w;
      const l = Math.hypot(...out) || 1;
      for (let q = 0; q < 3; q++) out[q] /= l;
    };
  }
  const beside = { P: [], I: [] };
  for (const [t, m] of entries)
    if (t.twin && m.flat) {
      const o = beside.P.length / 3;
      for (const v of m.P) beside.P.push(v);
      for (const i of m.I) beside.I.push(i + o);
    }
  for (const m of more) {
    const o = beside.P.length / 3;
    for (const v of m.P) beside.P.push(v);
    for (const i of m.I) beside.I.push(i + o);
  }
  const log = {},
    maps = bake(pieces, { size, grid, rays, reach: 0.03, log, beside });
  note('sheet', { size, 'texels a metre': Math.round(texels), filled: +maps.filled.toFixed(2), ...log });
  return {
    maps,
    pieces: pieces.map(({ index, name, uv, I, T, from, W }) => {
      const J = pick(W.J, from, 4, Uint16Array),
        V = pick(W.V, from, 4, Float32Array),
        flat3 = new Float64Array(from.length * 3);
      for (let i = 0; i < from.length; i++) for (let c = 0; c < 3; c++) flat3[i * 3 + c] = T[i * 4 + c];
      const R = back(flat3, { J, V, keep: 4 }, MS),
        rest = new Float32Array(from.length * 4);
      for (let i = 0; i < from.length; i++) {
        const l = Math.hypot(R[i * 3], R[i * 3 + 1], R[i * 3 + 2]) || 1;
        rest.set([R[i * 3] / l, R[i * 3 + 1] / l, R[i * 3 + 2] / l, T[i * 4 + 3]], i * 4);
      }
      return { index, name, uv, I, T: rest, from };
    }),
  };
}
/** Left and right of everything as one set of points at rest. `all` are the pieces with their places, `nodeOf` the joint of what a hand holds. */
export function oneMesh(all, sheet, held) {
  const P = [],
    N = [],
    U = [],
    T = [],
    J = [],
    V = [],
    I = [],
    parts = [];
  all.forEach((m, a) => {
    const b = sheet.pieces.find((q) => q.index === (m.source ?? a));
    if (!b) return;
    const s = m.source === undefined ? 1 : -1,
      first = P.length / 3,
      start = I.length;
    for (let i = 0; i < b.from.length; i++) {
      const v = b.from[i];
      P.push(m.P[v * 3], m.P[v * 3 + 1], m.P[v * 3 + 2]);
      N.push(m.N[v * 3], m.N[v * 3 + 1], m.N[v * 3 + 2]);
      U.push(b.uv[i * 2], b.uv[i * 2 + 1]);
      T.push(s * b.T[i * 4], b.T[i * 4 + 1], b.T[i * 4 + 2], s * b.T[i * 4 + 3]);
      for (let k = 0; k < 4; k++) {
        J.push(m.held === undefined ? m.W.J[v * 4 + k] : k ? 0 : held(m.held));
        V.push(m.W.V[v * 4 + k]);
      }
    }
    for (let t = 0; t < b.I.length; t += 3)
      I.push(b.I[t] + first, b.I[t + (s > 0 ? 1 : 2)] + first, b.I[t + (s > 0 ? 2 : 1)] + first);
    parts.push({ name: m.name, triangles: (I.length - start) / 3 });
  });
  return { P, N, U, T, J, V, I, parts };
}
/** Pictures whose names are given become JPEG, which every viewer reads too. Normals stay as they are. */
export async function press(bytes, quality) {
  const view = new DataView(bytes.buffer, bytes.byteOffset),
    jl = view.getUint32(12, true),
    g = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jl))),
    bin = bytes.subarray(28 + jl, 28 + jl + view.getUint32(20 + jl, true)),
    swap = new Map();
  for (const m of g.materials ?? [])
    if (quality[m.name])
      for (const [t, q] of [
        [m.pbrMetallicRoughness?.baseColorTexture, quality[m.name].color],
        [m.pbrMetallicRoughness?.metallicRoughnessTexture, quality[m.name].orm],
        [m.normalTexture, quality[m.name].normal],
      ])
        if (t && q) {
          const i = g.images[g.textures[t.index].source];
          if (swap.has(i.bufferView)) continue;
          const v = g.bufferViews[i.bufferView],
            png = bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength);
          swap.set(
            i.bufferView,
            new Uint8Array(
              await sharp(Buffer.from(png))
                .jpeg({ quality: q, chromaSubsampling: '4:4:4', mozjpeg: true })
                .toBuffer(),
            ),
          );
          i.mimeType = 'image/jpeg';
        }
  const out = [];
  let size = 0;
  g.bufferViews.forEach((v, n) => {
    const d = swap.get(n) ?? bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength),
      pad = (4 - (size % 4)) % 4;
    if (pad) {
      out.push(new Uint8Array(pad));
      size += pad;
    }
    v.byteOffset = size;
    v.byteLength = d.byteLength;
    out.push(d);
    size += d.byteLength;
  });
  const pad = (4 - (size % 4)) % 4;
  if (pad) {
    out.push(new Uint8Array(pad));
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
  for (const b of out) {
    all.set(b, o);
    o += b.length;
  }
  return all;
}
