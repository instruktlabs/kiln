// An open helmet with its padding, and a mail collar. Every number comes from a place on the head or is the armour's own (gap, steel, rings).
import * as THREE from 'three';
import { bell, clamp, graph, mix, smin, step, through } from './field.mjs';
import { surface } from './places.mjs';
import { dots, hash, noise, sheet } from './sheet.mjs';
import { hex } from './skinpaint.mjs';

const sub = (a, b) => a.map((v, i) => v - b[i]),
  add = (a, b, k = 1) => a.map((v, i) => v + b[i] * k),
  unit = (v) => {
    const l = Math.hypot(...v) || 1;
    return v.map((q) => q / l);
  },
  cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  dist = (a, b) => Math.hypot(...sub(a, b));
/** An oval that changes as it goes up: rows of [y, half width, front z, back z]. */
const stack = (rows, keel = 0) => {
  const Y = rows.map((r) => r[0]),
    W = graph(rows.map((r) => [r[0], r[1]])),
    F = graph(rows.map((r) => [r[0], r[2]])),
    B = graph(rows.map((r) => [r[0], r[3]])),
    run = [0],
    N = 240,
    y = (i) => mix(Y[0], Y.at(-1), i / N);
  for (let i = 1; i <= N; i++)
    run.push(
      run[i - 1] + Math.hypot(y(i) - y(i - 1), (W(y(i)) - W(y(i - 1)) + F(y(i)) - F(y(i - 1))) / 2),
    );
  const at = (v) => {
    let i = 0;
    const s = v * run[N];
    while (i < N - 1 && run[i + 1] < s) i++;
    return y(i + (s - run[i]) / (run[i + 1] - run[i] || 1));
  };
  return {
    long: run[N],
    at,
    place: (a, v, out = 0) => {
      const q = at(v),
        w = W(q),
        f = F(q),
        b = B(q),
        c = Math.cos(a),
        s = Math.sin(a),
        m = (f + b) / 2,
        h = (f - b) / 2,
        k = keel * bell(s, 0.16) * step(Y[0], Y[0] + 90, q),
        e = 2.25,
        r = (Math.abs(s) ** e + Math.abs(c) ** e) ** (-1 / e);
      return [s * r * (w + out), q, m + c * r * (h + out + k)];
    },
  };
};
/** A skin of squares over (a, v), with what lies outside `keep` left away. Gives flat coordinates in mm for the picture. */
function grid(
  place,
  { as = 160, vs = 80, from = -Math.PI, to = Math.PI, keep = () => true, long = 250, wide = 560 },
) {
  const P = [],
    F = [],
    I = [],
    AV = [],
    id = (i, j) => j * (as + 1) + i;
  for (let j = 0; j <= vs; j++)
    for (let i = 0; i <= as; i++) {
      const a = mix(from, to, i / as),
        v = j / vs;
      P.push(...place(a, v));
      F.push((i / as - 0.5) * wide, v * long);
      AV.push([a, v]);
    }
  const on = AV.map((_, k) => keep([P[k * 3], P[k * 3 + 1], P[k * 3 + 2]])),
    slid = new Set();
  // a square the edge runs through keeps its place, and its corners outside slide back along the square until they lie on the edge
  const slide = (k, to2) => {
    if (slid.has(k)) return;
    slid.add(k);
    let out = 1,
      inn = 0;
    const [a0, v0] = AV[to2],
      [a1, v1] = AV[k];
    for (let n = 0; n < 24; n++) {
      const m = (out + inn) / 2;
      if (keep(place(mix(a0, a1, m), mix(v0, v1, m)))) inn = m;
      else out = m;
    }
    const a = mix(a0, a1, inn),
      v = mix(v0, v1, inn),
      p = place(a, v);
    for (let c = 0; c < 3; c++) P[k * 3 + c] = p[c];
    F[k * 2] = ((a - from) / (to - from) - 0.5) * wide;
    F[k * 2 + 1] = v * long;
  };
  for (let j = 0; j < vs; j++)
    for (let i = 0; i < as; i++) {
      const q = [id(i, j), id(i + 1, j), id(i + 1, j + 1), id(i, j + 1)];
      if (!q.some((k) => on[k])) continue;
      q.forEach((k, n) => {
        if (!on[k])
          slide(
            k,
            [q[(n + 1) % 4], q[(n + 3) % 4], q[(n + 2) % 4]].find((t) => on[t]),
          );
      });
      I.push(q[0], q[1], q[2], q[0], q[2], q[3]);
    }
  return made(P, F, I, new Array(F.length / 2).fill(0));
}
function made(P, F, I, chart) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setIndex(I);
  g.computeVertexNormals();
  return { g, flat: F, chart };
}
/** A round bar along a closed or open line; `thick(t)` may change along it; the flat coordinates run along it. */
function bar(line, r, { sides = 10, closed = false, flatten = 1, out } = {}) {
  const P = [],
    F = [],
    I = [],
    n = line.length;
  let run = 0;
  for (let i = 0; i < n; i++) {
    const a = line[(i - 1 + n) % n],
      b = line[(i + 1) % n],
      t = unit(sub(closed || i < n - 1 ? b : line[i], closed || i ? a : line[i])),
      o0 = out ? out(line[i], i) : [0, 0, 1],
      u = unit(cross(t, o0)),
      o = cross(u, t);
    if (i) run += dist(line[i], line[i - 1]);
    const R = typeof r === 'function' ? r(run, i / (n - 1)) : r;
    for (let k = 0; k <= sides; k++) {
      const q = (k / sides) * 2 * Math.PI,
        c = Math.cos(q) * R,
        s = Math.sin(q) * R * flatten;
      P.push(...line[i].map((v, j) => v + u[j] * c + o[j] * s));
      F.push(run, (k / sides) * 2 * Math.PI * R * 0.9);
    }
  }
  const m = closed ? n : n - 1,
    w = sides + 1;
  for (let i = 0; i < m; i++)
    for (let k = 0; k < sides; k++) {
      const a = i * w + k,
        b = ((i + 1) % n) * w + k;
      I.push(a, a + 1, b, a + 1, b + 1, b);
    }
  return made(P, F, I, new Array(F.length / 2).fill(0));
}
function join(list) {
  const P = [],
    F = [],
    I = [],
    C = [],
    K = [];
  let c = 0;
  for (const [k, m] of list) {
    const p = m.g.attributes.position.array,
      id = new Map();
    for (const i of m.g.index.array) {
      if (!id.has(i)) {
        id.set(i, P.length / 3);
        P.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
        F.push(m.flat[i * 2], m.flat[i * 2 + 1]);
        C.push(c);
        K.push(k);
      }
      I.push(id.get(i));
    }
    c++;
  } /* points no triangle uses stay out */
  const o = made(P, F, I, C);
  o.kind = Float32Array.from(K);
  return o;
}
/** kinds: 0 plate, 1 rim, 2 rivet, 3 padding, 4 mail */
export function helmet(head, at, { gap = 12, steel = '#8f9194', log = console.log } = {}) {
  const wide = at.left.wide[0] + gap,
    earOut = Math.max(at.left.ear.top[0], at.left.ear.hole[0] + 14) + 11,
    front = at.brow[2] + gap,
    back = at.back[2] - gap,
    top = at.crown[1] + gap + 9,
    low = at.left.jawCorner[1] - 4,
    browEdge = at.brow[1] + 17,
    earFront = at.left.ear.front[2] + 16;
  const shell = stack(
    [
      [low, earOut - 7, front - 26, at.nape[2] - gap - 14],
      [low + 30, earOut, front - 10, at.nape[2] - gap - 15],
      [at.left.ear.hole[1] + 6, earOut + 1, front - 1, back + 2],
      [at.brow[1] + 14, wide + 5, front, back],
      [at.brow[1] + 48, wide - 3, front - 11, back + 6],
      [at.crown[1] - 24, wide - 20, front - 34, back + 20],
      [at.crown[1] - 4, wide - 42, front - 62, back + 38],
      [top - 7, 24, at.crown[2] + 20, at.crown[2] - 42],
      [top, 0.5, at.crown[2] - 12, at.crown[2] - 13],
    ],
    3,
  );
  // the edge of the face opening, seen from the side: how far forward the steel reaches at each height
  const edge = graph([
      [low, earFront - 9],
      [low + 30, earFront - 6],
      [at.left.ear.hole[1], earFront + 2],
      [at.left.eye.outer[1] + 4, earFront + 20],
      [at.brow[1] + 4, front - 42],
      [browEdge - 5, front - 18],
      [browEdge, front - 2],
      [browEdge + 2, front + 12],
    ]),
    inside = ([, y, z]) => z < edge(y);
  const plate = grid((a, v) => shell.place(a, v), {
    as: 190,
    vs: 96,
    keep: inside,
    long: shell.long,
    wide: 2 * Math.PI * wide * 0.96,
  });
  // the line of the opening: for every height the angle where the shell is exactly as far forward as the edge
  const meet = (test, at2) => {
      let a = 0,
        b = 1;
      for (let k = 0; k < 34; k++) {
        const m = (a + b) / 2;
        if (test(m)) a = m;
        else b = m;
      }
      return at2(a);
    },
    points = [];
  for (let i = 0; i <= 60; i++) {
    const v = i / 60,
      y = shell.at(v);
    if (y > at.left.eye.outer[1] + 6) break;
    points.push(
      meet(
        (q) => shell.place(q * Math.PI, v)[2] > edge(y),
        (q) => shell.place(q * Math.PI, v),
      ),
    );
  } // up the side
  const from = Math.atan2(
    points.at(-1)[0] / wide,
    (points.at(-1)[2] - (front + back) / 2) / ((front - back) / 2),
  );
  for (let i = 1; i <= 26; i++) {
    const a = from * (1 - i / 26);
    points.push(
      meet(
        (q) => {
          const p = shell.place(a, 0.15 + 0.5 * q);
          return p[2] > edge(p[1]);
        },
        (q) => shell.place(a, 0.15 + 0.5 * q),
      ),
    );
  } // over the brow
  const open = through(
      [
        ...points,
        ...points
          .slice(0, -1)
          .reverse()
          .map(([x, y, z]) => [-x, y, z]),
      ].filter((p, i, l) => !i || dist(p, l[i - 1]) > 2.5),
      3,
    ),
    right = points;
  const a0 = Math.atan2(right[0][0] / (earOut - 7), 0.35),
    under = [];
  for (let i = 0; i <= 90; i++) {
    const a = mix(0, 2 * Math.PI, i / 90),
      p = shell.place(a, 0);
    if (inside(p)) under.push(p);
  }
  void a0;
  const loop = [
    ...open
      .slice()
      .reverse()
      .map((p) => p),
    ...under,
  ].filter((p, i, l) => !i || dist(p, l[i - 1]) > 1.2);
  const mid = (p) => [0, p[1], (front + back) / 2],
    out = (p) => unit(sub(p, mid(p))),
    rim = bar(loop, 2.7, { sides: 12, closed: true, out });
  // rivets: domes along the edge, a little way in
  const rivets = [],
    sat = [];
  let run = 0,
    next = 12;
  for (let i = 1; i < loop.length; i++) {
    run += dist(loop[i], loop[i - 1]);
    if (run < next) continue;
    next = run + 27;
    const p = loop[i],
      t = unit(sub(loop[i], loop[i - 1])),
      o = out(p),
      inward = unit(cross(o, t));
    let q = add(p, inward, 9.5);
    const other = add(p, inward, -9.5),
      deep = (w) => edge(w[1]) - w[2] + Math.min(0, w[1] - low) * 9;
    if (deep(other) > deep(q)) q = other;
    const y = q[1],
      a = Math.atan2(q[0] / wide, (q[2] - (front + back) / 2) / ((front - back) / 2));
    let best = q,
      bd = 1e9;
    for (let da = -0.3; da <= 0.3; da += 0.02)
      for (let v = 0; v <= 1; v += 0.01) {
        const s = shell.place(a + da, v),
          d = dist(s, q);
        if (d < bd) {
          bd = d;
          best = s;
        }
      }
    void y;
    if (sat.some((w) => dist(w, best) < 15)) continue;
    sat.push(best);
    const n = out(best),
      P = [],
      F = [],
      I = [],
      u = unit(cross(n, [0.1, 1, 0.2])),
      w = cross(n, u);
    for (let r = 0; r <= 4; r++) {
      const c = ((r / 4) * Math.PI) / 2;
      for (let k = 0; k < 12; k++) {
        const g = (k / 12) * 2 * Math.PI,
          R = 3.1 * Math.sin(c) + 0.01,
          h = 1.9 * Math.cos(c) - 0.3;
        P.push(...best.map((b, j) => b + u[j] * R * Math.cos(g) + w[j] * R * Math.sin(g) + n[j] * h));
        F.push(R * Math.cos(g), R * Math.sin(g));
      }
    }
    for (let r = 0; r < 4; r++)
      for (let k = 0; k < 12; k++) {
        const a1 = r * 12 + k,
          b1 = r * 12 + ((k + 1) % 12);
        I.push(a1, a1 + 12, b1, b1, a1 + 12, b1 + 12);
      }
    rivets.push([2, made(P, F, I, new Array(60).fill(0))]);
  }
  // padding: a quilted roll that fills what is left between skin and steel along the opening
  const roll = open
      .filter((_, i) => i % 2 === 0)
      .map((p) => {
        const n = out(p),
          s =
            surface(
              head.field,
              add(p, n, -0.5),
              n.map((v) => -v),
              60,
            ) ?? add(p, n, -gap),
          m = add(p, add(s, p, -1), 0.5);
        return [...add(m, [0, 0, -4.5]), dist(p, s)];
      }),
    smooth = through(
      roll.map((p, i) =>
        p.map(
          (v, k) =>
            (roll[Math.max(0, i - 1)][k] + 2 * v + roll[Math.min(roll.length - 1, i + 1)][k]) / 4,
        ),
      ),
      2,
    );
  const pad = bar(
    smooth.map((p) => p.slice(0, 3)),
    (run2, t) => {
      const i = Math.round(t * (smooth.length - 1));
      return (
        clamp(smooth[i][3] / 2 - 0.7, 3, 9) *
        (0.9 + 0.1 * Math.sqrt(Math.abs(Math.sin((run2 / 15) * Math.PI))))
      );
    },
    { sides: 16, out },
  );
  const all = join([[0, plate], [1, rim], ...rivets, [3, pad]]);
  log(
    `helmet: ${all.g.index.count / 3} triangles, ${rivets.length} rivets, opening ${Math.round(open.reduce((s, p, i) => s + (i ? dist(p, open[i - 1]) : 0), 0))} mm round, steel stands ${gap} mm off the brow`,
  );
  return { ...all, open, loop, shell, edge, surface: armourPaint(steel) };
}
/** A band of mail round the neck. The rings are relief on a cloth-like band, in rows that lean to and fro. */
export function collar(head, at, { gap = 6, log = console.log } = {}) {
  const low = at.left.neck[1] - 46,
    rim = (a) => mix(at.throat[1] + 13, at.nape[1] - 22, (1 - Math.cos(a)) / 2),
    axis = (y) => [
      0,
      y,
      mix((at.throat[2] + at.nape[2]) / 2 - 8, (at.throat[2] + at.nape[2]) / 2, step(-190, -110, y)),
    ];
  const place = (a, v) => {
    const y = mix(rim(a), low, v),
      c = axis(y),
      d = [Math.sin(a), 0, Math.cos(a)],
      s =
        surface(
          head.field,
          add(c, d, 130),
          d.map((q) => -q),
          130,
        ) ?? add(c, d, 60),
      r = Math.hypot(s[0] - c[0], s[2] - c[2]),
      sag = 1.6 * Math.sin(a * 7 + 2 * v) * v;
    return add(c, d, r + gap + 1.5 + 9 * v * v * v + sag + (v < 0.03 ? 1.2 * (1 - v / 0.03) : 0));
  };
  const m = grid((a, v) => place(a, 1 - v), { as: 120, vs: 30, long: 62, wide: 420 });
  m.kind = new Float32Array(m.chart.length).fill(4);
  log(`mail collar: ${m.g.index.count / 3} triangles`);
  return { ...m, surface: armourPaint('#85878a') };
}
function armourPaint(steel) {
  const S = hex(steel).map((v) => v * 1.15),
    dark = hex('#3a3632'),
    rust = hex('#5d4333'),
    linen = hex('#b0a490'),
    thread = hex('#6b6154');
  return (at) => {
    const k = Math.round(at.kind),
      { x, y, z } = at,
      n = noise,
      big = n(x * 0.05, y * 0.05, z * 0.05),
      mid = n(x * 0.25, y * 0.25, z * 0.25),
      fine = n(x * 2.2, y * 2.2, z * 2.2);
    if (k === 3) {
      const u = at.u,
        v = at.v,
        weave = 0.5 + 0.25 * Math.sin(u * 7) + 0.25 * Math.sin(v * 7),
        seam = bell(((((u / 15 + 0.5) % 1) + 1) % 1) * 15 - 7.5, 0.7);
      const c = linen.map(
        (q, i) => q * (0.72 + 0.3 * mid + 0.12 * weave) * (1 - 0.45 * seam * (i ? 1 : 0.9)),
      );
      return {
        color: c.map((q, i) => mix(q, thread[i], 0.2 * big)),
        rough: 0.92,
        metal: 0,
        height: 0.09 * weave - 0.9 * seam + 0.15 * fine,
      };
    }
    if (k === 4) {
      const p = 4.3,
        row = Math.floor(at.v / p),
        one = (r) => {
          const cv = (r + 0.5) * p,
            cu = (Math.floor(at.u / (2 * p) - (r % 2) * 0.5) + 0.5 + (r % 2) * 0.5) * 2 * p;
          let best = -1;
          for (const du of [-2 * p, 0, 2 * p]) {
            const a = at.u - cu - du,
              b = at.v - cv,
              q = Math.hypot(a, b),
              w = Math.abs(q - 4.25) / 1.15;
            if (w < 1) {
              const lean = (r % 2 ? 1 : -1) * (a / 4.3) * 0.9,
                h = Math.sqrt(1 - w * w) * 1.05 + lean + 0.9;
              if (h > best) best = h;
            }
          }
          return best;
        };
      let h = -1;
      for (const r of [row - 1, row, row + 1]) h = Math.max(h, one(r));
      const on = h > -0.9 ? 1 : 0,
        wear = step(0.4, 1.9, h);
      return {
        color: on
          ? S.map((q, i) => mix(mix(rust[i], q, 0.45 + 0.55 * wear), q, 0.3) * (0.55 + 0.6 * wear))
          : dark.map((q) => q * 0.28),
        rough: on ? 0.42 + 0.2 * mid : 0.9,
        metal: on ? 1 : 0,
        height: on ? h * 0.8 : -1,
      };
    }
    // steel: hammered a little, brushed along the plate, scratched, dull where hands and weather reach it
    const [d] = dots(x * 0.07, y * 0.07, z * 0.07),
      dent = step(0.55, 0, d),
      brush = n(x * 0.12, y * 5.5, z * 0.12),
      scr = 1 - Math.abs(2 * n(x * 0.35 + 3 * mid, y * 0.5, z * 0.35) - 1),
      scratch = step(0.975, 0.998, scr),
      worn = k === 1 || k === 2 ? 1 : 0,
      stain = step(0.62, 0.95, big + 0.5 * (mid - 0.5) + 0.2 * (fine - 0.5)),
      c = S.map(
        (q, i) =>
          mix(q * (0.93 + 0.09 * mid), rust[i], 0.22 * stain * (1 - worn)) * (1 + 0.25 * scratch),
      );
    return {
      color: c,
      rough: clamp(
        0.3 + 0.07 * mid + 0.1 * brush + 0.16 * stain - 0.08 * worn + 0.1 * scratch,
        0.2,
        0.8,
      ),
      metal: 1,
      height: -0.25 * dent + 0.012 * brush - 0.05 * scratch + 0.05 * fine,
    };
  };
}
/** The piece with its picture sheet. */
export const painted = (m, size, log) => {
  const n = m.chart.length,
    u = new Float32Array(n),
    v = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    u[i] = m.flat[i * 2];
    v[i] = m.flat[i * 2 + 1];
  }
  return sheet(
    {
      geometry: m.g,
      flat: m.flat.map((q, i) => (m.kind[i >> 1] === 1 || m.kind[i >> 1] === 3 ? q * 0.55 : q)),
      chart: m.chart,
      extra: { kind: m.kind, u, v },
      surface: m.surface,
    },
    { size, log },
  );
};
