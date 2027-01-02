// Evens out a skin: triangles as wide as the shape allows, small where it turns quickly (a lid edge, a lip), large where it is calm.
// Split long sides, drop short ones, turn sides round where that fits the surface better, slide points along the surface, and put
// every point back on the field each time. Works for any field.
export function even(
  field,
  mesh,
  { least = 0.4, most = 4, angle = 22, rounds = 3, limit, joins = [], log = () => {} } = {},
) {
  let t0 = performance.now(),
    P = Array.from({ length: mesh.positions.length / 3 }, (_, i) => [
      mesh.positions[i * 3],
      mesh.positions[i * 3 + 1],
      mesh.positions[i * 3 + 2],
    ]),
    T = Array.from(mesh.indices),
    asked = 0;
  const e = 0.04,
    ask = (x, y, z) => {
      asked++;
      return field(x, y, z);
    };
  const steep = (p) => {
    const [x, y, z] = p,
      a = ask(x + e, y - e, z - e),
      b = ask(x - e, y - e, z + e),
      c = ask(x - e, y + e, z - e),
      d = ask(x + e, y + e, z + e),
      k = 1 / (4 * e);
    return [(a - b - c + d) * k, (-a - b + c + d) * k, (-a + b - c + d) * k, (a + b + c + d) / 4];
  };
  const settle = (p, b, reach) => {
    const on = (s) => [p[0] + b[0] * s, p[1] + b[1] * s, p[2] + b[2] * s],
      far = (v) => Math.max(-reach, Math.min(reach, v));
    let s0 = 0,
      f0 = ask(...p),
      s1 = far(-f0),
      f1 = f0;
    if (Math.abs(f0) > 2e-3) {
      f1 = ask(...on(s1));
      for (let k = 0; k < 4 && Math.abs(f1) > 2e-3; k++) {
        const g = (f1 - f0) / (s1 - s0 || 1),
          s2 = far(g > 0.15 ? s1 - f1 / g : s1 - f1);
        s0 = s1;
        f0 = f1;
        s1 = s2;
        f1 = ask(...on(s1));
      }
    } else s1 = 0;
    if (Math.abs(f1) > 0.3 * reach) return [p, b];
    const q = on(s1),
      g = steep(q),
      l = Math.hypot(g[0], g[1], g[2]) || 1,
      n = [g[0] / l, g[1] / l, g[2] / l];
    return [q, l > 0.75 || n[0] * b[0] + n[1] * b[1] + n[2] * b[2] > 0.15 ? n : b];
  };
  let N;
  const len = (a, b) => Math.hypot(P[a][0] - P[b][0], P[a][1] - P[b][1], P[a][2] - P[b][2]),
    dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const normal = (a, b, c) => {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]],
      n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]],
      l = Math.hypot(...n) || 1;
    return [n[0] / l, n[1] / l, n[2] / l, l / 2];
  };
  const unit = (v, other) => {
    const l = Math.hypot(v[0], v[1], v[2]);
    return l > 1e-9 ? [v[0] / l, v[1] / l, v[2] / l] : other;
  };
  /** The mean direction of the faces round every point, by the angle each has there. */
  const facing = (X) => {
    const S = X.map(() => [0, 0, 0]);
    for (let t = 0; t < T.length; t += 3) {
      const v = [T[t], T[t + 1], T[t + 2]],
        m = normal(X[v[0]], X[v[1]], X[v[2]]);
      for (let k = 0; k < 3; k++) {
        const a = X[v[k]],
          b = X[v[(k + 1) % 3]],
          c = X[v[(k + 2) % 3]],
          u = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [1, 0, 0]),
          w = unit([c[0] - a[0], c[1] - a[1], c[2] - a[2]], [1, 0, 0]),
          q = Math.acos(Math.max(-1, Math.min(1, dot(u, w))));
        for (let i = 0; i < 3; i++) S[v[k]][i] += m[i] * q;
      }
    }
    return S.map((v) => unit(v, [0, 0, 1]));
  };
  /** Takes back every move that turns a triangle over. */
  const lean = (v, m, X = N) => {
    const a = X[v[0]],
      b = X[v[1]],
      c = X[v[2]],
      x = a[0] + b[0] + c[0],
      y = a[1] + b[1] + c[1],
      z = a[2] + b[2] + c[2];
    return (m[0] * x + m[1] * y + m[2] * z) / (Math.sqrt(x * x + y * y + z * z) || 1);
  };
  const guard = (was, _wn) => {
    for (let pass = 0; pass < 8; pass++) {
      let n = 0;
      for (let t = 0; t < T.length; t += 3) {
        const v = [T[t], T[t + 1], T[t + 2]];
        if (v.every((x) => P[x] === was[x])) continue;
        const m = normal(P[v[0]], P[v[1]], P[v[2]]),
          q = lean(v, m);
        if (q > 0.15 || m[3] < 0.004) continue;
        if (lean(v, normal(was[v[0]], was[v[1]], was[v[2]])) <= q) continue;
        for (const x of v) {
          P[x] = was[x];
        }
        n++;
      }
      if (!n) break;
    }
  };
  {
    const was = P,
      b = facing(P);
    N = b.slice();
    const reach = new Float64Array(P.length).fill(Infinity);
    for (let t = 0; t < T.length; t += 3)
      for (let k = 0; k < 3; k++) {
        const x = T[t + k],
          y = T[t + ((k + 1) % 3)],
          l = len(x, y);
        if (l < reach[x]) reach[x] = l;
        if (l < reach[y]) reach[y] = l;
      }
    P = was.map((p, i) => {
      const [q, n] = settle(p, b[i], Math.max(0.05, Math.min(1.5, reach[i])) * 0.6);
      N[i] = n;
      return q;
    });
    // beside a join the points go onto the field by its slope, whatever that does to the thin steps there: those are dropped next
    const beside = (p) =>
        joins.some(({ min, max }) => {
          let out = -Infinity;
          for (let k = 0; k < 3; k++) out = Math.max(out, min[k] - p[k], p[k] - max[k]);
          return Math.abs(out) < 0.35;
        }),
      free = was.map(beside);
    for (let i = 0; i < P.length; i++) {
      if (!free[i]) continue;
      let p = was[i],
        g;
      for (let k = 0; k < 4; k++) {
        g = steep(p);
        const l2 = Math.max(0.3, g[0] ** 2 + g[1] ** 2 + g[2] ** 2);
        if (Math.abs(g[3]) < 2e-3) break;
        const s = Math.max(-0.6, Math.min(0.6, g[3] / l2));
        p = [p[0] - g[0] * s, p[1] - g[1] * s, p[2] - g[2] * s];
      }
      P[i] = p;
      N[i] = unit(g, b[i]);
    }
    guard(
      was.map((p, i) => (free[i] ? P[i] : p)),
      b,
    );
  }
  const _edges = () => {
    let s = 0;
    for (let t = 0; t < T.length; t += 3) {
      const m = normal(P[T[t]], P[T[t + 1]], P[T[t + 2]]);
      if (lean([T[t], T[t + 1], T[t + 2]], m) < 0) s++;
    }
    return s;
  };
  const around = () => {
    const at = new Uint32Array(P.length + 1);
    for (const v of T) at[v + 1]++;
    for (let i = 0; i < P.length; i++) at[i + 1] += at[i];
    const fill = at.slice(),
      list = new Uint32Array(T.length);
    for (let i = 0; i < T.length; i++) list[fill[T[i]]++] = (i / 3) | 0;
    return { at, list };
  };
  const sizes = () => {
    const rad = (angle * Math.PI) / 180,
      H = P.map((p) => Math.min(most, limit ? limit(p[0], p[1], p[2]) : most)),
      R = { a: [], b: [] };
    for (let t = 0; t < T.length; t += 3)
      for (let k = 0; k < 3; k++) {
        const a = T[t + k],
          b = T[t + ((k + 1) % 3)];
        if (a < b) {
          R.a.push(a);
          R.b.push(b);
        }
      }
    for (let i = 0; i < R.a.length; i++) {
      const a = R.a[i],
        b = R.b[i],
        d = Math.hypot(N[a][0] - N[b][0], N[a][1] - N[b][1], N[a][2] - N[b][2]);
      if (d < 1e-4) continue;
      const h = Math.max(least, (rad * len(a, b)) / d);
      if (h < H[a]) H[a] = h;
      if (h < H[b]) H[b] = h;
    }
    for (let k = 0; k < 6; k++)
      for (let i = 0; i < R.a.length; i++) {
        const a = R.a[i],
          b = R.b[i],
          g = 0.45 * len(a, b);
        if (H[a] > H[b] + g) H[a] = H[b] + g;
        else if (H[b] > H[a] + g) H[b] = H[a] + g;
      }
    return H;
  };
  let H = sizes();
  const split = () => {
    const beside = new Map();
    for (let t = 0; t < T.length; t += 3) {
      const m = normal(P[T[t]], P[T[t + 1]], P[T[t + 2]]);
      for (let k = 0; k < 3; k++) {
        const a = T[t + k],
          b = T[t + ((k + 1) % 3)],
          id = a < b ? a * 4194304 + b : b * 4194304 + a,
          o = beside.get(id);
        if (o) {
          o[0] += m[0];
          o[1] += m[1];
          o[2] += m[2];
        } else beside.set(id, [m[0], m[1], m[2]]);
      }
    }
    const key = new Map(),
      n = P.length,
      ends = [],
      up = [],
      mid = (a, b) => {
        const id = a < b ? a * 4194304 + b : b * 4194304 + a;
        let m = key.get(id);
        if (m !== undefined) return m;
        const h = Math.min(H[a], H[b]),
          l = len(a, b);
        if (l <= 1.4 * h) {
          key.set(id, -1);
          return -1;
        }
        m = P.length;
        const [p, nn] = settle(
          [(P[a][0] + P[b][0]) / 2, (P[a][1] + P[b][1]) / 2, (P[a][2] + P[b][2]) / 2],
          unit(beside.get(id), N[a]),
          l * 0.6,
        );
        P.push(p);
        N.push(nn);
        ends.push(a, b);
        H.push((H[a] + H[b]) / 2);
        key.set(id, m);
        return m;
      };
    const out = [];
    let last;
    for (let t = 0; t < T.length; t += 3) {
      while (up.length < out.length / 3) up.push(last);
      last = t / 3;
      const v = [T[t], T[t + 1], T[t + 2]],
        m = [mid(v[0], v[1]), mid(v[1], v[2]), mid(v[2], v[0])],
        c = m.filter((x) => x >= 0).length;
      if (!c) {
        out.push(...v);
        continue;
      }
      if (c === 3) {
        out.push(v[0], m[0], m[2], m[0], v[1], m[1], m[2], m[1], v[2], m[0], m[1], m[2]);
        continue;
      }
      if (c === 1) {
        const k = m.findIndex((x) => x >= 0),
          [a, b, d] = [v[k], v[(k + 1) % 3], v[(k + 2) % 3]];
        out.push(a, m[k], d, m[k], b, d);
        continue;
      }
      const k = m.findIndex((x) => x < 0),
        [a, b, d] = [v[k], v[(k + 1) % 3], v[(k + 2) % 3]],
        bd = m[(k + 1) % 3],
        da = m[(k + 2) % 3];
      out.push(bd, d, da);
      if (
        Math.hypot(...[0, 1, 2].map((i) => P[a][i] - P[bd][i])) <
        Math.hypot(...[0, 1, 2].map((i) => P[b][i] - P[da][i]))
      )
        out.push(a, b, bd, a, bd, da);
      else out.push(a, b, da, b, bd, da);
    }
    while (up.length < out.length / 3) up.push(last);
    const old = T,
      face = new Map(),
      before = (q) => {
        let m = face.get(q);
        if (!m) {
          m = normal(P[old[q * 3]], P[old[q * 3 + 1]], P[old[q * 3 + 2]]);
          face.set(q, m);
        }
        return m;
      };
    for (let pass = 0; pass < 6; pass++) {
      let back = 0;
      for (let t = 0; t < out.length; t += 3) {
        const v = [out[t], out[t + 1], out[t + 2]];
        if (v.every((x) => x < n)) continue;
        const m = normal(P[v[0]], P[v[1]], P[v[2]]);
        if (dot(m, before(up[t / 3])) > 0.25 && m[3] > 1e-6) continue;
        for (const x of v) {
          if (x < n) continue;
          const a = ends[(x - n) * 2],
            b = ends[(x - n) * 2 + 1];
          P[x] = [0, 1, 2].map((i) => (P[a][i] + P[b][i]) / 2);
          const q = [0, 1, 2].map((i) => N[a][i] + N[b][i]),
            l = Math.hypot(...q);
          N[x] = l > 0.2 ? q.map((c) => c / l) : N[a];
          back++;
        }
      }
      if (!back) break;
    }
    T = out;
    return P.length - n;
  };
  const drop = (short = 0.62) => {
    const { at, list } = around(),
      busy = new Uint8Array(P.length),
      to = new Int32Array(P.length).fill(-1);
    let n = 0;
    const ring = (v) => {
      const s = new Set();
      for (let i = at[v]; i < at[v + 1]; i++)
        for (let k = 0; k < 3; k++) {
          const w = T[list[i] * 3 + k];
          if (w !== v) s.add(w);
        }
      return s;
    };
    for (let t = 0; t < T.length; t += 3)
      for (let k = 0; k < 3; k++) {
        let a = T[t + k],
          b = T[t + ((k + 1) % 3)];
        if (a > b || busy[a] || busy[b] || to[a] >= 0 || to[b] >= 0) continue;
        if (len(a, b) > short * Math.min(H[a], H[b])) continue;
        if (H[a] < H[b]) [a, b] = [b, a]; // a goes into b, the one where the shape turns more
        const ra = ring(a),
          rb = ring(b);
        let both = 0;
        for (const v of ra) if (rb.has(v)) both++;
        if (both !== 2 || ra.size + rb.size - 4 > 9 || ra.size < 4) continue;
        let ok = true;
        for (let i = at[a]; i < at[a + 1] && ok; i++) {
          const q = list[i] * 3,
            v = [T[q], T[q + 1], T[q + 2]];
          if (v.includes(b)) continue;
          const vb = v.map((x) => (x === a ? b : x)),
            m = normal(...vb.map((x) => P[x])),
            o = normal(...v.map((x) => P[x])),
            to = lean(vb, m),
            from = lean(v, o);
          if (m[3] < 1e-5 || (from > 0.3 ? dot(m, o) < 0.5 || to < 0.15 : to < from)) ok = false;
          for (const x of v) if (x !== a && len(x, b) > 1.5 * Math.min(H[x], H[b])) ok = false;
        }
        if (!ok) continue;
        to[a] = b;
        n++;
        busy[a] = busy[b] = 1;
        for (const v of ra) busy[v] = 1;
        for (const v of rb) busy[v] = 1;
      }
    const keep = [],
      id = new Int32Array(P.length).fill(-1);
    T = T.map((v) => (to[v] >= 0 ? to[v] : v));
    const out = [];
    for (let t = 0; t < T.length; t += 3)
      if (T[t] !== T[t + 1] && T[t + 1] !== T[t + 2] && T[t + 2] !== T[t])
        out.push(T[t], T[t + 1], T[t + 2]);
    T = out.map((v) => {
      if (id[v] < 0) {
        id[v] = keep.length;
        keep.push(v);
      }
      return id[v];
    });
    P = keep.map((v) => P[v]);
    N = keep.map((v) => N[v]);
    H = keep.map((v) => H[v]);
    return n;
  };
  const flip = () => {
    const side = new Map(),
      id = (a, b) => (a < b ? a * 4194304 + b : b * 4194304 + a);
    for (let t = 0; t < T.length; t += 3)
      for (let k = 0; k < 3; k++) {
        const q = id(T[t + k], T[t + ((k + 1) % 3)]),
          v = side.get(q);
        if (v) v.push(t + k);
        else side.set(q, [t + k]);
      }
    const busy = new Uint8Array(T.length / 3);
    let n = 0;
    for (const s of side.values()) {
      if (s.length !== 2) continue;
      const [t, r] = s.map((v) => Math.floor(v / 3));
      if (busy[t] || busy[r]) continue;
      const a = T[s[0]],
        b = T[t * 3 + (((s[0] % 3) + 1) % 3)],
        c = T[t * 3 + (((s[0] % 3) + 2) % 3)],
        d = T[r * 3 + (((s[1] % 3) + 2) % 3)];
      if (c === d || side.has(id(c, d))) continue;
      const n1 = normal(P[a], P[d], P[c]),
        n2 = normal(P[d], P[b], P[c]),
        _m = [0, 1, 2].map((i) => N[a][i] + N[b][i] + N[c][i] + N[d][i]);
      if (n1[3] < 1e-5 || n2[3] < 1e-5) continue;
      const turnBy = 1 - dot(N[a], N[b]),
        turnTo = 1 - dot(N[c], N[d]);
      let want;
      const lab = len(a, b),
        lcd = len(c, d);
      if (Math.max(turnBy, turnTo) > 0.04 && lcd < 2.4 * lab) {
        const q = (i, j) =>
          Math.abs(ask((P[i][0] + P[j][0]) / 2, (P[i][1] + P[j][1]) / 2, (P[i][2] + P[j][2]) / 2));
        want = q(c, d) + 0.03 * lcd < q(a, b) + 0.03 * lab - 0.004;
      } else {
        const ang = (p, x, y) => {
          const u = [0, 1, 2].map((i) => P[x][i] - P[p][i]),
            v = [0, 1, 2].map((i) => P[y][i] - P[p][i]);
          return Math.acos(
            Math.max(-1, Math.min(1, dot(u, v) / (Math.hypot(...u) * Math.hypot(...v) || 1))),
          );
        };
        want = ang(c, a, b) + ang(d, a, b) > Math.PI + 0.02;
      }
      const was = Math.min(
          lean([a, b, c], normal(P[a], P[b], P[c])),
          lean([b, a, d], normal(P[b], P[a], P[d])),
        ),
        now = Math.min(lean([a, d, c], n1), lean([d, b, c], n2));
      if (was < 0.1 ? now <= was + 0.05 : !want || now < 0.15) continue;
      T[t * 3] = a;
      T[t * 3 + 1] = d;
      T[t * 3 + 2] = c;
      T[r * 3] = d;
      T[r * 3 + 1] = b;
      T[r * 3 + 2] = c;
      busy[t] = busy[r] = 1;
      n++;
    }
    return n;
  };
  const slide = () => {
    const was = P,
      wn = N.slice(),
      B = facing(P),
      S = P.map(() => [0, 0, 0, 0]);
    for (let t = 0; t < T.length; t += 3) {
      const v = [T[t], T[t + 1], T[t + 2]],
        c = [0, 1, 2].map((i) => (P[v[0]][i] + P[v[1]][i] + P[v[2]][i]) / 3),
        w = normal(...v.map((x) => P[x]))[3] / ((H[v[0]] + H[v[1]] + H[v[2]]) / 3) ** 2;
      for (const x of v) {
        S[x][0] += c[0] * w;
        S[x][1] += c[1] * w;
        S[x][2] += c[2] * w;
        S[x][3] += w;
      }
    }
    P = P.map((p, i) => {
      const s = S[i];
      if (!s[3]) return p;
      const m = [s[0] / s[3] - p[0], s[1] / s[3] - p[1], s[2] / s[3] - p[2]],
        o = dot(m, B[i]),
        k = 0.5;
      const [q, nn] = settle(
        [
          p[0] + k * (m[0] - B[i][0] * o),
          p[1] + k * (m[1] - B[i][1] * o),
          p[2] + k * (m[2] - B[i][2] * o),
        ],
        B[i],
        H[i] * 0.4,
      );
      N[i] = nn;
      return q;
    });
    guard(was, wn);
  };
  const untangle = () => {
    let n = 0;
    for (let pass = 0; pass < 8; pass++) {
      const { at, list } = around(),
        to = new Map(),
        busy = new Uint8Array(P.length);
      for (let t = 0; t < T.length; t += 3) {
        const v = [T[t], T[t + 1], T[t + 2]],
          m = normal(...v.map((x) => P[x]));
        if (lean(v, m) > 0.1 && m[3] > 1e-5) continue;
        const order = [0, 1, 2].sort((i, j) => len(v[i], v[(i + 1) % 3]) - len(v[j], v[(j + 1) % 3]));
        done: for (const k of order)
          for (const [a, b] of [
            [v[k], v[(k + 1) % 3]],
            [v[(k + 1) % 3], v[k]],
          ]) {
            if (busy[a] || busy[b]) continue;
            const ring = (q) => {
                const s = new Set();
                for (let i = at[q]; i < at[q + 1]; i++)
                  for (let c = 0; c < 3; c++) {
                    const w = T[list[i] * 3 + c];
                    if (w !== q) s.add(w);
                  }
                return s;
              },
              ra = ring(a),
              rb = ring(b);
            let both = 0;
            for (const q of ra) if (rb.has(q)) both++;
            if (both !== 2) continue;
            let worst = 1;
            for (let i = at[a]; i < at[a + 1]; i++) {
              const q = list[i] * 3,
                w = [T[q], T[q + 1], T[q + 2]];
              if (w.includes(b)) continue;
              const x = w.map((c) => (c === a ? b : c));
              worst = Math.min(worst, lean(x, normal(...x.map((c) => P[c]))));
            }
            if (worst < 0.05) continue;
            to.set(a, b);
            n++;
            for (const q of [a, b, ...ra, ...rb]) busy[q] = 1;
            break done;
          }
      }
      if (!to.size) break;
      const out = [];
      for (let t = 0; t < T.length; t += 3) {
        const v = [T[t], T[t + 1], T[t + 2]].map((x) => to.get(x) ?? x);
        if (v[0] !== v[1] && v[1] !== v[2] && v[2] !== v[0]) out.push(...v);
      }
      const id = new Int32Array(P.length).fill(-1),
        keep = [];
      T = out.map((v) => {
        if (id[v] < 0) {
          id[v] = keep.length;
          keep.push(v);
        }
        return id[v];
      });
      P = keep.map((v) => P[v]);
      N = keep.map((v) => N[v]);
      H = keep.map((v) => H[v]);
    }
    return n;
  };
  const bad = () => {
      let n = 0;
      for (let t = 0; t < T.length; t += 3) {
        const m = normal(P[T[t]], P[T[t + 1]], P[T[t + 2]]);
        if (dot(m, N[T[t]]) + dot(m, N[T[t + 1]]) + dot(m, N[T[t + 2]]) < 0) n++;
      }
      return n;
    },
    say = (w) => {
      if (globalThis.SHOW && w === globalThis.SHOW) {
        globalThis.SHOW = '';
        const G = {};
        let c = 0;
        for (let t = 0; t < T.length; t += 3) {
          const v = [T[t], T[t + 1], T[t + 2]],
            m = normal(...v.map((x) => P[x]));
          if (v.reduce((q, x) => q + dot(m, N[x]), 0) >= 0) continue;
          const k = P[v[0]].map((q) => Math.round(q / 6) * 6).join();
          G[k] = (G[k] ?? 0) + 1;
          if (c++ % 60 === 0)
            console.log(
              v
                .map(
                  (x) =>
                    `${P[x].map((q) => q.toFixed(2))} n ${N[x].map((q) => q.toFixed(2))} f ${field(...P[x]).toFixed(3)}`,
                )
                .join(' | '),
              'face',
              m.map((q) => q.toFixed(2)).join(),
            );
        }
        console.log(
          Object.entries(G)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 24)
            .map((v) => v.join(': '))
            .join('   '),
        );
      }
      if (globalThis.SAY) console.log('   ', w, T.length / 3, 'triangles, turned over', bad());
    };
  say('as it came');
  for (let i = 0; i < 7; i++) {
    drop(0.34);
    flip();
  }
  say('after the joins are gone');
  for (let r = 0; r < rounds; r++) {
    let s = 0,
      k = 0,
      g = 0;
    for (let i = 0; i < 3; i++) {
      const n = split();
      s += n;
      say('after a split');
      if (n < P.length * 0.002) break;
    }
    for (let i = 0; i < 3; i++) k += drop();
    say('after dropping');
    for (let i = 0; i < 3; i++) g += flip();
    say('after turning sides');
    slide();
    say('after sliding');
    for (let i = 0; i < 2; i++) g += flip();
    say('after turning sides again');
    H = sizes();
    log(
      `  evening ${r + 1}: ${s} split, ${k} dropped, ${g} turned -> ${T.length / 3} triangles, ${Math.round(performance.now() - t0)} ms`,
    );
  }
  untangle();
  flip();
  for (let pass = 0; pass < 6; pass++) {
    const { at, list } = around(),
      sick = new Set();
    for (let t = 0; t < T.length; t += 3) {
      const v = [T[t], T[t + 1], T[t + 2]];
      if (lean(v, normal(...v.map((x) => P[x]))) < 0.1)
        v.forEach((x) => {
          sick.add(x);
        });
    }
    if (!sick.size) break;
    for (const x of sick) {
      const s = [0, 0, 0];
      let c = 0;
      for (let i = at[x]; i < at[x + 1]; i++)
        for (let k = 0; k < 3; k++) {
          const w = T[list[i] * 3 + k];
          if (w === x) continue;
          for (let q = 0; q < 3; q++) s[q] += P[w][q];
          c++;
        }
      const [p, n] = settle(
        s.map((v) => v / c),
        N[x],
        0.3,
      );
      P[x] = p;
      N[x] = n;
    }
  }
  // fins: two triangles over the same three points; and points that never found the field
  {
    const seen = new Map();
    for (let t = 0; t < T.length; t += 3) {
      const k = [T[t], T[t + 1], T[t + 2]].sort((a, b) => a - b).join();
      seen.set(k, (seen.get(k) ?? 0) + 1);
    }
    const out = [];
    for (let t = 0; t < T.length; t += 3)
      if (seen.get([T[t], T[t + 1], T[t + 2]].sort((a, b) => a - b).join()) === 1)
        out.push(T[t], T[t + 1], T[t + 2]);
    T = out;
  }
  for (let pass = 0; pass < 4; pass++) {
    const { at, list } = around();
    let n = 0;
    for (let x = 0; x < P.length; x++) {
      if (Math.abs(ask(...P[x])) < 0.06) continue;
      const s = [0, 0, 0],
        m = [0, 0, 0];
      let c = 0;
      for (let i = at[x]; i < at[x + 1]; i++)
        for (let k = 0; k < 3; k++) {
          const w = T[list[i] * 3 + k];
          if (w === x) continue;
          for (let q = 0; q < 3; q++) {
            s[q] += P[w][q];
            m[q] += N[w][q];
          }
          c++;
        }
      if (!c) continue;
      n++;
      const b = unit(m, N[x]),
        [p, q] = settle(
          s.map((v) => v / c),
          b,
          0.8,
        );
      P[x] = p;
      N[x] = q;
    }
    if (!n) break;
  }
  say('at the end');
  const folded = bad();
  // three numbers that say whether it is good: worst corner, how far the middles lie off the field, how long the sides are
  const corners = [],
    off = [];
  for (let t = 0; t < T.length; t += 3) {
    const [a, b, c] = [T[t], T[t + 1], T[t + 2]],
      l = [len(b, c), len(c, a), len(a, b)],
      s = [...l].sort((x, y) => x - y);
    corners.push(
      (Math.acos(Math.max(-1, Math.min(1, (s[1] ** 2 + s[2] ** 2 - s[0] ** 2) / (2 * s[1] * s[2])))) *
        180) /
        Math.PI,
    );
    off.push(Math.abs(ask(...[0, 1, 2].map((i) => (P[a][i] + P[b][i] + P[c][i]) / 3))));
  }
  const pick = (l, q) => [...l].sort((a, b) => a - b)[Math.floor(q * (l.length - 1))];
  const judged = {
    triangles: T.length / 3,
    points: P.length,
    folded,
    'narrowest corner, 5% are below (degrees)': +pick(corners, 0.05).toFixed(1),
    'middle off the field, 95% are below (mm)': +pick(off, 0.95).toFixed(3),
    asked,
    ms: Math.round(performance.now() - t0),
  };
  return {
    positions: Float32Array.from(P.flat()),
    normals: Float32Array.from(N.flat()),
    indices: Uint32Array.from(T),
    judged,
  };
}
