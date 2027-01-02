// Cloth as points and sides of triangles that want to keep the length they have on the flat cloth. It falls, lies on what is under it, folds where there is too much of it, and is slowed until it rests.
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { smooth } from './layer.mjs';

/** What cloth lies on: meshes that move from pose to pose. Asked for the plane that the nearest skin makes there. */
export class Under {
  constructor(parts) {
    // [{ P, I, more }]: `more` is how much farther cloth stays off this one
    this.parts = parts;
    const n = parts.reduce((s, p) => s + p.P.length / 3, 0),
      I = [];
    let o = 0;
    this.more = new Float32Array(n);
    for (const p of parts) {
      for (const i of p.I) I.push(i + o);
      this.more.fill(p.more ?? 0, o, o + p.P.length / 3);
      o += p.P.length / 3;
    }
    this.X = new Float32Array(n * 3);
    this.I = Uint32Array.from(I);
    this.fill(parts.map((p) => p.P));
    this.g = new THREE.BufferGeometry();
    this.g.setAttribute('position', new THREE.BufferAttribute(this.X, 3));
    this.g.setIndex(new THREE.BufferAttribute(this.I, 1));
    this.tree = new MeshBVH(this.g, { maxLeafTris: 6 });
    this.N = smooth(this.X, this.I);
    this.hit = {};
    this.v = new THREE.Vector3();
  }
  fill(list) {
    let o = 0;
    for (const P of list) {
      this.X.set(P, o);
      o += P.length;
    }
  }
  move(list) {
    this.fill(list);
    this.tree.refit();
    this.N = smooth(this.X, this.I);
  }
  /** out: nx ny nz, where the plane lies along it, and the distance (below 0: inside). */
  ask(x, y, z, far, out) {
    this.v.set(x, y, z);
    const h = this.tree.closestPointToPoint(this.v, this.hit, 0, far);
    if (!h) {
      out[4] = far;
      return out;
    }
    const { X, N, more } = this,
      f = this.tree.geometry.index.array,
      t = h.faceIndex * 3,
      [a, b, c] = [f[t], f[t + 1], f[t + 2]],
      p = h.point,
      k = bary(X, a * 3, b * 3, c * 3, p);
    let nx = 0,
      ny = 0,
      nz = 0,
      m = 0;
    for (let q = 0; q < 3; q++) {
      const i = q === 0 ? a : q === 1 ? b : c,
        w = k[q];
      nx += w * N[i * 3];
      ny += w * N[i * 3 + 1];
      nz += w * N[i * 3 + 2];
      m += w * more[i];
    }
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    const dx = x - p.x,
      dy = y - p.y,
      dz = z - p.z,
      side = dx * nx + dy * ny + dz * nz < 0 ? -1 : 1,
      d = h.distance;
    if (d > 0.002) {
      nx = (side * dx) / d;
      ny = (side * dy) / d;
      nz = (side * dz) / d;
    }
    out[0] = nx;
    out[1] = ny;
    out[2] = nz;
    out[3] = nx * p.x + ny * p.y + nz * p.z + m;
    out[4] = side * d - m;
    out[5] = h.faceIndex;
    return out;
  }
}
/**
 * Cloth that lies over the hem of a garment hangs straight down from it. Left alone it finds nothing to lie on below the hem, goes in under it, and what follows from above sags over the edge.
 * So a wall hangs from the hem: the outline of the lowest hand's breadth of part `k`, seen from above, down to the floor. It gives a little at the top, so that no ledge comes of it.
 */
