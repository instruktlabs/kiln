// Thickness and hems of the clothes, and one sheet of pictures for all of them.
import '../../../look/page.mjs';
import { bake, pack } from './bake.mjs';
import { garments, names, poses, skinIn } from './clothe.mjs';
import { keep, kept, note, skin } from './dress.mjs';
import { raise, smooth } from './layer.mjs';
import { steelAt } from './press.mjs';
import { tangents } from './tangent.mjs';

const pickW = (W, from) => {
    const J = new Uint16Array(from.length * 4),
      V = new Float32Array(from.length * 4);
    from.forEach((n, i) => {
      for (let k = 0; k < 4; k++) {
        J[i * 4 + k] = W.J[n * 4 + k];
        V[i * 4 + k] = W.V[n * 4 + k];
      }
    });
    return { J, V, keep: 4 };
  },
  sub = (A, from, k = 3) => {
    const o = new Float64Array(from.length * k);
    from.forEach((n, i) => {
      for (let c = 0; c < k; c++) o[i * k + c] = A[n * k + c];
    });
    return o;
  };
/** Every garment with its thickness: points, normals and triangles in each pose, where they lie on the flat cloth, and the joints they go with. */
export function solid() {
  const cut = kept('clothes-cut'),
    hung = kept('clothes-hung'),
    out = [];
  for (const t of garments) {
    const name = names.get(t),
      c = cut[name],
      h = hung[name];
    if (!h?.S) continue;
    if (c?.kind === 'sole') {
      const m = c.half / 3,
        strip = (c.rows - 1) * c.count * 2,
        _base = [],
        from = [],
        I = [],
        flat = [],
        chart = [],
        id = new Map(),
        put = (i, k) => {
          const key = `${i} ${k}`;
          if (!id.has(key)) {
            id.set(key, from.length);
            from.push(i);
            const r = i % (c.P.length / 6);
            flat.push(...(k ? [c.P[r * 3], c.P[r * 3 + 2]] : [c.along[i], c.across[i] * 0.003]));
            chart.push(k);
          }
          return id.get(key);
        };
      for (let q = 0; q < c.I.length / 3; q++) {
        const k = q % m >= strip ? 1 : 0;
        I.push(put(c.I[q * 3], k), put(c.I[q * 3 + 1], k), put(c.I[q * 3 + 2], k));
      }
      const pos = h.S.map((S) => sub(S, from)),
        N = pos.map((P) => smoothAt(P, I)),
        n = from.length;
      out.push({
        name,
        t,
        P: pos,
        N,
        I: Int32Array.from(I),
        flat,
        chart,
        W: pickW(c.W, from),
        along: from.map((i) => c.along[i]),
        across: from.map((i) => c.across[i] * 0.003),
        rims: new Float64Array(n).fill(1),
        seams: [new Float64Array(n).fill(1)],
        draw: (q) => q < m,
        bent: false,
        more: 0.8,
      });
      continue;
    }
    const isCloak = !c,
      I0 = isCloak ? h.I : c.I,
      n = h.S[0].length / 3,
      W = isCloak ? h.W : c.W,
      u = isCloak ? Float64Array.from({ length: n }, (_, i) => Math.abs(h.X0[i * 3])) : c.u,
      v = isCloak ? Float64Array.from({ length: n }, (_, i) => h.X0[i * 3 + 1]) : c.v,
      right = isCloak
        ? Uint8Array.from({ length: n }, (_, i) => (h.X0[i * 3] < -1e-6 ? 1 : 0))
        : c.right,
      g = isCloak
        ? {
            rim: rimFlat(h),
            seam: [new Float64Array(n).fill(1)],
            chart: new Uint8Array(I0.length / 3),
            thick: h.thick,
            hem: h.hem,
            detail: h.detail,
          }
        : c;
    const r = raise(
        { P: h.S[0], I: I0, chart: g.chart, rim: g.rim },
        { thick: g.thick, hem: g.hem, step: g.detail * 1.2 },
      ),
      L = r.list,
      all = h.S.map((S) => r.pose(S));
    // where the round edge lies on the flat cloth: beyond the edge
    const way = new Map(),
      third = new Map();
    for (let q = 0; q < I0.length; q += 3)
      for (let k = 0; k < 3; k++) {
        const a = I0[q + k],
          b = I0[q + ((k + 1) % 3)],
          key = a < b ? a * n + b : b * n + a;
        third.has(key)
          ? third.set(key, null)
          : third.set(key, [a, b, I0[q + ((k + 2) % 3)], g.chart[q / 3]]);
      }
    for (const e of third.values())
      if (e) {
        const [a, b, o, ch] = e,
          d = [u[b] - u[a], v[b] - v[a]],
          l = Math.hypot(...d) || 1;
        let w = [d[1] / l, -d[0] / l];
        if (w[0] * (u[o] - u[a]) + w[1] * (v[o] - v[a]) > 0) w = [-w[0], -w[1]];
        for (const i of [a, b]) {
          const key = `${i} ${ch}`,
            s = way.get(key) ?? [0, 0];
          way.set(key, [s[0] + w[0], s[1] + w[1]]);
        }
      }
    const flat = L.flatMap((q) => {
      const x = [u[q.node], v[q.node]];
      if (q.kind !== 1) return x;
      const w = way.get(`${q.node} ${q.chart}`) ?? [0, 0],
        l = Math.hypot(...w) || 1,
        far = Math.max(0.0025, (g.thick / 2) * ((q.way * Math.PI) / 180)) * (q.way / 180 || 0);
      return [x[0] + (w[0] / l) * far, x[1] + (w[1] / l) * far];
    });
    const draw = new Uint8Array(r.I.length / 3);
    for (let q = 0; q < draw.length; q++) {
      const l = [0, 1, 2].map((k) => L[r.I[q * 3 + k]]);
      draw[q] = l.every((x) => !right[x.node]) && !l.some((x) => x.kind === 2) ? 1 : 0;
    }
    out.push({
      name,
      t,
      P: all.map((a) => a.P),
      N: all.map((a) => a.N),
      I: r.I,
      flat,
      chart: L.map((q) => q.chart),
      W: pickW(
        W,
        L.map((q) => q.node),
      ),
      along: L.map((q) => v[q.node]),
      across: L.map((q) => u[q.node]),
      rims: Float64Array.from(L, (q) => (q.kind === 1 && q.way ? 0 : g.rim[q.node])),
      seams: g.seam.map((A) => Float64Array.from(L, (q) => A[q.node])),
      draw: (q) => draw[q],
      bent: name !== 'boots',
      more: isCloak ? 0.62 : name === 'hose' ? 0.6 : name === 'belt' ? 1.3 : 1,
      outside: L.map((q) => q.way === 0),
    });
  }
  for (const [name, h] of Object.entries(hung))
    if (h.plain) {
      const n = h.P.length / 3,
        N = h.S.map((P) => {
          const q = smoothAt(P, h.I);
          return q;
        });
      out.push({
        name,
        t: { look: lookOf(name) },
        P: h.S,
        N,
        I: h.I,
        flat: h.flat,
        chart: new Array(n).fill(0),
        W: h.W,
        along: h.flat.filter((_, i) => i % 2),
        across: h.flat.filter((_, i) => !(i % 2)),
        rims: new Float64Array(n).fill(1),
        seams: [new Float64Array(n).fill(1)],
        draw: (q) => q < h.one,
        bent: !!h.bent,
        more: 1.5,
      });
    }
  return out;
}
const lookOf = (name) =>
  garments.map((t) => t.o?.[name === 'clasps' ? 'clasp' : name]).find(Boolean)?.look;
