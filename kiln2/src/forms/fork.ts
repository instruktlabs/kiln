import { need } from '../need.js';
// One closed skin over limbs that fork. Every limb is a net of columns (lengthways) and rows (round it). Where a limb leaves
// another, a window is left open in the net of the one that carries it, and the new net grows out of the edge of that window.
// Then the net round every fork is relaxed and pulled onto the blended form, so that the fork is round and not creased.
// The picture on it follows the columns: below a fork the bark of the trunk runs on into the limb without a cut.

import type { Limb } from './branch.js';
import {
  add,
  clamp,
  cross,
  dot,
  type Line,
  len,
  lerp,
  noise3,
  random,
  square,
  sub,
  unit,
} from './curve.js';
import { frames } from './twig.js';

type Numbers = number[];
type Point = Numbers;
type Face = Point[];
type Joint = Limb & {
  seat?: {
    s1: number;
    ring: Numbers;
    loop: Face;
    U: Numbers;
    v1: number;
    sign: number;
    turn: number;
    u: Numbers;
  };
};
type Net = { S: Numbers; rows: Numbers[]; cols: Numbers; v: Numbers; U: Numbers[]; line: Line };
type Owner = { limb: number; s: number };
type Stats = {
  forks: number;
  refused: { limb: number; rc?: number; why: string }[];
  relaxed?: number;
  edges?: number;
  openEdges?: number;
  triangles?: number;
  points?: number;
};
type Frame = ReturnType<typeof frames>[number];
const TAU = 2 * Math.PI;
/** limbs: [{ line, parent, s0, broken }], a parent before its children. Returns the skin and the limbs that were too thin or did not fit. */
export function skin(
  given: Limb[],
  {
    around = 32,
    thin = 0.03,
    flow = 0.25,
    tile = [1, 2],
    below = 0.25,
    rough = 0.05,
    rounds = 24,
    rowsPer = 3,
  } = {},
) {
  const limbs: Joint[] = given.map((l) => ({ ...l })); // the same limbs are laid again for every far level
  const V: Point[] = [],
    own: Owner[] = [],
    faces: Face[] = [],
    loops: Numbers[] = [],
    facts: Stats = { forks: 0, refused: [] };
  const wanted = (r: number) => clamp(Math.round(6 + r * 55), 5, around);
  const put = (p: Point, limb: number, s: number) => {
    own.push({ limb, s });
    return V.push(p) - 1;
  };
  const quad = (a: Point, b: Point, c: Point, d: Point) => faces.push([a, b, c, d]);
  const nets = new Array<Net | undefined>(limbs.length);

  limbs.forEach((l, me) => {
    const { line } = l,
      seat = l.seat;
    if (l.parent >= 0 && !seat) {
      return;
    }
    const s1 = seat ? seat.s1 : -below,
      end = line.long;
    // --- who leaves from here, and through which window
    const kids: (NonNullable<ReturnType<typeof windowOf>> & {
      k: number;
      round: number;
      wide: number;
      a: number;
      b: number;
    })[] = [];
    for (const [k, c] of limbs.entries()) {
      if (c.parent !== me) continue;
      const w = windowOf(line, c.line);
      if (!w || (w.rc < thin && !c.broken)) continue;
      kids.push({ k, ...w, round: 0, wide: 0, a: 0, b: 0 });
    }
    kids.sort((a, b) => b.rc - a.rc);
    // --- how many columns where: halved when the limb has become thin enough, never inside a window
    const N = seat ? seat.loop.length : around;
    const F0 = frames(line, [Math.max(0, s1)], seat?.u)[0];
    const turnAt = (s: number) =>
      need(frames(line, steps(Math.max(0, s1), s, 0.15), F0.u).at(-1), 'last limb frame'); // axes that do not spin, all the way from the start
    const taken: typeof kids = [];
    for (const w of kids) {
      const f = turnAt(w.s),
        q = sub(w.p, line.at(w.s).p);
      w.round = Math.atan2(dot(q, f.v), dot(q, f.u));
      w.wide = Math.asin(Math.min(0.96, (1.15 * w.rc) / line.at(w.s).r));
      // a crowded place: the windows give way a little before a limb is refused; the net is evened out afterwards anyway
      let why: string | null | undefined;
      for (const give of [1, 0.85, 0.72, 0.6]) {
        const half = w.half * give,
          wide = w.wide * give,
          a = w.s - half,
          b = w.s + half,
          hit = taken.find(
            (o) =>
              a < o.s + o.half && b > o.s - o.half && apart(o.round, w.round) < o.wide + wide - 0.05,
          );
        why =
          a < s1 + 0.3 * half && seat
            ? 'too close to the fork before it'
            : b > end - 0.05
              ? 'too close to the end'
              : hit
                ? `needs ${Math.round(((hit.wide + w.wide) * 180) / Math.PI)} degrees from limb ${hit.k}, has ${Math.round((apart(hit.round, w.round) * 180) / Math.PI)}`
                : null;
        if (!why) {
          Object.assign(w, { half, wide });
          break;
        }
      }
      if (why) {
        facts.refused.push({ limb: w.k, rc: +w.rc.toFixed(3), why });
        continue;
      }
      taken.push(w);
    }
    const halves: Numbers = [];
    for (let s = Math.max(s1, 0), n = N; s < end; s += 0.03) {
      if (
        n % 2 ||
        n < 10 ||
        wanted(line.at(s).r) > n * 0.62 ||
        taken.some((w) => s > w.s - w.half - 0.12 && s < w.s + w.half + 0.12) ||
        s < s1 + 0.2
      )
        continue;
      n /= 2;
      halves.push(s);
      s += 0.25;
    }
    // --- rows: fixed ones at the windows, others between them
    const colsAt = (s: number) => N / 2 ** halves.filter((h) => s > h + 1e-9).length;
    const fixed = [s1];
    const fix = (s: number) => {
      const near = fixed.find((f) => Math.abs(f - s) < 0.3 * rowLong(s));
      if (near !== undefined && near !== s1) return near;
      fixed.push(s);
      return s;
    };
    const rowLong = (s: number) => clamp((rowsPer * TAU * line.at(s).r) / colsAt(s), 0.05, 0.6);
    for (const w of taken) {
      w.a = fix(w.s - w.half);
      w.b = fix(w.s + w.half);
      const h = clamp(Math.round((w.b - w.a) / ((TAU * line.at(w.s).r) / colsAt(w.s)) / 1.5), 2, 5);
      for (let i = 1; i < h; i++) fix(w.a + ((w.b - w.a) * i) / h);
    }
    for (const h of halves) {
      fixed.push(h);
      fixed.push(h + 0.6 * rowLong(h));
    }
    const tipAt = l.broken ? end : end - Math.min(0.05, 0.1 * (end - Math.max(0, s1)));
    fixed.push(tipAt);
    fixed.sort((a, b) => a - b);
    const S: Numbers = [];
    fixed.forEach((s, i) => {
      if (i) {
        const a = S[S.length - 1],
          n = Math.max(1, Math.ceil((s - a) / rowLong(a) - 0.25));
        for (let j = 1; j < n; j++) S.push(a + ((s - a) * j) / n);
        if (s - a < 1e-6) return;
      }
      S.push(s);
    });
    // --- the picture: whole repeats round the limb, and the same scale along it
    const U = seat
      ? seat.U
      : Array.from(
          { length: N + 1 },
          (_, i) => (i / N) * Math.max(1, Math.round((TAU * line.at(0.5).r) / tile[0])),
        );
    const turns = Math.abs(U[U.length - 1] - U[0]),
      sign = seat ? seat.sign : 1;
    const rate = (s: number) =>
      sign / (tile[1] * clamp((TAU * line.at(s).r) / (turns * tile[0]), 0.35, 3));
    const Fr = frames(
      line,
      S.map((s) => Math.max(s, 0)),
      F0.u,
    );
    let v = seat ? seat.v1 : 0;
    const net: Net = { S, rows: [], cols: [], v: [], U: [], line };
    nets[me] = net;
    S.forEach((s, j) => {
      const n = colsAt(s),
        q = line.at(s),
        f = Fr[j];
      if (j) v += (s - S[j - 1]) * rate((s + S[j - 1]) / 2);
      const every = N / n;
      net.cols.push(n);
      net.v.push(v);
      net.U.push(Array.from({ length: n + 1 }, (_, i) => U[i * every]));
      if (!j && seat) {
        net.rows.push(seat.ring);
        return;
      }
      net.rows.push(
        Array.from({ length: n }, (_, i) => {
          const a = (seat ? seat.turn : 0) + (TAU * i) / n;
          return put(add(add(q.p, f.u, q.r * Math.cos(a)), f.v, q.r * Math.sin(a)), me, s);
        }),
      );
    });
    const corner = (j: number, i: number) => {
      const n = net.cols[j],
        t = Math.floor(i / n),
        c = i - t * n;
      return [net.rows[j][c], net.U[j][c] + t * (net.U[j][n] - net.U[j][0]), net.v[j]];
    };
    // --- windows
    const open = new Set();
    for (const w of taken) {
      const near = (s: number) =>
        S.reduce((m, x, i) => (Math.abs(x - s) < Math.abs(S[m] - s) ? i : m), 0);
      const j0 = near(w.a),
        j1 = near(w.b),
        n = net.cols[j0],
        h = j1 - j0;
      const m = clamp(Math.round((2 * w.wide) / (TAU / n)), 2, n >> 1),
        at = ((w.round - (seat ? seat.turn : 0)) * n) / TAU,
        i0 = Math.round(at - m / 2);
      if (h < 1 || net.cols[j1] !== n) {
        facts.refused.push({ limb: w.k, why: 'no room for its rows' });
        continue;
      }
      const cells = [];
      for (let j = j0; j < j1; j++)
        for (let i = 0; i < m; i++) cells.push(`${j},${(((i0 + i) % n) + n) % n}`);
      if (cells.some((c) => open.has(c))) {
        facts.refused.push({
          limb: w.k,
          rc: +w.rc.toFixed(3),
          why: 'its window meets another at this many columns',
        });
        continue;
      }
      for (const c of cells) open.add(c);
      const norm = (i: number) => i + n * 4;
      const up = w.toward > 0; // the limb goes on along the one that carries it, or back down like a root
      const loop = [];
      const bottom = Array.from({ length: m + 1 }, (_, i) => corner(j0, norm(i0 + i))),
        right = Array.from({ length: h }, (_, i) => corner(j0 + 1 + i, norm(i0 + m)));
      const top = Array.from({ length: m }, (_, i) => corner(j1, norm(i0 + m - 1 - i))),
        leftSide = Array.from({ length: h - 1 }, (_, i) => corner(j1 - 1 - i, norm(i0)));
      if (up) loop.push(...bottom, ...right, ...top, ...leftSide);
      else loop.push(right[right.length - 1], ...top, ...leftSide, ...bottom, ...right.slice(0, -1)); // starts at the upper right corner: the bark comes from above
      seatLimb(limbs[w.k], w.k, loop, m, up ? 1 : -1, turns / n);
      facts.forks++;
      loops.push(loop.map((c) => c[0]));
    }
    // --- the net itself
    for (let j = 0; j + 1 < S.length; j++) {
      const n = net.cols[j],
        k = net.cols[j + 1];
      if (n === k) {
        for (let i = 0; i < n; i++)
          if (!open.has(`${j},${i}`))
            quad(corner(j, i), corner(j, i + 1), corner(j + 1, i + 1), corner(j + 1, i));
      } else
        for (let i = 0; i < k; i++) {
          const a = corner(j, 2 * i),
            b = corner(j, 2 * i + 1),
            c = corner(j, 2 * i + 2),
            d = corner(j + 1, i),
            e = corner(j + 1, i + 1);
          faces.push([a, b, d], [b, e, d], [b, c, e]);
        }
    }
    const last = S.length - 1,
      n = net.cols[last],
      q = line.at(end),
      t = line.way(end);
    if (l.broken) snap(l, me, net, corner, q, t);
    else {
      const tip = put(q.p, me, end);
      for (let i = 0; i < n; i++) {
        const a = corner(last, i),
          b = corner(last, i + 1);
        faces.push([a, b, [tip, (a[1] + b[1]) / 2, net.v[last] + sign * 0.02]]);
      }
    }
    if (!seat) {
      const c = put(line.at(-below).p, me, -below);
      for (let i = 0; i < n + 0 || i < net.cols[0]; i++) {
        if (i >= net.cols[0]) break;
        const a = corner(0, i),
          b = corner(0, i + 1);
        faces.push([b, a, [c, (a[1] + b[1]) / 2, net.v[0] - 0.1]]);
      }
    }

    function seatLimb(c: Joint, id: number, loop: Face, m: number, sgn: number, perCol: number) {
      const L = c.line,
        w = need(
          kids.find((o) => o.k === id),
          'fork branch',
        ),
        E = w.p,
        way = L.way(w.sc),
        n = loop.length;
      const P = loop.map((o) => V[o[0]]),
        along = P.map((p) => w.sc + dot(sub(p, E), way));
      const top = Math.max(...along),
        s1 = Math.min(L.long * 0.6, top + 0.4 * w.rc);
      const f0 = frames(L, [w.sc], square(sub(P[0], E), way))[0];
      // angles of the window's corners round the new limb, and the even ones they turn into
      let was = 0;
      const psi = P.map((p, i) => {
        const q = sub(p, E);
        let a = Math.atan2(dot(q, f0.v), dot(q, f0.u));
        if (i) {
          while (a < was - Math.PI) a += TAU;
          while (a > was + Math.PI) a -= TAU;
        }
        was = a;
        return a;
      });
      const turn = psi.reduce((s, a, i) => s + a - (TAU * i) / n, 0) / n;
      // whole repeats round the limb. On the edge the bark comes from, the numbers are those of the limb below
      const K = Math.max(1, Math.round(n * perCol), Math.ceil(Math.abs(loop[m][1] - loop[0][1]) + 0.15));
      const u0 = loop[0][1],
        rest = u0 + sgn * K - loop[m][1];
      const U2 = Array.from({ length: n + 1 }, (_, i) =>
        i <= m ? loop[i][1] : loop[m][1] + (rest * (i - m)) / (n - m),
      );
      const pace = (s: number) => sgn / (tile[1] * clamp((TAU * L.at(s).r) / (K * tile[0]), 0.35, 3));
      const v1 =
        loop.slice(0, m + 1).reduce((s, o, i) => s + o[2] + pace(s1) * (s1 - along[i]), 0) / (m + 1);
      const v0 = loop.map((o, i) => (i <= m ? o[2] : v1 - pace(s1) * (s1 - along[i])));
      // rows that start as the window and end as a ring square to the limb
      const mean = along.reduce((a, b) => a + b, 0) / n,
        q = clamp(Math.round((s1 - mean) / ((1.6 * TAU * w.rc) / n)), 2, 5);
      const fs = need(frames(L, steps(w.sc, s1, 0.1), f0.u).at(-1), 'last child frame');
      let before = loop.map((o, i) => [o[0], U2[i], v0[i]]),
        ring: Numbers = [];
      for (let j = 1; j <= q; j++) {
        const t = j / q,
          e = t * t * (3 - 2 * t);
        const now = P.map((_, i) => {
          const s = lerp(along[i], s1, t),
            a = lerp(psi[i], turn + (TAU * i) / n, e),
            c = L.at(s),
            f = lerp3(f0, fs, t);
          return [
            put(add(add(c.p, f.u, c.r * Math.cos(a)), f.v, c.r * Math.sin(a)), id, s),
            U2[i],
            lerp(v0[i], v1, t),
          ];
        });
        for (let i = 0; i < n; i++) {
          const k = (i + 1) % n,
            a = before[i],
            b = before[k],
            c = now[k],
            d = now[i];
          const end = (o: Point) => (k ? o : [o[0], U2[n], o[2]]);
          quad(a, end(b), end(c), d);
        }
        before = now;
        ring = now.map((o) => o[0]);
      }
      c.seat = { s1, ring, loop, U: U2, v1, sign: sgn, turn, u: fs.u };
    }
  });

  // --- round every fork: even out the net and pull it onto the blended form
  const near = V.map(() => new Set<number>());
  for (const f of faces)
    for (let i = 0; i < f.length; i++) {
      const a = f[i][0],
        b = f[(i + 1) % f.length][0];
      near[a].add(b);
      near[b].add(a);
    }
  const w = new Float32Array(V.length),
    nb = near.map((s) => [...s]);
  let wave = loops.flat();
  for (const i of wave) w[i] = 1;
  for (const k of [1, 1, 1, 0.6, 0.3]) {
    const next = [];
    for (const i of wave)
      for (const o of nb[i])
        if (!w[o]) {
          w[o] = k;
          next.push(o);
        }
    wave = next;
  }
  const inSkin = limbs.map((_l, i) => nets[i] !== undefined),
    kin = limbs.map((l, i) =>
      limbs.flatMap((o, k) =>
        inSkin[k] &&
        (k === i || k === l.parent || o.parent === i || (o.parent === l.parent && l.parent >= 0))
          ? [k]
          : [],
      ),
    );
  const hint = new Map<number, number>();
  const field = (p: Point, i: number) => {
    let d = Infinity,
      g = [0, 1, 0],
      rOf = 1;
    for (const k of kin[own[i].limb]) {
      const id = i * limbs.length + k,
        n = nearBy(limbs[k].line, p, hint.get(id));
      hint.set(id, n.i);
      const e = n.d - n.r,
        dir =
          n.d > 1e-9 ? [(p[0] - n.c[0]) / n.d, (p[1] - n.c[1]) / n.d, (p[2] - n.c[2]) / n.d] : [0, 1, 0];
      if (d === Infinity) {
        d = e;
        g = dir;
        rOf = n.r;
        continue;
      }
      const soft = Math.min(flow, 1.1 * Math.min(rOf, n.r)),
        h = Math.max(soft - Math.abs(d - e), 0) / soft,
        a = h / 2;
      if (e < d) {
        g = add(
          dir.map((v) => v * (1 - a)),
          g,
          a,
        );
        rOf = n.r;
      } else
        g = add(
          g.map((v) => v * (1 - a)),
          dir,
          a,
        );
      d = Math.min(d, e) - (h * h * soft) / 4;
    }
    return { d, g };
  };
  const live: Numbers = [];
  w.forEach((v, i) => {
    if (v) live.push(i);
  });
  for (let pass = 0; pass < rounds; pass++) {
    const moved = live.map((i) => {
      const p = V[i],
        m = [0, 0, 0];
      for (const o of nb[i]) {
        m[0] += V[o][0];
        m[1] += V[o][1];
        m[2] += V[o][2];
      }
      const k = 0.55 * w[i];
      return p.map((v, q) => v + (m[q] / nb[i].length - v) * k);
    });
    live.forEach((i, j) => {
      let p = moved[j];
      for (let t = 0; t < 2; t++) {
        const { d, g } = field(p, i);
        p = add(p, g, -d / Math.max(0.25, dot(g, g)));
      }
      V[i] = p;
    });
  }
  facts.relaxed = live.length;
  return finish(V, own, faces, limbs, {
    rough,
    facts,
    left: limbs.map((_, i) => i).filter((i) => !inSkin[i]),
  });

  /** A limb that broke off: long splinters round a hollow of bare wood. */
  function snap(
    l: Limb,
    me: number,
    net: Net,
    corner: (j: number, i: number) => Point,
    q: ReturnType<Line['at']>,
    t: Point,
  ) {
    const some = random(me + 3),
      last = net.S.length - 1,
      n = net.cols[last],
      f = frames(net.line, [l.line.long], undefined)[0];
    let ring = Array.from({ length: n }, (_, i) => corner(last, i));
    for (const [size, far, wild] of [
      [0.97, 0.9, 1.3],
      [0.66, 0.35, 0.9],
      [0.3, -0.3, 0.5],
    ]) {
      const next = ring.map((c, i) => {
        const p = V[ring[i][0]],
          flat = add(p, t, -dot(sub(p, q.p), t)),
          o = sub(flat, q.p),
          k = (size * q.r) / (len(o) || 1);
        return [
          put(add(add(q.p, o, k), t, q.r * (far * (0.3 + some(0, wild)))), me, l.line.long + 0.01),
          c[1],
          c[2] + 0.04,
        ];
      });
      for (let i = 0; i < n; i++) quad(ring[i], ring[(i + 1) % n], next[(i + 1) % n], next[i]);
      ring = next;
    }
    const c = put(add(q.p, t, -0.3 * q.r), me, l.line.long + 0.01);
    for (let i = 0; i < n; i++)
      faces.push([ring[i], ring[(i + 1) % n], [c, ring[i][1], ring[i][2] + 0.03]]);
    void f;
  }
}
const lerp3 = (a: Frame, b: Frame, t: number) => {
  const u = unit(
      add(
        a.u.map((v) => v * (1 - t)),
        b.u,
        t,
      ),
    ),
    w = unit(
      add(
        a.t.map((v) => v * (1 - t)),
        b.t,
        t,
      ),
    ),
    x = square(u, w);
  return { u: x, v: cross(w, x) };
};
const apart = (a: number, b: number) => {
  const d = Math.abs(a - b) % TAU;
  return d > Math.PI ? TAU - d : d;
};
const steps = (a: number, b: number, every: number) => {
  const n = Math.max(1, Math.ceil(Math.abs(b - a) / every));
  return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
};
/** Where a limb comes out of the one that carries it: the place on its surface, how thick it is there, and how long a window it needs. */
function windowOf(carrier: Line, line: Line) {
  for (let s = 0; s < line.long * 0.6; s += 0.01) {
    const q = line.at(s),
      n = carrier.nearest(q.p[0], q.p[1], q.p[2]);
    if (n.d < n.r) continue;
    const a = line.way(s),
      b = carrier.way(n.s),
      toward = dot(a, b),
      rc = q.r;
    return {
      s: n.s,
      sc: s,
      p: q.p,
      rc,
      toward,
      half: (1.2 * rc) / Math.max(0.5, Math.sqrt(1 - toward * toward)),
    };
  }
  return null;
}
/** The nearest place on a line, looked for only round where it was last time. */
function nearBy(line: Line, p: Point, hint?: number) {
  const { rows } = line,
    n = rows.length - 1,
    lo = hint === undefined ? 1 : Math.max(1, hint - 4),
    hi = hint === undefined ? n : Math.min(n, hint + 4);
  let best = Infinity,
    out: { i: number; c: number[]; r: number } | undefined;
  for (let i = lo; i <= hi; i++) {
    const a = rows[i - 1],
      b = rows[i],
      dx = b[0] - a[0],
      dy = b[1] - a[1],
      dz = b[2] - a[2],
      x = p[0] - a[0],
      y = p[1] - a[1],
      z = p[2] - a[2];
    const t = clamp(
      (x * dx + y * dy + z * dz) / (dx * dx + dy * dy + dz * dz || 1),
      i === 1 ? -3 : 0,
      1,
    );
    const d = (x - dx * t) ** 2 + (y - dy * t) ** 2 + (z - dz * t) ** 2;
    if (d < best) {
      best = d;
      out = { i, c: [a[0] + dx * t, a[1] + dy * t, a[2] + dz * t], r: lerp(a[3], b[3], clamp(t, 0, 1)) };
    }
  }
  if (!out) throw Error('No segment near a fork.');
  return { ...out, d: Math.sqrt(best) };
}
/** Corners -> points, one for every place and picture place, with smooth normals and some natural unevenness. */
function finish(
  V: Point[],
  own: Owner[],
  faces: Face[],
  limbs: Limb[],
  { rough, facts, left }: { rough: number; facts: Stats; left: Numbers },
) {
  const tri: Face[] = [],
    flat = (f: Face) => {
      if (f.length === 3) tri.push(f);
      else {
        const [a, b, c, d] = f;
        // Resolve equal diagonals at the precision of the vertex buffer before accumulating normals.
        if (Math.fround(len(sub(V[a[0]], V[c[0]]))) <= Math.fround(len(sub(V[b[0]], V[d[0]]))))
          tri.push([a, b, c], [a, c, d]);
        else tri.push([a, b, d], [b, c, d]);
      }
    };
  faces.forEach(flat);
  const normals = () => {
    const N = V.map(() => [0, 0, 0]);
    for (const t of tri) {
      const [a, b, c] = t.map((o) => V[o[0]]),
        n = cross(sub(b, a), sub(c, a));
      for (const o of t) {
        const m = N[o[0]];
        m[0] += n[0];
        m[1] += n[1];
        m[2] += n[2];
      }
    }
    return N.map(unit);
  };
  const N0 = normals();
  if (rough)
    V.forEach((p, i) => {
      const r = limbs[own[i].limb].line.at(own[i].s).r,
        k = 0.9 / Math.max(r, 0.08),
        b = noise3(p[0] * k + 50, p[1] * k * 0.45 + 50, p[2] * k + 50) - 0.5,
        c = noise3(p[0] * k * 2.7 + 9, p[1] * k * 1.1 + 9, p[2] * k * 2.7 + 9) - 0.5;
      V[i] = add(p, N0[i], r * rough * 2 * (b + 0.45 * c));
    });
  const N = normals(),
    id = new Map<string, number>(),
    out: Record<'positions' | 'normals' | 'uvs' | 'indices' | 'limb' | 's' | 'point', Numbers> = {
      positions: [],
      normals: [],
      uvs: [],
      indices: [],
      limb: [],
      s: [],
      point: [],
    };
  for (const t of tri)
    for (const [v, u, w] of t) {
      const key = `${v},${Math.round(u * 1e5)},${Math.round(w * 1e5)}`;
      if (!id.has(key)) {
        id.set(key, out.point.length);
        out.positions.push(...V[v]);
        out.normals.push(...N[v]);
        out.uvs.push(u, w);
        out.limb.push(own[v].limb);
        out.s.push(own[v].s);
        out.point.push(v);
      }
      out.indices.push(need(id.get(key), 'fork vertex'));
    }
  // is it one closed skin?
  const edges = new Map<string, number>();
  for (const t of tri)
    for (let i = 0; i < 3; i++) {
      const a = t[i][0],
        b = t[(i + 1) % 3][0],
        k = a < b ? `${a},${b}` : `${b},${a}`;
      edges.set(k, (edges.get(k) ?? 0) + (a < b ? 1 : -1) + 10);
    }
  facts.edges = edges.size;
  facts.openEdges = [...edges.values()].filter((v) => v !== 20).length;
  facts.triangles = tri.length;
  facts.points = V.length;
  return { ...out, facts, left, edges };
}
