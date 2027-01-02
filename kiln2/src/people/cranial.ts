// Forms as plain numbers: each is a function of a place that is below 0 inside. Millimetres in here, because a face is written in millimetres.
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const step = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const bell = (d: number, w: number) => Math.exp(-((d / w) ** 2));
/** Two forms that flow into each other over `k`; the cubic one, so that a highlight does not show where the blend starts. */
export const smin = (a: number, b: number, k: number) => {
  const h = k - Math.abs(a - b),
    m = a < b ? a : b;
  if (h <= 0) return m;
  const t = h / k;
  return m - (t * t * t * k) / 6;
};
export const smax = (a: number, b: number, k: number) => -smin(-a, -b, k);
/** An egg, turned by degrees about x, y and z in that order. */
export function egg([cx, cy, cz]: number[], [rx, ry, rz]: number[], [ax, ay, az] = [0, 0, 0]) {
  const m = turn(ax, ay, az),
    turned = ax || ay || az;
  const f = (x: number, y: number, z: number) => {
    let px = x - cx,
      py = y - cy,
      pz = z - cz;
    if (turned)
      [px, py, pz] = [
        m[0] * px + m[3] * py + m[6] * pz,
        m[1] * px + m[4] * py + m[7] * pz,
        m[2] * px + m[5] * py + m[8] * pz,
      ];
    const a = px / rx,
      b = py / ry,
      c = pz / rz,
      k0 = Math.sqrt(a * a + b * b + c * c),
      k1 = Math.sqrt((a / rx) ** 2 + (b / ry) ** 2 + (c / rz) ** 2);
    return k1 < 1e-9 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
  };
  return Object.assign(f, { at: [cx, cy, cz], far: Math.max(rx, ry, rz) });
}
/** Rows of a turn: first about x, then y, then z. Column-major, so a place is turned back with its rows. */
export function turn(ax: number, ay: number, az: number) {
  const [a, b, c] = [ax, ay, az].map((d: number) => (d * Math.PI) / 180),
    [ca, sa, cb, sb, cc, sc] = [
      Math.cos(a),
      Math.sin(a),
      Math.cos(b),
      Math.sin(b),
      Math.cos(c),
      Math.sin(c),
    ];
  return [
    cc * cb,
    sc * cb,
    -sb,
    cc * sb * sa - sc * ca,
    sc * sb * sa + cc * ca,
    cb * sa,
    cc * sb * ca + sc * sa,
    sc * sb * ca - cc * sa,
    cb * ca,
  ];
}
/** A smooth line through points of any number of values, `n` pieces between two points. */
export function through(points: number[][], n = 6) {
  if (points.length < 3) {
    const [a, b] = points;
    return Array.from({ length: n + 1 }, (_: number, i: number) =>
      a.map((v: number, k: number) => v + ((b[k] - v) * i) / n),
    );
  }
  const out = [],
    P = (i: number) => points[clamp(i, 0, points.length - 1)],
    d = (a: number[], b: number[]) =>
      Math.max(
        1e-6,
        Math.sqrt(a.reduce((s: number, v: number, k: number) => s + (k < 3 ? (v - b[k]) ** 2 : 0), 0)) **
          0.5,
      );
  for (let i = 0; i < points.length - 1; i++) {
    const [p0, p1, p2, p3] = [P(i - 1), P(i), P(i + 1), P(i + 2)],
      t01 = i ? d(p0, p1) : d(p1, p2),
      t12 = d(p1, p2),
      t23 = i < points.length - 2 ? d(p2, p3) : t12;
    for (let j = 0; j < n; j++) {
      const t = j / n;
      out.push(
        p1.map((v: number, k: number) => {
          const a = i ? p0[k] : 2 * v - p2[k],
            b = p2[k],
            c = i < points.length - 2 ? p3[k] : 2 * b - v,
            m1 = b - v + t12 * ((v - a) / t01 - (b - a) / (t01 + t12)),
            m2 = b - v + t12 * ((c - b) / t23 - (c - v) / (t12 + t23)),
            A = 2 * (v - b) + m1 + m2,
            B = -3 * (v - b) - 2 * m1 - m2;
          return ((A * t + B) * t + m1) * t + v;
        }),
      );
    }
  }
  out.push([...points[points.length - 1]]);
  return out;
}
/** A round body along a line of places with a thickness each: [x, y, z, r]. `flat` squeezes it along one direction. */
export function tube(points: number[][], { n = 5, bent = false } = {}) {
  const P = through(points, n),
    N = P.length - 1,
    A = new Float64Array(N * 9);
  for (let i = 0; i < N; i++) {
    const [a, b] = [P[i], P[i + 1]],
      dx = b[0] - a[0],
      dy = b[1] - a[1],
      dz = b[2] - a[2];
    A.set(
      [
        a[0],
        a[1],
        a[2],
        a[3] ?? 0,
        dx,
        dy,
        dz,
        (b[3] ?? 0) - (a[3] ?? 0),
        1 / (dx * dx + dy * dy + dz * dz || 1),
      ],
      i * 9,
    );
  }
  const mid = [0, 1, 2].map(
      (k: number) =>
        (Math.min(...P.map((p: number[]) => p[k])) + Math.max(...P.map((p: number[]) => p[k]))) / 2,
    ),
    far = Math.max(
      ...P.map((p: number[]) => Math.hypot(p[0] - mid[0], p[1] - mid[1], p[2] - mid[2]) + (p[3] ?? 0)),
    );
  const f = (x: number, y: number, z: number) => {
    let best = Infinity;
    for (let o = 0; o < N * 9; o += 9) {
      const qx = x - A[o],
        qy = y - A[o + 1],
        qz = z - A[o + 2],
        dx = A[o + 4],
        dy = A[o + 5],
        dz = A[o + 6];
      let t = (qx * dx + qy * dy + qz * dz) * A[o + 8];
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = qx - dx * t,
        ey = qy - dy * t,
        ez = qz - dz * t,
        v = Math.sqrt(ex * ex + ey * ey + ez * ez) - A[o + 3] - A[o + 7] * t;
      if (v < best) best = v;
    }
    return best;
  };
  if (!bent) return Object.assign(f, { at: mid, far, line: P });
  // straight pieces show as stripes where light grazes a calm skin: start from the nearest piece, then take three steps along the curve itself (its slope is the mean of the two pieces that meet at a point)
  const Q = (i: number, k: number) => P[clamp(i, 0, N)][k] ?? 0,
    curve = (x: number, y: number, z: number) => {
      let best = Infinity,
        u = 0;
      for (let o = 0, i = 0; i < N; i++, o += 9) {
        const qx = x - A[o],
          qy = y - A[o + 1],
          qz = z - A[o + 2],
          dx = A[o + 4],
          dy = A[o + 5],
          dz = A[o + 6],
          t = clamp((qx * dx + qy * dy + qz * dz) * A[o + 8], 0, 1),
          v =
            Math.sqrt((qx - dx * t) ** 2 + (qy - dy * t) ** 2 + (qz - dz * t) ** 2) -
            A[o + 3] -
            A[o + 7] * t;
        if (v < best) {
          best = v;
          u = i + t;
        }
      }
      const p = [x, y, z],
        c = [0, 0, 0, 0],
        d = [0, 0, 0, 0],
        e = [0, 0, 0, 0],
        at = () => {
          const i = Math.min(N - 1, Math.floor(u)),
            t = u - i;
          for (let k = 0; k < 4; k++) {
            const a = Q(i, k),
              b = Q(i + 1, k),
              m0 = i ? (b - Q(i - 1, k)) / 2 : b - a,
              m1 = i < N - 1 ? (Q(i + 2, k) - a) / 2 : b - a,
              B = 3 * (b - a) - 2 * m0 - m1,
              C = 2 * (a - b) + m0 + m1;
            c[k] = ((C * t + B) * t + m0) * t + a;
            d[k] = (3 * C * t + 2 * B) * t + m0;
            e[k] = 6 * C * t + 2 * B;
          }
        };
      let sure = 1;
      for (let pass = 0; pass < 3; pass++) {
        at();
        let g = 0,
          l = 0,
          h = 0,
          m = 0;
        for (let k = 0; k < 3; k++) {
          const q = p[k] - c[k];
          m += q * q;
          g += q * d[k];
          l += d[k] * d[k];
          h += d[k] * d[k] - q * e[k];
        }
        g += Math.sqrt(m) * d[3];
        sure = step(0.25, 0.7, h / l);
        u = clamp(u + clamp(g / Math.max(h, 0.3 * l), -1, 1), 0, N);
      }
      if (sure <= 0) return best; // deep in the hollow side of a bend two places are equally near: there the straight pieces are the safe answer
      at();
      return mix(best, Math.sqrt((x - c[0]) ** 2 + (y - c[1]) ** 2 + (z - c[2]) ** 2) - c[3], sure);
    };
  return Object.assign(curve, { at: mid, far, line: P });
}
/** A roof: a round ridge in the middle plane and two sides that lean out from it, as nasal bones and side cartilages do. rows, from top to bottom: [y, z of the ridge, how round the ridge is (radius in a level cut), how far a side runs out for each mm it runs back]. */
export function roof(rows: number[][]) {
  const Z = graph([...rows].reverse().map((r: number[]) => [r[0], r[1]])),
    R = graph([...rows].reverse().map((r: number[]) => [r[0], r[2]])),
    M = graph([...rows].reverse().map((r: number[]) => [r[0], r[3]])),
    e = 0.5;
  return (x: number, y: number, z: number) => {
    const top = Z(y),
      r = R(y),
      m = M(y),
      l = Math.sqrt(1 + m * m),
      c = 1 / l,
      s = m / l,
      q = z - top + r,
      a = x * c + q * s,
      t = x * s - q * c,
      t0 = (t - Math.sqrt(t * t + 4)) / 2; // a: out from the side, t: down along it; above the side only the ridge counts
    const far = Math.sqrt(a * a + t0 * t0),
      d = a > 0 ? far - r : a - r,
      lean = (Z(y + e) - Z(y - e)) / (2 * e),
      nz = t < 0 ? clamp(q / (far || 1), 0, 1) : s;
    return d / Math.sqrt(1 + (nz * lean) ** 2);
  };
}
/** A drawn line on the front of the face, in x and y: how far away it is, how far along (0 to 1), and on which side. */
export function line(points: number[][], { n = 6 } = {}) {
  const P = through(points, n),
    N = P.length - 1,
    lo = [0, 1].map((k: number) => Math.min(...P.map((p: number[]) => p[k]))),
    hi = [0, 1].map((k: number) => Math.max(...P.map((p: number[]) => p[k]))),
    run = [0];
  for (let i = 0; i < N; i++)
    run.push(run[i] + Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]));
  const res = { d: 0, t: 0, side: 1, off: 0 },
    D = new Float64Array(N),
    W = new Float64Array(N),
    C = new Float64Array(N);
  // `t` is the mean over all pieces that are nearly as near as the nearest: taken from one piece alone it would jump on the hollow side of a bend, and the jump shows as a dot in the skin
  const f = (x: number, y: number) => {
    let best = Infinity,
      bs = 1;
    for (let i = 0; i < N; i++) {
      const a = P[i],
        b = P[i + 1],
        dx = b[0] - a[0],
        dy = b[1] - a[1],
        qx = x - a[0],
        qy = y - a[1],
        t = clamp((qx * dx + qy * dy) / (dx * dx + dy * dy || 1), 0, 1),
        ex = qx - dx * t,
        ey = qy - dy * t,
        v = Math.sqrt(ex * ex + ey * ey);
      D[i] = v;
      W[i] = t;
      C[i] = (dx * qy - dy * qx) / (Math.hypot(dx, dy) || 1);
      if (v < best) {
        best = v;
        bs = dx * qy - dy * qx >= 0 ? 1 : -1;
      }
    }
    const soft = 0.12 + 0.12 * best;
    let sw = 0,
      st = 0,
      so = 0;
    for (let i = 0; i < N; i++) {
      const o = (D[i] - best) / soft;
      if (o > 12) continue;
      const l = run[i + 1] - run[i],
        w = Math.exp(-o) * l;
      sw += w;
      st += w * (run[i] + l * W[i]);
      so += w * C[i];
    }
    res.off = so / sw;
    res.d = best;
    res.t = st / sw / run[N];
    res.side = bs;
    return res;
  };
  return Object.assign(f, {
    lo,
    hi,
    points: P,
    long: run[N],
    near: (x: number, y: number, m: number) =>
      x > lo[0] - m && x < hi[0] + m && y > lo[1] - m && y < hi[1] + m,
  });
}
/** y as a smooth function of x through points that go up in x. */
export function graph(points: number[][]) {
  const X = points.map((p: number[]) => p[0]),
    Y = points.map((p: number[]) => p[1]),
    n = X.length,
    h: number[] = [],
    s = [],
    m: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    h.push(X[i + 1] - X[i]);
    s.push((Y[i + 1] - Y[i]) / h[i]);
  }
  m[0] = s[0];
  m[n - 1] = s[n - 2];
  for (let i = 1; i < n - 1; i++)
    m[i] =
      s[i - 1] * s[i] <= 0
        ? 0
        : (3 * (h[i - 1] + h[i])) / ((2 * h[i] + h[i - 1]) / s[i - 1] + (h[i] + 2 * h[i - 1]) / s[i]);
  return (x: number) => {
    if (x <= X[0]) return Y[0];
    if (x >= X[n - 1]) return Y[n - 1];
    let i = 0;
    while (x > X[i + 1]) i++;
    const t = (x - X[i]) / h[i],
      t2 = t * t,
      t3 = t2 * t;
    return (
      (2 * t3 - 3 * t2 + 1) * Y[i] +
      (t3 - 2 * t2 + t) * h[i] * m[i] +
      (-2 * t3 + 3 * t2) * Y[i + 1] +
      (t3 - t2) * h[i] * m[i + 1]
    );
  };
}
/**
 * Moves the surface of a rough form so that it goes through given places, as a stiff sheet would (radial functions r^3).
 * `ease` lets it miss them a little where they do not agree with each other. Places are given for one half; the other half mirrors it.
 */
