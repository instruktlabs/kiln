// Pieces -> one sheet of pictures. Packs the flat pieces, finds the place behind every texel, and asks the look what it is there.
import * as THREE from 'three';
import { potpack } from 'three/examples/jsm/libs/potpack.module.js';
import { MeshBVH } from 'three-mesh-bvh';
import { spot } from './base.mjs';
import { cells3, linear, noise3 } from './paint.mjs';

const srgb = (v) =>
  Math.round(
    255 * (v <= 0.0031308 ? 12.92 * Math.max(0, v) : 1.055 * Math.min(1, v) ** (1 / 2.4) - 0.055),
  );
/** Gives each piece its place on the sheet: every chart is turned to lie along the sheet and packed. `more` is how much finer a piece is than the rest. */
export function pack(pieces, size, pad = 4) {
  const boxes = [];
  for (const p of pieces) {
    const n = Math.max(...p.chart) + 1,
      c = Array.from({ length: n }, () => ({ p, x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9, at: [] }));
    for (let i = 0; i < p.chart.length; i++) {
      const b = c[p.chart[i]],
        x = p.flat[i * 2],
        y = p.flat[i * 2 + 1];
      b.x0 = Math.min(b.x0, x);
      b.y0 = Math.min(b.y0, y);
      b.x1 = Math.max(b.x1, x);
      b.y1 = Math.max(b.y1, y);
      b.at.push(i);
    }
    c.forEach((b, i) => {
      b.more = typeof p.more === 'function' ? p.more(i) : (p.more ?? 1);
    });
    boxes.push(...c.filter((b) => b.at.length));
    p.uv = new Float32Array(p.chart.length * 2);
  }
  let lo = 20,
    hi = 40000,
    best;
  for (let t = 0; t < 20; t++) {
    const d = Math.sqrt(lo * hi);
    for (const b of boxes) {
      const k = d * b.more,
        w = (b.x1 - b.x0) * k,
        h = (b.y1 - b.y0) * k;
      b.turn = h > w;
      b.w = Math.ceil(b.turn ? h : w) + pad * 2;
      b.h = Math.ceil(b.turn ? w : h) + pad * 2;
    }
    const r = potpack(boxes);
    if (Math.max(r.w, r.h) <= size) {
      lo = d;
      best = boxes.map((b) => ({ x: b.x, y: b.y, turn: b.turn }));
    } else hi = d;
  }
  boxes.forEach((b, i) => {
    const k = lo * b.more;
    for (const j of b.at) {
      const x = (b.p.flat[j * 2] - b.x0) * k,
        y = (b.p.flat[j * 2 + 1] - b.y0) * k;
      b.p.uv[j * 2] = (best[i].x + pad + (best[i].turn ? y : x)) / size;
      b.p.uv[j * 2 + 1] = (best[i].y + pad + (best[i].turn ? (b.x1 - b.x0) * k - x : y)) / size;
    }
  });
  return lo;
}
/** What a look is asked with. One object, filled again for every place. */
class At {
  constructor() {
    this.p = [0, 0, 0];
    this.along = this.round = this.across = this.rim = this.share = 0;
    this.open = this.seam = 1;
    this.seed = 0;
  }
  get x() {
    return this.p[0];
  }
  get y() {
    return this.p[1];
  }
  get z() {
    return this.p[2];
  }
  /** 0 to 1, changing over `size` metres; or [along, across] for noise that is drawn out one way; or [x, y, z] for one drawn out along an axis of the room. */
  noise(size) {
    const o = this.seed + 300;
    if (size.length === 3)
      return noise3(this.p[0] / size[0] + o, this.p[1] / size[1] + o, this.p[2] / size[2] + o);
    if (typeof size === 'number') {
      const [x, y, z] = this.p,
        u = 0.8 * x + 0.48 * y + 0.36 * z,
        v = -0.6 * x + 0.64 * y + 0.48 * z,
        w = -0.6 * y + 0.8 * z;
      return noise3(
        u / size + o,
        v / size + o,
        w / size + o,
      ); /* turned, or its grid shows on a plain plate */
    }
    return noise3(this.along / size[0] + o, this.across / size[1] + o, o);
  }
  /** 0 on the lines between scattered cells of about `size` metres, up to 1 in the middle of each: the grain of skin and leather, hammer marks, cracks. */
  cells(size) {
    const o = this.seed + 300;
    return cells3(this.p[0] / size + o, this.p[1] / size + o, this.p[2] / size + o);
  }
  /** How far it is to a place, a line of places, or the nearest of a list of lines. */
  to(what) {
    const [x, y, z] = this.p;
    let best = Infinity;
    for (const b of balls(what)) {
      if (best < Infinity && Math.hypot(x - b.c[0], y - b.c[1], z - b.c[2]) - b.r > Math.sqrt(best))
        continue;
      const d = far2(this.p, b);
      if (d < best) best = d;
    }
    return Math.sqrt(best);
  }
  /** 1 on it, and 0 from `within` metres on: the same as step(within, 0, at.to(what)), but far things cost nothing. */
  near(what, within) {
    const [x, y, z] = this.p;
    let best = within * within;
    for (const b of balls(what)) {
      const r = b.r + within;
      if ((x - b.c[0]) ** 2 + (y - b.c[1]) ** 2 + (z - b.c[2]) ** 2 < r * r) {
        const d = far2(this.p, b);
        if (d < best) best = d;
      }
    }
    const t = 1 - Math.sqrt(best) / within;
    return t * t * (3 - 2 * t);
  }
}
const known = new WeakMap();
/** A list of lines as short straight pieces, each line with a ball round it, so that far ones cost nothing. */
function balls(what) {
  let L = known.get(what);
  if (L) return L;
  const isPlace = (v) => !Array.isArray(v) || typeof v[0] === 'number',
    lines = isPlace(what)
      ? [[what]]
      : what.every(isPlace)
        ? [what]
        : what.map((l) => (isPlace(l) ? [l] : l));
  L = lines.map((line) => {
    const P = line.map((p) => spot(p)),
      c = [0, 1, 2].map((k) => P.reduce((s, p) => s + p[k], 0) / P.length),
      r = Math.max(...P.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]))),
      S = new Float64Array(Math.max(1, P.length - 1) * 7);
    for (let i = 0; i < Math.max(1, P.length - 1); i++) {
      const q = P[i + 1] ?? P[i],
        d = [0, 1, 2].map((k) => q[k] - P[i][k]);
      S.set([...P[i], ...d, 1 / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2 || 1)], i * 7);
    }
    return { c, r, S };
  });
  if (typeof what === 'object') known.set(what, L);
  return L;
}
function far2([x, y, z], { S }) {
  let best = Infinity;
  for (let o = 0; o < S.length; o += 7) {
    const a = x - S[o],
      b = y - S[o + 1],
      c = z - S[o + 2],
      t = Math.min(1, Math.max(0, (a * S[o + 3] + b * S[o + 4] + c * S[o + 5]) * S[o + 6])),
      d = (a - S[o + 3] * t) ** 2 + (b - S[o + 4] * t) ** 2 + (c - S[o + 5] * t) ** 2;
    if (d < best) best = d;
  }
  return best;
}
export const ask = () => new At();