export class Curtain {
  constructor(under, k, more = 0) {
    const size = (q) => q.P.length,
      from = under.parts.slice(0, k).reduce((s, q) => s + size(q), 0);
    Object.assign(this, { under, from, to: from + size(under.parts[k]), more });
    this.edge();
  }
  move(list) {
    this.under.move(list);
    this.edge();
  }
  edge() {
    const { X } = this.under,
      Q = [];
    let low = 9;
    for (let i = this.from; i < this.to; i += 3) low = Math.min(low, X[i + 1]);
    for (let i = this.from; i < this.to; i += 3) if (X[i + 1] < low + 0.05) Q.push([X[i], X[i + 2]]);
    Q.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const half = (L) => {
        const H = [];
        for (const p of L) {
          while (
            H.length > 1 &&
            (H.at(-1)[0] - H.at(-2)[0]) * (p[1] - H.at(-2)[1]) -
              (H.at(-1)[1] - H.at(-2)[1]) * (p[0] - H.at(-2)[0]) <=
              0
          )
            H.pop();
          H.push(p);
        }
        H.pop();
        return H;
      },
      H = [...half(Q), ...half(Q.slice().reverse())];
    this.low = low;
    this.sides = H.map((a, i) => {
      const b = H[(i + 1) % H.length],
        x = b[1] - a[1],
        z = a[0] - b[0],
        l = Math.hypot(x, z) || 1;
      return [x / l, z / l, (x * a[0] + z * a[1]) / l];
    });
  }
  ask(x, y, z, far, out, i) {
    this.under.ask(x, y, z, far, out, i);
    if (y > this.low + 0.01) return out;
    const give = Math.min(0.03, Math.max(0, (y - this.low + 0.07) * 0.4)) - this.more;
    let d = -9,
      s;
    for (const q of this.sides) {
      const e = q[0] * x + q[1] * z - q[2] + give;
      if (e > d) {
        d = e;
        s = q;
      }
    }
    if (d < out[4]) {
      out[0] = s[0];
      out[1] = 0;
      out[2] = s[1];
      out[3] = s[2] - give;
      out[4] = d;
      out[5] = -1;
    }
    return out;
  }
}
/** Several things below at once, and each point of a cloth asks only its own: a sleeve the arm in it, not the flank that the arm is pressed to. Between two that are pressed together cloth would never come to rest. */
export class Apart {
  constructor(trees, of) {
    Object.assign(this, { trees, of });
  }
  move(list) {
    for (const t of this.trees) t.move(list);
  }
  ask(x, y, z, far, out, i) {
    return this.trees[this.of[i]].ask(x, y, z, far, out);
  }
}
const K = [0, 0, 0];
export function bary(X, a, b, c, p) {
  const ux = X[b] - X[a],
    uy = X[b + 1] - X[a + 1],
    uz = X[b + 2] - X[a + 2],
    vx = X[c] - X[a],
    vy = X[c + 1] - X[a + 1],
    vz = X[c + 2] - X[a + 2],
    wx = p.x - X[a],
    wy = p.y - X[a + 1],
    wz = p.z - X[a + 2],
    uu = ux * ux + uy * uy + uz * uz,
    uv = ux * vx + uy * vy + uz * vz,
    vv = vx * vx + vy * vy + vz * vz,
    wu = wx * ux + wy * uy + wz * uz,
    wv = wx * vx + wy * vy + wz * vz,
    d = uu * vv - uv * uv || 1e-20,
    s = (vv * wu - uv * wv) / d,
    t = (uu * wv - uv * wu) / d;
  K[0] = 1 - s - t;
  K[1] = s;
  K[2] = t;
  return K;
}