export function pinned(
  base: (...p: number[]) => number,
  asked: number[][],
  {
    ease = 3000,
    loose = 30000,
    cell = 6,
    off = 16,
    box,
  }: { ease?: number; loose?: number; cell?: number; off?: number; box: number[][] },
) {
  // every place also holds the surface's surroundings: a little way in and out the same correction counts, or the sheet would run away where nobody pins it
  const e = 0.5,
    out = (p: number[]) => {
      const g = [0, 1, 2].map(
          (k: number) =>
            base(...p.map((v: number, i: number) => (i === k ? v + e : v))) -
            base(...p.map((v: number, i: number) => (i === k ? v - e : v))),
        ),
        l = Math.hypot(...g) || 1;
      return g.map((v: number) => v / l);
    };
  const places: number[][] = [],
    want: number[] = [],
    give: number[] = [];
  for (const p of asked) {
    const g = out(p),
      d = base(...p);
    if (Math.abs(p[0]) < 0.5) g[0] = 0;
    for (const [s, l] of [
      [0, ease],
      [off, loose],
      [-off, loose],
    ]) {
      places.push(p.map((v: number, k: number) => v + g[k] * s));
      want.push(d);
      give.push(l);
    }
  }
  const n = places.length,
    K = n + 3,
    A = Array.from({ length: K }, () => new Float64Array(K + 1)),
    phi = (a: number[], b: number[], s: number) => {
      const r = Math.hypot(a[0] - s * b[0], a[1] - b[1], a[2] - b[2]);
      return r * r * r;
    },
    two = places.map((p: number[]) => (Math.abs(p[0]) > 0.5 ? 1 : 0));
  places.forEach((p: number[], i: number) => {
    places.forEach((q: number[], j: number) => {
      A[i][j] = phi(p, q, 1) + (two[j] ? phi(p, q, -1) : 0);
    });
    A[i][i] += give[i];
    A[i][n] = 1;
    A[i][n + 1] = p[1];
    A[i][n + 2] = p[2];
    A[n][i] = 1 + two[i];
    A[n + 1][i] = p[1] * (1 + two[i]);
    A[n + 2][i] = p[2] * (1 + two[i]);
    A[i][K] = want[i];
  });
  for (let c = 0; c < K; c++) {
    let b = c;
    for (let r = c + 1; r < K; r++) if (Math.abs(A[r][c]) > Math.abs(A[b][c])) b = r;
    [A[c], A[b]] = [A[b], A[c]];
    const C = A[c];
    for (let r = c + 1; r < K; r++) {
      const R = A[r],
        m = R[c] / C[c];
      if (m) for (let k = c; k <= K; k++) R[k] -= m * C[k];
    }
  }
  const w = new Float64Array(K);
  for (let r = K - 1; r >= 0; r--) {
    let s = A[r][K];
    for (let k = r + 1; k < K; k++) s -= A[r][k] * w[k];
    w[r] = s / A[r][r];
  }
  const exact = (x: number, y: number, z: number) => {
    let s = w[n] + w[n + 1] * y + w[n + 2] * z;
    for (let j = 0; j < n; j++) {
      const q = places[j],
        dy = y - q[1],
        dz = z - q[2],
        yz = dy * dy + dz * dz;
      let r = Math.sqrt((x - q[0]) ** 2 + yz);
      s += w[j] * r * r * r;
      if (two[j]) {
        r = Math.sqrt((x + q[0]) ** 2 + yz);
        s += w[j] * r * r * r;
      }
    }
    return s;
  };
  // asked millions of times, so it is worked out once on a grid and read smoothly from there
  const [lo, hi] = box,
    N = [0, 1, 2].map((k: number) => Math.ceil((hi[k] - lo[k]) / cell) + 4),
    o = lo.map((v: number) => v - cell),
    G = new Float64Array(N[0] * N[1] * N[2]);
  for (let k = 0; k < N[2]; k++)
    for (let j = 0; j < N[1]; j++)
      for (let i = 0; i < N[0]; i++)
        G[i + N[0] * (j + N[1] * k)] = clamp(
          exact(Math.abs(o[0] + i * cell), o[1] + j * cell, o[2] + k * cell),
          -25,
          25,
        );
  // cubic B-splines: the curve of the surface stays smooth across the cells, so no ripples show in the light
  const P = Math.sqrt(3) - 2,
    sift = (at: number, step: number, n: number) => {
      for (let i = 0; i < n; i++) G[at + i * step] *= 6;
      let s = 0,
        z = 1;
      for (let i = 0; i < Math.min(n, 24); i++) {
        s += G[at + i * step] * z;
        z *= P;
      }
      G[at] = s;
      for (let i = 1; i < n; i++) G[at + i * step] += P * G[at + (i - 1) * step];
      G[at + (n - 1) * step] *= P / (P - 1);
      for (let i = n - 2; i >= 0; i--)
        G[at + i * step] = P * (G[at + (i + 1) * step] - G[at + i * step]);
    };
  for (let k = 0; k < N[2]; k++) for (let j = 0; j < N[1]; j++) sift(N[0] * (j + N[1] * k), 1, N[0]);
  for (let k = 0; k < N[2]; k++) for (let i = 0; i < N[0]; i++) sift(i + N[0] * N[1] * k, N[0], N[1]);
  for (let j = 0; j < N[1]; j++) for (let i = 0; i < N[0]; i++) sift(i + N[0] * j, N[0] * N[1], N[2]);
  const W = new Float64Array(12),
    weigh = (t: number, a: number) => {
      const u = 1 - t,
        t2 = t * t,
        t3 = t2 * t;
      W[a] = (u * u * u) / 6;
      W[a + 1] = (3 * t3 - 6 * t2 + 4) / 6;
      W[a + 2] = (-3 * t3 + 3 * t2 + 3 * t + 1) / 6;
      W[a + 3] = t3 / 6;
    };
  const read = (x: number, y: number, z: number) => {
    const fx = clamp((x - o[0]) / cell, 1, N[0] - 2.001),
      fy = clamp((y - o[1]) / cell, 1, N[1] - 2.001),
      fz = clamp((z - o[2]) / cell, 1, N[2] - 2.001),
      i = Math.floor(fx),
      j = Math.floor(fy),
      k = Math.floor(fz);
    weigh(fx - i, 0);
    weigh(fy - j, 4);
    weigh(fz - k, 8);
    let s = 0;
    for (let c = 0; c < 4; c++) {
      let sy = 0;
      for (let b = 0; b < 4; b++) {
        const at = i - 1 + N[0] * (j - 1 + b + N[1] * (k - 1 + c));
        sy += W[4 + b] * (W[0] * G[at] + W[1] * G[at + 1] + W[2] * G[at + 2] + W[3] * G[at + 3]);
      }
      s += W[8 + c] * sy;
    }
    return s;
  };
  const miss = asked.map((p: number[]) => exact(p[0], p[1], p[2]) - base(...p));
  return Object.assign((x: number, y: number, z: number) => base(x, y, z) - read(x, y, z), { miss });
}
