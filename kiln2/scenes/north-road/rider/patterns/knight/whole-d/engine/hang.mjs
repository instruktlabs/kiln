// A cloth that is gathered on a line and hangs: cape, skirt of a surcoat, curtain. Own solver, no package.
// body(x, y, z): metres to the surface, below 0 inside. top(u): [x, y, z] for u from 0 to 1. wide, long, cell in metres; closed: the two side edges are one.
export function hang({
  body,
  start = body,
  top,
  out,
  wide,
  long,
  cell = 0.02,
  closed = false,
  gap = 0.008,
  seconds = 1.6,
  pleats,
  flare = 0.25,
  apart = 0.011,
  floor = 0.01,
}) {
  const NX = Math.round(wide / cell) + (closed ? 0 : 1),
    NY = Math.round(long / cell) + 1,
    n = NX * NY,
    x = new Float64Array(3 * n),
    w = new Float64Array(n).fill(1),
    at = (i, j) => j * NX + i;
  const line = [];
  let len = 0;
  for (let k = 0; k <= 400; k++) {
    const p = top(k / 400);
    if (k) len += Math.hypot(...p.map((v, c) => v - line[k - 1].p[c]));
    line.push({ p, len });
  }
  // Start: pleats deep enough that the gathered line uses up the whole width.
  const many = pleats ?? Math.max(3, Math.round(len / 0.055)),
    ratio = wide / len;
  let deep = 0;
  for (let a = 0; a < 0.2; a += 0.0005) {
    let s = 0,
      o = 0;
    for (let k = 1; k <= 200; k++) {
      const y = a * Math.sin((2 * Math.PI * many * k) / 200);
      s += Math.hypot(len / 200, y - o);
      o = y;
    }
    if (s >= len * ratio) {
      deep = a;
      break;
    }
  }
  const along = [];
  {
    let s = 0,
      o = 0;
    along.push([0, 0]);
    for (let k = 1; k <= 4000; k++) {
      const y = deep * Math.sin((2 * Math.PI * many * k) / 4000);
      s += Math.hypot(len / 4000, y - o);
      o = y;
      along.push([s, k / 4000]);
    }
  }
  for (let i = 0; i < NX; i++) {
    const want = (i / (closed ? NX : NX - 1)) * along.at(-1)[0];
    let lo = 0,
      hi = 4000;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (along[m][0] < want) lo = m;
      else hi = m;
    }
    const u = along[hi][1],
      p = top(u),
      o = out(u),
      y = deep * (1 + Math.sin(2 * Math.PI * many * u)) + 0.002;
    let f = y,
      down = 0;
    for (let j = 0; j < NY; j++) {
      const before = f;
      f = Math.max(f, y * (1 + (flare * j * cell) / long));
      while (start(p[0] + o[0] * f, p[1] - down, p[2] + o[2] * f) < gap && f - before < cell * 0.97)
        f += 0.001;
      if (j) down += Math.sqrt(Math.max(0, cell * cell - (f - before) ** 2));
      x.set([p[0] + o[0] * f, p[1] - down, p[2] + o[2] * f], 3 * at(i, j));
    }
    w[at(i, 0)] = 0;
  }
  const A = [],
    B = [],
    L = [],
    S = [];
  const tie = (a, b, soft, l) => {
    A.push(3 * a);
    B.push(3 * b);
    L.push(l);
    S.push(soft);
  };
  const wrap = (i) => (closed ? (i + NX) % NX : i),
    ok = (i) => closed || (i >= 0 && i < NX);
  for (let j = 0; j < NY; j++)
    for (let i = 0; i < NX; i++) {
      if (ok(i + 1)) tie(at(i, j), at(wrap(i + 1), j), 0, cell);
      if (j + 1 < NY) {
        tie(at(i, j), at(i, j + 1), 0, cell);
        if (ok(i + 1)) {
          tie(at(i, j), at(wrap(i + 1), j + 1), 2e-7, cell * Math.SQRT2);
          tie(at(wrap(i + 1), j), at(i, j + 1), 2e-7, cell * Math.SQRT2);
        }
      }
      if (ok(i + 2)) tie(at(i, j), at(wrap(i + 2), j), 6e-6, 2 * cell);
      if (j + 2 < NY) tie(at(i, j), at(i, j + 2), 6e-6, 2 * cell);
    }
  const steps = Math.round(seconds * 60),
    SUB = 8,
    h = 1 / 60 / SUB,
    was = x.slice(),
    v = new Float64Array(3 * n),
    plane = new Float64Array(4 * n),
    m = A.length,
    a = Int32Array.from(A),
    b = Int32Array.from(B),
    l0 = Float64Array.from(L),
    soft = Float64Array.from(S, (s) => s / (h * h));
  let _asked = 0,
    moved = 0;
  const e = 1e-4;
  const close = [];
  let t1 = 0,
    t2 = 0;
  for (let s = 0; s < steps; s++) {
    let t = performance.now();
    for (let i = 0; i < n; i++) {
      const [X, Y, Z] = [x[3 * i], x[3 * i + 1], x[3 * i + 2]],
        d = body(X, Y, Z);
      _asked++;
      if (d > 0.05) {
        plane[4 * i + 3] = -1e9;
        continue;
      }
      const g = [body(X + e, Y, Z) - d, body(X, Y + e, Z) - d, body(X, Y, Z + e) - d],
        k = Math.hypot(...g) || 1;
      _asked += 3;
      plane.set([g[0] / k, g[1] / k, g[2] / k, (g[0] * X + g[1] * Y + g[2] * Z) / k - d + gap], 4 * i);
    }
    t1 += performance.now() - t;
    t = performance.now();
    close.length = 0;
    {
      const grid = new Map(),
        key = (p, q, r) => (p * 73856093) ^ (q * 19349663) ^ (r * 83492791);
      for (let i = 0; i < n; i++) {
        const c = [0, 1, 2].map((k) => Math.floor(x[3 * i + k] / apart));
        const K = key(...c);
        (grid.get(K) ?? grid.set(K, []).get(K)).push(i);
      }
      for (let i = 0; i < n; i++) {
        const c = [0, 1, 2].map((k) => Math.floor(x[3 * i + k] / apart)),
          [ix, iy] = [i % NX, (i / NX) | 0];
        for (let p = -1; p < 2; p++)
          for (let q = -1; q < 2; q++)
            for (let r = -1; r < 2; r++)
              for (const o of grid.get(key(c[0] + p, c[1] + q, c[2] + r)) ?? []) {
                if (o <= i) continue;
                let dx = Math.abs((o % NX) - ix);
                if (closed) dx = Math.min(dx, NX - dx);
                if (dx < 3 && Math.abs(((o / NX) | 0) - iy) < 3) continue;
                close.push(3 * i, 3 * o);
              }
      }
    }
    t2 += performance.now() - t;
    moved = 0;
    for (let k = 0; k < SUB; k++) {
      for (let i = 0; i < n; i++) {
        const o = 3 * i;
        if (!w[i]) {
          was[o] = x[o];
          was[o + 1] = x[o + 1];
          was[o + 2] = x[o + 2];
          continue;
        }
        v[o + 1] -= 9.81 * h;
        for (let c = o; c < o + 3; c++) {
          was[c] = x[c];
          x[c] += v[c] * h;
        }
      }
      for (let q = 0; q < 2 * m; q++) {
        const z = q < m ? q : 2 * m - 1 - q,
          i = a[z],
          j = b[z],
          wi = w[i / 3],
          wj = w[j / 3];
        if (!wi && !wj) continue;
        const dx = x[j] - x[i],
          dy = x[j + 1] - x[i + 1],
          dz = x[j + 2] - x[i + 2],
          d = Math.sqrt(dx * dx + dy * dy + dz * dz),
          f = (d - l0[z]) / d / (wi + wj + soft[z]);
        x[i] += dx * f * wi;
        x[i + 1] += dy * f * wi;
        x[i + 2] += dz * f * wi;
        x[j] -= dx * f * wj;
        x[j + 1] -= dy * f * wj;
        x[j + 2] -= dz * f * wj;
      }
      for (let q = 0; q < close.length; q += 2) {
        const i = close[q],
          j = close[q + 1],
          dx = x[j] - x[i],
          dy = x[j + 1] - x[i + 1],
          dz = x[j + 2] - x[i + 2],
          d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (d >= apart || d < 1e-9) continue;
        const wi = w[i / 3],
          wj = w[j / 3];
        if (!wi && !wj) continue;
        const f = (d - apart) / d / (wi + wj);
        x[i] += dx * f * wi;
        x[i + 1] += dy * f * wi;
        x[i + 2] += dz * f * wi;
        x[j] -= dx * f * wj;
        x[j + 1] -= dy * f * wj;
        x[j + 2] -= dz * f * wj;
      }
      for (let i = 0; i < n; i++) {
        if (!w[i]) continue;
        const o = 3 * i,
          q = 4 * i,
          down = plane[q + 3] - (x[o] * plane[q] + x[o + 1] * plane[q + 1] + x[o + 2] * plane[q + 2]);
        if (down > 0) {
          x[o] += plane[q] * down;
          x[o + 1] += plane[q + 1] * down;
          x[o + 2] += plane[q + 2] * down;
          for (let c = 0; c < 3; c++) x[o + c] -= (x[o + c] - was[o + c]) * 0.3;
        }
        if (x[o + 1] < floor) x[o + 1] = floor;
      }
      for (let c = 0; c < 3 * n; c++) {
        v[c] = ((x[c] - was[c]) / h) * (1 - (s > steps * 0.5 ? 12 : 3) * h);
        moved = Math.max(moved, Math.abs(x[c] - was[c]));
      }
    }
  }
  const tri = [];
  for (let j = 0; j + 1 < NY; j++)
    for (let i = 0; i < NX; i++) {
      if (!ok(i + 1)) continue;
      const p = at(i, j),
        q = at(wrap(i + 1), j),
        r = at(i, j + 1),
        s = at(wrap(i + 1), j + 1);
      (i + j) & 1 ? tri.push(p, r, q, q, r, s) : tri.push(p, r, s, p, s, q);
    }
  const pull = [];
  for (let z = 0; z < m; z++)
    if (!soft[z]) {
      const i = a[z],
        j = b[z];
      pull.push(Math.hypot(x[j] - x[i], x[j + 1] - x[i + 1], x[j + 2] - x[i + 2]) / l0[z] - 1);
    }
  pull.sort((p, q) => p - q);
  const stretch = pull.at(-1),
    most = pull[Math.floor(pull.length * 0.99)];
  let low = Infinity;
  for (let i = 0; i < n; i++) low = Math.min(low, body(x[3 * i], x[3 * i + 1], x[3 * i + 2]));
  return {
    at: x,
    tri,
    NX,
    NY,
    points: n,
    links: m,
    stretch,
    most,
    low,
    moved: moved / h,
    body: Math.round(t1),
    self: Math.round(t2),
    pleats: many,
    deep,
  };
}