/** The sides of the triangles with the length they want, and the bends across them. `scale(i, j)` makes a side longer than it is on the pattern. */
export function weave(X0, I, { stiff = 0, bend = 1e-5, scale, strut = 0 } = {}) {
  const n = X0.length / 3,
    E = new Map(),
    A = [],
    B = [],
    L = [],
    S = [],
    dist = (a, b) =>
      Math.hypot(X0[a * 3] - X0[b * 3], X0[a * 3 + 1] - X0[b * 3 + 1], X0[a * 3 + 2] - X0[b * 3 + 2]),
    put = (a, b, s) => {
      A.push(a * 3);
      B.push(b * 3);
      L.push(dist(a, b) * (scale ? scale(a, b) : 1));
      S.push(s);
    };
  for (let t = 0; t < I.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = I[t + k],
        b = I[t + ((k + 1) % 3)],
        c = I[t + ((k + 2) % 3)],
        key = a < b ? a * n + b : b * n + a;
      if (!E.has(key)) {
        E.set(key, c);
        put(a, b, stiff);
      } else put(E.get(key), c, typeof bend === 'function' ? bend((a + b) >> 1) : bend);
    }
  // a thick cloth has a least width of fold: points some triangles apart never come much closer than they lie on the flat cloth
  const SA = [],
    SB = [],
    SL = [];
  if (strut) {
    const near = Array.from({ length: n }, () => []);
    for (let t = 0; t < I.length; t += 3)
      for (let k = 0; k < 3; k++) {
        near[I[t + k]].push(I[t + ((k + 1) % 3)], I[t + ((k + 2) % 3)]);
      }
    const mark = new Int32Array(n).fill(-1);
    for (let i = 0; i < n; i++) {
      let ring = [i];
      mark[i] = i;
      for (let r = 0; r < strut; r++) {
        const next = [];
        for (const q of ring)
          for (const o of near[q])
            if (mark[o] !== i) {
              mark[o] = i;
              next.push(o);
            }
        ring = next;
      }
      for (let q = 0; q < ring.length; q += 3)
        if (ring[q] > i) {
          SA.push(i * 3);
          SB.push(ring[q] * 3);
          SL.push(dist(i, ring[q]) * (scale ? scale(i, ring[q]) : 1));
        }
    }
  }
  return {
    n,
    a: Int32Array.from(A),
    b: Int32Array.from(B),
    l: Float64Array.from(L),
    s: Float64Array.from(S),
    sa: Int32Array.from(SA),
    sb: Int32Array.from(SB),
    sl: Float64Array.from(SL),
  };
}
/**
 * X: where the points are now, changed in place. W: the weave. under: what is below. gap(i): metres from it.
 * hold: how hard a point is kept at its target, 0 to 1. walk: [[(k) => moves the targets and what is under, and carries the points]] before it rests.
 */
// two layers of cloth meet only if both are found before they pass: how far apart points are looked at, in `apart`, must be more than they can move between two looks
const REACH = 2.2,
  LATE = 40;