/**
 * pieces: { P, N, T (x, y, z, w), I, uv, look, seed, more, rim(along, round), along, round, across, true(i, j, k, u, v, w, place): the normal of the real surface without its relief }
 */
export function bake(
  pieces,
  { size = 1024, grid = 256, rays = 24, reach = 0.12, log = {}, beside } = {},
) {
  const clock = (name, f) => {
    const t = performance.now(),
      r = f();
    log[name] = Math.round(performance.now() - t);
    return r;
  };
  const cover = (S) => {
    const own = new Int32Array(S * S).fill(-1),
      tri = new Int32Array(S * S),
      bu = new Float32Array(S * S),
      bv = new Float32Array(S * S);
    let filled = 0;
    pieces.forEach((p, k) => {
      const { I, uv: U } = p;
      for (let t = 0; t < I.length; t += 3) {
        const a = I[t],
          b = I[t + 1],
          c = I[t + 2],
          ax = U[a * 2] * S,
          ay = U[a * 2 + 1] * S,
          bx = U[b * 2] * S,
          by = U[b * 2 + 1] * S,
          cx = U[c * 2] * S,
          cy = U[c * 2 + 1] * S,
          d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
        if (Math.abs(d) < 1e-12) continue;
        const y1 = Math.min(S - 1, Math.ceil(Math.max(ay, by, cy))),
          x1 = Math.min(S - 1, Math.ceil(Math.max(ax, bx, cx))),
          x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
        for (let y = Math.max(0, Math.floor(Math.min(ay, by, cy))); y <= y1; y++)
          for (let x = x0; x <= x1; x++) {
            const u = ((by - cy) * (x + 0.5 - cx) + (cx - bx) * (y + 0.5 - cy)) / d,
              v = ((cy - ay) * (x + 0.5 - cx) + (ax - cx) * (y + 0.5 - cy)) / d;
            if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
            const o = y * S + x;
            if (own[o] < 0) filled++;
            own[o] = k * 64 + p.chart[a];
            tri[o] = t;
            bu[o] = u;
            bv[o] = v;
          }
      }
    });
    return { own, tri, bu, bv, filled: filled / S / S };
  };
  const big = clock('texels', () => cover(size)),
    small = cover(grid),
    open = new Float32Array(grid * grid).fill(1);
  const mix3 = (A, a, b, c, u, v, out, n = 3) => {
    const w = 1 - u - v;
    for (let q = 0; q < n; q++) out[q] = A[a * n + q] * u + A[b * n + q] * v + A[c * n + q] * w;
    return out;
  };
  clock('light', () => {
    const all = pieces.flatMap((p) => {
      const o = [];
      for (const i of p.I) o.push(p.P[i * 3], p.P[i * 3 + 1], p.P[i * 3 + 2]);
      return o;
    });
    if (beside)
      for (const i of beside.I) all.push(beside.P[i * 3], beside.P[i * 3 + 1], beside.P[i * 3 + 2]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(all, 3));
    const tree = new MeshBVH(g);
    const dirs = Array.from({ length: rays }, (_, i) => {
        const r = Math.sqrt((i + 0.5) / rays),
          a = i * Math.PI * (3 - Math.sqrt(5));
        return [r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - r * r)];
      }),
      ray = new THREE.Ray(),
      n = new THREE.Vector3(),
      t = new THREE.Vector3(),
      b = new THREE.Vector3(),
      P = [0, 0, 0],
      N = [0, 0, 0];
    const places = new Float32Array(grid * grid * 3),
      faces = new Float32Array(grid * grid * 3);
    for (let o = 0; o < grid * grid; o++) {
      const k = small.own[o];
      if (k < 0) continue;
      const p = pieces[k >> 6],
        q = small.tri[o],
        [i, j, l] = [p.I[q], p.I[q + 1], p.I[q + 2]];
      mix3(p.P, i, j, l, small.bu[o], small.bv[o], P);
      mix3(p.N, i, j, l, small.bu[o], small.bv[o], N);
      n.set(...N).normalize();
      places.set(P, o * 3);
      faces.set([n.x, n.y, n.z], o * 3);
      t.set(Math.abs(n.x) < 0.9 ? 1 : 0, Math.abs(n.x) < 0.9 ? 0 : 1, 0)
        .cross(n)
        .normalize();
      b.crossVectors(n, t);
      const spin = (((o * 2654435761) >>> 0) / 4294967296) * 6.283,
        cs = Math.cos(spin),
        sn = Math.sin(spin);
      let dark = 0;
      for (const d of dirs) {
        const dx = d[0] * cs - d[1] * sn,
          dy = d[0] * sn + d[1] * cs;
        ray.origin.set(P[0], P[1], P[2]).addScaledVector(n, 4e-4);
        ray.direction
          .set(0, 0, 0)
          .addScaledVector(t, dx)
          .addScaledVector(b, dy)
          .addScaledVector(n, d[2]);
        const hit = tree.raycastFirst(ray, THREE.DoubleSide, 0, reach);
        if (hit) dark += 1 - (hit.distance / reach) * 0.7;
      }
      open[o] = 1 - dark / rays;
    }
    const src = open.slice();
    for (let y = 0; y < grid; y++)
      for (let x = 0; x < grid; x++) {
        const o = y * grid + x;
        if (small.own[o] < 0) continue;
        let s = 0,
          w = 0;
        for (let j = -2; j <= 2; j++)
          for (let i = -2; i <= 2; i++) {
            const q = (y + j) * grid + x + i;
            if (
              x + i < 0 ||
              y + j < 0 ||
              x + i >= grid ||
              y + j >= grid ||
              small.own[q] !== small.own[o]
            )
              continue;
            if (
              q !== o &&
              (faces[o * 3] * faces[q * 3] +
                faces[o * 3 + 1] * faces[q * 3 + 1] +
                faces[o * 3 + 2] * faces[q * 3 + 2] <
                0.7 ||
                Math.hypot(
                  places[o * 3] - places[q * 3],
                  places[o * 3 + 1] - places[q * 3 + 1],
                  places[o * 3 + 2] - places[q * 3 + 2],
                ) > 0.02)
            )
              continue;
            s += src[q];
            w++;
          }
        open[o] = s / w;
      }
  });
  const openAt = (x, y, k) => {
    const X = ((x + 0.5) * grid) / size - 0.5,
      Y = ((y + 0.5) * grid) / size - 0.5,
      i = Math.floor(X),
      j = Math.floor(Y);
    let s = 0,
      w = 0;
    for (let q = 0; q < 4; q++) {
      const a = Math.min(grid - 1, Math.max(0, i + (q & 1))),
        b = Math.min(grid - 1, Math.max(0, j + (q >> 1))),
        o = b * grid + a;
      if (small.own[o] !== k) continue;
      const m = Math.abs(1 - (q & 1) - (X - i)) * Math.abs(1 - (q >> 1) - (Y - j)) + 1e-4;
      s += open[o] * m;
      w += m;
    }
    return w ? s / w : 1;
  };
  const color = new Uint8Array(size * size * 4),
    orm = new Uint8Array(size * size * 4),
    normal = new Uint8Array(size * size * 4),
    H = new Float32Array(size * size),
    pos = new Float32Array(size * size * 3),
    at = new At();
  const fill = (p, t, u, v) => {
    const i = p.I[t],
      j = p.I[t + 1],
      l = p.I[t + 2],
      w = 1 - u - v;
    mix3(p.P, i, j, l, u, v, at.p);
    if (p.along) {
      at.along = p.along[i] * u + p.along[j] * v + p.along[l] * w;
      at.round = p.round[i] * u + p.round[j] * v + p.round[l] * w;
      at.across = p.across[i] * u + p.across[j] * v + p.across[l] * w;
      at.rim = p.rims ? p.rims[i] * u + p.rims[j] * v + p.rims[l] * w : p.rim(at.along, at.round);
      at.seam = 1;
      if (p.seams)
        for (const s of p.seams) at.seam = Math.min(at.seam, Math.abs(s[i] * u + s[j] * v + s[l] * w));
      at.share = at.along / p.long;
      if (p.girth) at.girth = p.girth[i] * u + p.girth[j] * v + p.girth[l] * w;
      if (p.edge) at.rim = p.edge[i] * u + p.edge[j] * v + p.edge[l] * w;
    } else at.rim = at.seam = 1;
    at.seed = p.seed;
  };
  clock('looks', () => {
    for (let o = 0; o < size * size; o++) {
      const k = big.own[o];
      if (k < 0) continue;
      const p = pieces[k >> 6];
      fill(p, big.tri[o], big.bu[o], big.bv[o]);
      at.open = openAt(o % size, (o / size) | 0, k);
      pos.set(at.p, o * 3);
      const s = p.look.look(at),
        c = linear(s.color);
      for (let q = 0; q < 3; q++) color[o * 4 + q] = srgb(c[q]);
      color[o * 4 + 3] = 255;
      orm[o * 4] = 255 * at.open;
      orm[o * 4 + 1] = 255 * Math.min(1, Math.max(0.04, s.rough));
      orm[o * 4 + 2] = 255 * (s.metal ?? 0);
      orm[o * 4 + 3] = 255;
      H[o] = s.height ?? 0;
    }
  });
  clock('normals', () => {
    const N = [0, 0, 0],
      T = [0, 0, 0, 0],
      E = [0, 0, 0],
      R = [0, 0, 0];
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const o = y * size + x,
          k = big.own[o];
        if (k < 0) {
          normal.set([128, 128, 255, 255], o * 4);
          continue;
        }
        const p = pieces[k >> 6],
          t = big.tri[o],
          [i, j, l] = [p.I[t], p.I[t + 1], p.I[t + 2]],
          u = big.bu[o],
          v = big.bv[o];
        const near = (a, b) => {
          if (x + a < 0 || y + b < 0 || x + a >= size || y + b >= size) return o;
          const q = o + a + b * size;
          return big.own[q] === k &&
            Math.abs(pos[q * 3] - pos[o * 3]) +
              Math.abs(pos[q * 3 + 1] - pos[o * 3 + 1]) +
              Math.abs(pos[q * 3 + 2] - pos[o * 3 + 2]) <
              0.006
            ? q
            : o;
        };
        // the surface without its relief, then the relief tilts it: n = m - slope along the surface
        p.true(i, j, l, u, v, R, pos, o);
        const a = near(-1, 0),
          b = near(1, 0),
          c = near(0, -1),
          d = near(0, 1),
          e1 = [0, 1, 2].map((q) => pos[b * 3 + q] - pos[a * 3 + q]),
          e2 = [0, 1, 2].map((q) => pos[d * 3 + q] - pos[c * 3 + q]),
          h1 = H[b] - H[a],
          h2 = H[d] - H[c],
          m11 = e1[0] ** 2 + e1[1] ** 2 + e1[2] ** 2,
          m22 = e2[0] ** 2 + e2[1] ** 2 + e2[2] ** 2,
          m12 = e1[0] * e2[0] + e1[1] * e2[1] + e1[2] * e2[2],
          det = m11 * m22 - m12 * m12;
        if (det > 1e-20 * 1e-4) {
          const g1 = (h1 * m22 - h2 * m12) / det,
            g2 = (h2 * m11 - h1 * m12) / det;
          for (let q = 0; q < 3; q++) R[q] -= e1[q] * g1 + e2[q] * g2;
        }
        const rl = Math.hypot(...R) || 1;
        mix3(p.N, i, j, l, u, v, N);
        const nl = Math.hypot(...N) || 1;
        for (let q = 0; q < 3; q++) {
          N[q] /= nl;
          R[q] /= rl;
        }
        mix3(p.T, i, j, l, u, v, T, 4);
        const w = p.T[i * 4 + 3],
          tl = Math.hypot(T[0], T[1], T[2]) || 1;
        for (let q = 0; q < 3; q++) T[q] /= tl;
        E[0] = (N[1] * T[2] - N[2] * T[1]) * w;
        E[1] = (N[2] * T[0] - N[0] * T[2]) * w;
        E[2] = (N[0] * T[1] - N[1] * T[0]) * w;
        // R = a T + b E + c N, where T and N are not quite at right angles
        const nt = N[0] * T[0] + N[1] * T[1] + N[2] * T[2],
          rn = R[0] * N[0] + R[1] * N[1] + R[2] * N[2],
          rt = R[0] * T[0] + R[1] * T[1] + R[2] * T[2],
          ee = E[0] ** 2 + E[1] ** 2 + E[2] ** 2 || 1,
          f = 1 - nt * nt || 1,
          tx = (rt - nt * rn) / f,
          tz = Math.max(0.05, (rn - nt * rt) / f),
          ty = (R[0] * E[0] + R[1] * E[1] + R[2] * E[2]) / ee,
          s = Math.hypot(tx, ty, tz);
        normal.set(
          [127.5 + (127.5 * tx) / s, 127.5 + (127.5 * ty) / s, 127.5 + (127.5 * tz) / s, 255],
          o * 4,
        );
      }
  });
  clock('fill', () => {
    for (const t of [color, orm, normal]) {
      let S = size,
        level = { S, v: new Float32Array(S * S * 4) };
      const stack = [level];
      for (let o = 0; o < S * S; o++)
        if (big.own[o] >= 0) {
          for (let q = 0; q < 3; q++) level.v[o * 4 + q] = t[o * 4 + q];
          level.v[o * 4 + 3] = 1;
        }
      while (S > 1) {
        const h = S >> 1,
          up = new Float32Array(h * h * 4);
        for (let y = 0; y < h; y++)
          for (let x = 0; x < h; x++) {
            const o = (y * h + x) * 4;
            let w = 0;
            for (let e = 0; e < 4; e++) {
              const q = ((2 * y + (e >> 1)) * S + 2 * x + (e & 1)) * 4,
                m = level.v[q + 3];
              if (!m) continue;
              w += m;
              for (let c = 0; c < 3; c++) up[o + c] += level.v[q + c] * m;
            }
            if (w) {
              for (let c = 0; c < 3; c++) up[o + c] /= w;
              up[o + 3] = 1;
            }
          }
        S = h;
        level = { S, v: up };
        stack.push(level);
      }
      for (let n = stack.length - 2; n >= 0; n--) {
        const a = stack[n],
          b = stack[n + 1];
        for (let y = 0; y < a.S; y++)
          for (let x = 0; x < a.S; x++) {
            const o = (y * a.S + x) * 4;
            if (a.v[o + 3]) continue;
            const q = ((y >> 1) * b.S + (x >> 1)) * 4;
            for (let c = 0; c < 4; c++) a.v[o + c] = b.v[q + c];
          }
      }
      for (let o = 0; o < size * size; o++)
        if (big.own[o] < 0) {
          for (let q = 0; q < 3; q++) t[o * 4 + q] = stack[0].v[o * 4 + q];
          t[o * 4 + 3] = 255;
        }
    }
  });
  return { color, orm, normal, size, filled: big.filled };
}