const rimFlat = (h) => {
  const n = h.NX * h.NY,
    long = h.detail * (h.NY - 1);
  return Float64Array.from({ length: n }, (_, k) => {
    const i = k % h.NX,
      j = (k / h.NX) | 0,
      wide = Math.abs(h.X0[j * h.NX * 3]) * 2;
    return Math.min(
      j * h.detail,
      long - j * h.detail,
      (i * wide) / (h.NX - 1),
      ((h.NX - 1 - i) * wide) / (h.NX - 1),
    );
  });
};
/** Normals of a shape with sharp edges: points that share a place share their normal only if the faces turn little. */
function smoothAt(P, I) {
  const key = new Map(),
    id = Int32Array.from({ length: P.length / 3 }, (_, i) => {
      const k = `${Math.round(P[i * 3] * 1e5)},${Math.round(P[i * 3 + 1] * 1e5)},${Math.round(P[i * 3 + 2] * 1e5)}`;
      if (!key.has(k)) key.set(k, i);
      return key.get(k);
    }),
    N = smooth(
      P,
      I.map((v) => id[v]),
    );
  return Float64Array.from(P, (_, q) => N[id[(q / 3) | 0] * 3 + (q % 3)]);
}

export async function pictures(size = Number(process.env.SIZE ?? 2048)) {
  const list = solid(),
    S0 = skinIn(poses[0].v).P;
  const pieces = list.map((g, i) => ({
      name: g.name,
      flat: g.flat,
      chart: g.chart,
      more: g.more,
      seed: 3.1 + i * 7.31,
    })),
    texels = pack(pieces, size, 5);
  for (const [i, g] of list.entries()) {
    const t = await tangents(g.P[0], g.N[0], pieces[i].uv, g.I);
    g.uv = Float32Array.from(sub(pieces[i].uv, t.from, 2));
    g.T = t.T;
    g.from = t.from;
    g.P = g.P.map((P) => sub(P, t.from));
    g.N = g.N.map((N) => sub(N, t.from));
    g.W = pickW(g.W, t.from);
    g.I2 = t.I;
    g.seams = g.seams.map((A) => Float64Array.from(t.from, (q) => A[q]));
    for (const k of ['along', 'across', 'rims', 'chart'])
      g[k] = Float64Array.from(t.from, (q) => g[k][q]);
  }
  const beside = { P: [], I: [] };
  const add = (P, I) => {
    const o = beside.P.length / 3;
    for (const v of P) beside.P.push(v);
    for (const k of I) beside.I.push(k + o);
  };
  add(S0, skin.I);
  {
    const s = steelAt(poses);
    s.worn.forEach((m, q) => {
      if (/mail|breast|back|lame|forearm|strap|belt/.test(m.name)) add(s.P[0][q], m.I);
    });
  }
  const sheets = list.map((g, i) => {
    const I = [];
    const rest = [];
    for (let q = 0; q < g.I2.length / 3; q++)
      (g.draw(q) ? I : rest).push(g.I2[q * 3], g.I2[q * 3 + 1], g.I2[q * 3 + 2]);
    add(g.P[0], rest);
    return {
      P: g.P[0],
      N: g.N[0],
      T: g.T,
      I: Int32Array.from(I),
      uv: g.uv,
      chart: Array.from(g.chart),
      look: g.t.look,
      seed: pieces[i].seed,
      along: g.along,
      across: g.across,
      round: g.along,
      rims: g.rims,
      seams: g.seams,
      long: 1,
      rim: () => 1,
      true: (a, b, c, u, v, o) => {
        const w = 1 - u - v;
        for (let k = 0; k < 3; k++)
          o[k] = g.N[0][a * 3 + k] * u + g.N[0][b * 3 + k] * v + g.N[0][c * 3 + k] * w;
        const l = Math.hypot(...o) || 1;
        for (let k = 0; k < 3; k++) o[k] /= l;
      },
    };
  });
  const ms = {},
    maps = bake(sheets, {
      size,
      grid: size / 4,
      rays: Number(process.env.RAYS ?? 20),
      reach: 0.14,
      log: ms,
      beside,
    });
  note('pictures', { 'texels a metre': Math.round(texels), filled: +maps.filled.toFixed(2), ...ms });
  keep('clothes-maps', maps);
  keep(
    'clothes-solid',
    list.map(({ t, draw, ...g }) => ({ ...g, I: g.I2, I2: undefined })),
  );
  return list;
}