export function settle(
  X,
  W,
  {
    under,
    gap,
    hold,
    target,
    apart = 0.01,
    rest = X,
    seconds = 0.8,
    slow = 4,
    slip = 0.35,
    fall = 9.81,
    walk = 0,
    step: onward,
    floor = -1,
    every = 5,
    far = 0.03,
    pairs = true,
    least = 0.97,
    shove = 0.003,
    fastest = 2,
  },
) {
  const { n, a, b, l, s, sa, sb, sl } = W,
    m = a.length,
    h = 1 / 360,
    soft = Float64Array.from(s, (v) => v / (h * h)),
    V = new Float64Array(n * 3),
    was = X.slice(),
    plane = new Float64Array(n * 4),
    out = new Float64Array(6),
    room = new Float64Array(n),
    near = [],
    time = { ask: 0, pair: 0, solve: 0 };
  const ring = new Map();
  for (let q = 0; q < m; q++) {
    const i = a[q] / 3,
      j = b[q] / 3;
    ring.set(i < j ? i * n + j : j * n + i, 1);
  }
  const R2 = (2.1 * apart) ** 2,
    stepsWalk = walk ? Math.round(walk / h) : 0,
    steps = stepsWalk + Math.round(seconds / h);
  let moved = 0;
  for (let t = 0; t < steps; t++) {
    if (t < stepsWalk && t % every === 0) {
      const k = Math.min(1, (t + every) / stepsWalk);
      const f = onward(k, X, was);
      if (f !== undefined) floor = f;
      room.fill(0);
    }
    if (t % every === 0) {
      let c = performance.now();
      for (let i = 0; i < n; i++) {
        const g = gap(i);
        if (room[i] > 0) {
          room[i] -= 2 * h * every;
          if (room[i] > 0) continue;
        }
        under.ask(X[i * 3], X[i * 3 + 1], X[i * 3 + 2], g + far, out, i);
        if (out[4] >= g + far * 0.99) {
          plane[i * 4 + 3] = -1e9;
          room[i] = out[4] - g - 0.002;
          continue;
        }
        plane[i * 4] = out[0];
        plane[i * 4 + 1] = out[1];
        plane[i * 4 + 2] = out[2];
        plane[i * 4 + 3] = out[3] + g;
      }
      time.ask += performance.now() - c;
      c = performance.now();
      near.length = 0;
      if (pairs) {
        const H = new Map(),
          key = (p, q, r) => (p + 512) * 1048576 + (q + 512) * 1024 + r + 512,
          C = new Int32Array(n * 3);
        for (let i = 0; i < n * 3; i++) C[i] = Math.floor(X[i] / (apart * REACH));
        for (let i = 0; i < n; i++) {
          const k = key(C[i * 3], C[i * 3 + 1], C[i * 3 + 2]),
            v = H.get(k);
          v ? v.push(i) : H.set(k, [i]);
        }
        const lim = (REACH * apart) ** 2;
        for (let i = 0; i < n; i++)
          for (let p = -1; p < 2; p++)
            for (let q = -1; q < 2; q++)
              for (let r = -1; r < 2; r++) {
                const v = H.get(key(C[i * 3] + p, C[i * 3 + 1] + q, C[i * 3 + 2] + r));
                if (v)
                  for (const j of v) {
                    if (j <= i) continue;
                    const dx = X[j * 3] - X[i * 3],
                      dy = X[j * 3 + 1] - X[i * 3 + 1],
                      dz = X[j * 3 + 2] - X[i * 3 + 2];
                    if (dx * dx + dy * dy + dz * dz > lim || ring.has(i * n + j)) continue;
                    const ex = rest[j * 3] - rest[i * 3],
                      ey = rest[j * 3 + 1] - rest[i * 3 + 1],
                      ez = rest[j * 3 + 2] - rest[i * 3 + 2];
                    if (ex * ex + ey * ey + ez * ez > R2) near.push(i * 3, j * 3);
                  }
              }
      }
      time.pair += performance.now() - c;
    }
    const c = performance.now(),
      done = Math.max(0, (t - stepsWalk) / (steps - stepsWalk)),
      fast = h * (done > 0.5 ? fastest * (1 - 1.5 * (done - 0.5)) : fastest),
      late = t > stepsWalk + (steps - stepsWalk) * 0.55,
      damp = Math.exp(-(late ? slow * LATE : slow) * h);
    for (let i = 0; i < n * 3; i += 3) {
      V[i + 1] -= fall * h;
      for (let q = i; q < i + 3; q++) {
        was[q] = X[q];
        let d = V[q] * h;
        if (d > fast) d = fast;
        else if (d < -fast) d = -fast;
        X[q] += d;
      }
    }
    for (let z = 0; z < m; z++) {
      const q = t & 1 ? m - 1 - z : z,
        i = a[q],
        j = b[q],
        dx = X[j] - X[i],
        dy = X[j + 1] - X[i + 1],
        dz = X[j + 2] - X[i + 2],
        d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9,
        f = (d - l[q]) / d / (2 + soft[q]);
      X[i] += dx * f;
      X[i + 1] += dy * f;
      X[i + 2] += dz * f;
      X[j] -= dx * f;
      X[j + 1] -= dy * f;
      X[j + 2] -= dz * f;
    }
    for (let q = 0; q < sa.length; q++) {
      const i = sa[q],
        j = sb[q],
        dx = X[j] - X[i],
        dy = X[j + 1] - X[i + 1],
        dz = X[j + 2] - X[i + 2],
        d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9,
        e = d - sl[q] * least;
      if (e >= 0) continue;
      const f = (e / d) * 0.12;
      for (let c = 0; c < 3; c++) {
        const m = (c === 0 ? dx : c === 1 ? dy : dz) * f;
        X[i + c] += m;
        X[j + c] -= m;
      }
    }
    for (let q = 0; q < near.length; q += 2) {
      const i = near[q],
        j = near[q + 1],
        dx = X[j] - X[i],
        dy = X[j + 1] - X[i + 1],
        dz = X[j + 2] - X[i + 2],
        d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d >= apart || d < 1e-9) continue;
      const f = ((d - apart) / d) * 0.4;
      for (let c = 0; c < 3; c++) {
        const e = (c === 0 ? dx : c === 1 ? dy : dz) * f;
        X[i + c] += e;
        was[i + c] += e;
        X[j + c] -= e;
        was[j + c] -= e;
      }
    } // what only keeps things apart must not set them moving
    for (let i = 0; i < n; i++) {
      const o = i * 3,
        p = i * 4,
        k = hold ? hold[i] : 0;
      if (k) {
        X[o] += (target[o] - X[o]) * k;
        X[o + 1] += (target[o + 1] - X[o + 1]) * k;
        X[o + 2] += (target[o + 2] - X[o + 2]) * k;
        if (k === 1) continue;
      }
      const down = plane[p + 3] - (X[o] * plane[p] + X[o + 1] * plane[p + 1] + X[o + 2] * plane[p + 2]);
      if (down > -0.0012) {
        const push = Math.max(0, Math.min(down, shove));
        let ax = X[o] - was[o],
          ay = X[o + 1] - was[o + 1],
          az = X[o + 2] - was[o + 2];
        const up = ax * plane[p] + ay * plane[p + 1] + az * plane[p + 2];
        ax -= up * plane[p];
        ay -= up * plane[p + 1];
        az -= up * plane[p + 2]; // along the skin it is slowed, and off it, it is moved but not set moving
        X[o] += plane[p] * push - ax * slip;
        X[o + 1] += plane[p + 1] * push - ay * slip;
        X[o + 2] += plane[p + 2] * push - az * slip;
        const away = up + push;
        if (away > 0) {
          was[o] += plane[p] * away;
          was[o + 1] += plane[p + 1] * away;
          was[o + 2] += plane[p + 2] * away;
        }
      }
      if (X[o + 1] < floor) X[o + 1] = floor;
    }
    moved = 0;
    for (let q = 0; q < n * 3; q++) {
      const d = X[q] - was[q];
      V[q] = (d / h) * damp;
      if (d > moved) moved = d;
      else if (-d > moved) moved = -d;
    }
    time.solve += performance.now() - c;
  }
  const pull = [];
  for (let q = 0; q < m; q++)
    if (!s[q])
      pull.push(
        Math.hypot(X[b[q]] - X[a[q]], X[b[q] + 1] - X[a[q] + 1], X[b[q] + 2] - X[a[q] + 2]) / l[q] - 1,
      );
  pull.sort((p, q) => p - q);
  return {
    'fastest m/s': +(moved / h).toFixed(2),
    'pulled %': +(100 * (pull[Math.floor(pull.length * 0.99)] ?? 0)).toFixed(1),
    'pressed %': +(100 * (pull[Math.floor(pull.length * 0.01)] ?? 0)).toFixed(1),
    ms: Object.fromEntries(Object.entries(time).map(([k, v]) => [k, Math.round(v)])),
  };
}

/** Takes small crumples out of a cloth and leaves its broad folds: every point goes a little to the middle of its neighbours, and then back a little more. Then it is put outside of what it lies on again. */
export function calm(X, near, { under, gap, rounds = 3, by = 0.5, edge, keep } = {}) {
  const n = near.length,
    out = new Float64Array(6),
    go = (k) => {
      const Y = X.slice();
      for (let i = 0; i < n; i++) {
        const R = edge?.get(i) ?? near[i],
          w = k * (keep ? 1 - keep[i] : 1);
        if (!w) continue;
        for (let c = 0; c < 3; c++) {
          let s = 0;
          for (const j of R) s += Y[j * 3 + c];
          X[i * 3 + c] += w * (s / R.length - Y[i * 3 + c]);
        }
      }
    };
  for (let r = 0; r < rounds; r++) {
    go(by);
    go(-by * 1.04);
  }
  if (under)
    for (let r = 0; r < 3; r++)
      for (let i = 0; i < n; i++) {
        const g = gap(i);
        under.ask(X[i * 3], X[i * 3 + 1], X[i * 3 + 2], g + 0.01, out, i);
        const d = g - out[4];
        if (out[4] < g) for (let c = 0; c < 3; c++) X[i * 3 + c] += out[c] * Math.min(d, 0.01);
      }
}

/** How many sides of its triangles go through the cloth itself: a tangle that no contact can undo afterwards. */
export function tangles(X, I) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(X), 3));
  g.setIndex(Array.from(I));
  const tree = new MeshBVH(g),
    f = g.index.array,
    n = X.length / 3,
    seen = new Set(),
    o = new THREE.Vector3(),
    d = new THREE.Vector3(),
    ray = new THREE.Ray(o, d);
  let many = 0;
  const at = [];
  for (let t = 0; t < I.length; t++) {
    const i = I[t],
      j = I[t - (t % 3) + ((t + 1) % 3)],
      key = i < j ? i * n + j : j * n + i;
    if (seen.has(key)) continue;
    seen.add(key);
    o.set(X[i * 3], X[i * 3 + 1], X[i * 3 + 2]);
    d.set(X[j * 3] - o.x, X[j * 3 + 1] - o.y, X[j * 3 + 2] - o.z);
    const l = d.length();
    if (l < 1e-6) continue;
    d.divideScalar(l);
    const hits = tree.raycast(ray, THREE.DoubleSide, 1e-6, l - 1e-6);
    if (
      hits.some((h) => {
        const q = h.faceIndex * 3;
        const intersects =
          f[q] !== i &&
          f[q] !== j &&
          f[q + 1] !== i &&
          f[q + 1] !== j &&
          f[q + 2] !== i &&
          f[q + 2] !== j;
        if (intersects) at.push(i, j, f[q], f[q + 1], f[q + 2]);
        return intersects;
      })
    )
      many++;
  }
  return Object.assign([many], { at });
}
/** Irons out what is still tangled: only there and a little round it the cloth is drawn even, until no side goes through it. It costs cloth, which nobody sees in a crush under an arm. */
export function iron(X, I, near, { under, gap, keep, tries = 12, rings = 2 } = {}) {
  const n = near.length,
    out = new Float64Array(6),
    first = tangles(X, I);
  let q = first,
    best = X.slice(),
    least = q[0],
    t = 0;
  for (; t < tries && q[0]; t++) {
    let on = new Uint8Array(n);
    for (const i of q.at) on[i] = 1;
    for (let r = 0; r < rings; r++) {
      const e = on.slice();
      for (let i = 0; i < n; i++) if (on[i]) for (const j of near[i]) e[j] = 1;
      on = e;
    }
    for (let r = 0; r < 14; r++) {
      const Y = X.slice();
      for (let i = 0; i < n; i++) {
        const w = on[i] ? 0.6 * (keep ? 1 - keep[i] : 1) : 0;
        if (!w) continue;
        for (let c = 0; c < 3; c++) {
          let s = 0;
          for (const j of near[i]) s += Y[j * 3 + c];
          X[i * 3 + c] += w * (s / near[i].length - Y[i * 3 + c]);
        }
      }
    }
    for (let i = 0; i < n; i++) {
      if (!on[i] || (keep && keep[i] === 1)) continue;
      const g = gap(i);
      under.ask(X[i * 3], X[i * 3 + 1], X[i * 3 + 2], g + 0.02, out, i);
      if (out[4] < g) for (let c = 0; c < 3; c++) X[i * 3 + c] += out[c] * Math.min(g - out[4], 0.02);
    }
    q = tangles(X, I);
    if (q[0] < least) {
      least = q[0];
      best = X.slice();
    }
  }
  X.set(best);
  return { before: first[0], after: least, tries: t };
}
