// Limbs that are there -> twigs that fill a crown. Each twig end is joined to what stands already where that costs least:
// the way there, a sharp turn, and a long road back to the ground all cost. Thickness is added up from the ends to the trunk.
import { add, clamp, Line, len, mul, random, smooth, sub, unit } from './curve.js';

/** Loose strands -> limbs that know what they stand on. One that starts at the very end of another and is the thickest there goes on as the same limb. */

import { Box3, Vector3 } from 'three';
import { Place } from './cover.js';
import type { Field, strand } from './field.js';
export interface Support {
  line: Line;
  broken: boolean;
}
export interface Limb {
  line: Line;
  parent: number;
  s0: number;
  broken?: boolean;
  of?: number;
  bough?: number | undefined;
  boughFrom: number;
  gone?: boolean;
  grown?: boolean;
}
interface Junction {
  p: number[];
  way: number[];
  from: number;
  kids: number[];
  s: number;
  r: number;
  far: number;
  area: number;
  open?: boolean;
  limb?: number;
}
type Crown = ((x: number, y: number, z: number) => number) & { box: { min: number[]; max: number[] } };
export function join(strands: Support[], say = (n: number) => n.toFixed(2)) {
  const limbs: Limb[] = [];
  strands.forEach((f, k) => {
    const p = f.line.rows[0];
    let best: { d: number; r: number; s: number; i: number } | undefined;
    for (const [i, l] of limbs.entries()) {
      const n = l.line.nearest(p[0], p[1], p[2]);
      if (!best || n.d - n.r < best.d - best.r) best = { ...n, i };
    }
    if (best && best.d > best.r * 1.1)
      throw new Error(
        `strand ${k + 1} starts ${say(best.d - best.r)} m off every strand before it. Start it on one of them: trunk.along(0.8)`,
      );
    limbs.push({
      line: f.line,
      parent: best ? best.i : -1,
      s0: best ? best.s : 0,
      broken: f.broken,
      of: k,
      bough: best ? (limbs[best.i].bough ?? k) : undefined,
      boughFrom: 0,
    });
  });
  for (let i = 0; i < limbs.length; i++) {
    const l = limbs[i],
      end = l.line.long - 0.8 * l.line.rows[l.line.rows.length - 1][3];
    const on = limbs
      .filter((c) => c.parent === i && c.s0 > end && !c.broken && !c.gone)
      .sort((a, b) => b.line.rows[0][3] - a.line.rows[0][3])[0];
    if (!on || l.broken) continue;
    const k = limbs.indexOf(on),
      cut = l.line.long;
    // drop the last of one and the first of the other, so that the two run into each other without a kink
    const head = l.line.rows.slice(0, -1),
      tail = on.line.rows.slice(1).filter((r) => len(sub(r, head[head.length - 1])) > 0.05);
    l.line = new Line(even([...head, ...tail]));
    l.boughFrom = l.parent < 0 ? cut : l.boughFrom;
    if (l.parent < 0) l.bough = on.of;
    on.gone = true;
    for (const c of limbs)
      if (c.parent === k) {
        c.parent = i;
        c.s0 = l.line.nearest(c.line.rows[0][0], c.line.rows[0][1], c.line.rows[0][2]).s;
      }
  }
  const keep = limbs.filter((l) => !l.gone);
  for (const l of keep) l.parent = l.parent < 0 ? -1 : keep.indexOf(limbs[l.parent]);
  return keep;
}
/** Three light rounds of smoothing over place and thickness. */
const even = (rows: number[][]) => {
  for (let pass = 0; pass < 3; pass++)
    rows = rows.map((r, i) =>
      i && i < rows.length - 1 ? r.map((v, k) => 0.5 * v + 0.25 * (rows[i - 1][k] + rows[i + 1][k])) : r,
    );
  return rows;
};

/** limbs from join(). Returns all limbs, the old ones longer where a branch goes on from their end, and the places for leaves. */
export function grow(
  limbs: Limb[],
  crown: Crown,
  { apart = 0.5, deep = 1.5, seed = 1, home = 0.12, tip = 0.005 } = {},
) {
  const some = random(seed * 17 + 5);
  // 1. places that want leaves: most of them in the outer part of the crown, fewer on its underside
  const wants: number[][] = [],
    e = 0.05,
    size = sub(crown.box.max, crown.box.min);
  const level = []; // first a few far apart, which become the heavy side limbs, then more between them, then all
  for (const gap of [apart * 3.2, apart * 1.8, apart]) {
    const cell = new Map<string, number[][]>();
    for (const p of wants) {
      const k = p.map((v) => Math.floor(v / gap)).join();
      if (!cell.has(k)) cell.set(k, []);
      cell.get(k)?.push(p);
    }
    const tries = Math.round((12 * size[0] * size[1] * size[2]) / gap ** 3);
    if (!(apart > 0 && deep > 0 && Number.isFinite(tries) && tries <= 2000000))
      throw Error('Choose a larger distance apart for this volume.');
    for (let i = 0; i < tries; i++) {
      const p = crown.box.min.map((v, k) => v + size[k] * some());
      const d = -crown(p[0], p[1], p[2]);
      if (d < 0.02 || some() > (d < deep ? 1 : 0.1)) continue;
      const up = (crown(p[0], p[1] + e, p[2]) - crown(p[0], p[1] - e, p[2])) / (2 * e);
      if (up < -0.45 && some() > 0.5) continue;
      const [a, b, c] = p.map((v) => Math.floor(v / gap));
      let free = true;
      for (let x = a - 1; x <= a + 1 && free; x++)
        for (let y = b - 1; y <= b + 1 && free; y++)
          for (let z = c - 1; z <= c + 1 && free; z++)
            for (const q of cell.get(`${x},${y},${z}`) ?? [])
              if (len(sub(p, q)) < gap) {
                free = false;
                break;
              }
      if (!free) continue;
      const k = `${a},${b},${c}`;
      if (!cell.has(k)) cell.set(k, []);
      cell.get(k)?.push(p);
      if (wants.length >= 10000) throw Error('Space the tips farther apart.');
      wants.push(p);
    }
    level.push(wants.length);
  }
  // 2. the limbs as nodes; only what stands in or close to the crown may branch
  const N: Junction[] = [],
    starts: number[][] = [];
  const node = (p: number[], from: number, more: Pick<Junction, 'way' | 'far'> & Partial<Junction>) =>
    N.push({ p, from, kids: [], s: 0, r: 0, area: 0, ...more }) - 1;
  limbs.forEach((l, k) => {
    const from =
      l.parent < 0
        ? -1
        : starts[l.parent].reduce((m, i) => (Math.abs(N[i].s - l.s0) < Math.abs(N[m].s - l.s0) ? i : m));
    const list: number[] = [],
      n = Math.max(2, Math.round(l.line.long / 0.3));
    for (let j = 0; j <= n; j++) {
      const s = (l.line.long * j) / n,
        q = l.line.at(s);
      const id = node(q.p, j ? list[list.length - 1] : from, {
        limb: k,
        s,
        r: q.r,
        way: l.line.way(s),
        far: (from < 0 ? 0 : N[from].far) + s,
      });
      N[id].open =
        !l.broken &&
        (j === n ||
          (crown(q.p[0], q.p[1], q.p[2]) < 0.4 && s - l.boughFrom > (l.line.long - l.boughFrom) * 0.22));
      if (N[id].from >= 0) N[N[id].from].kids.push(id);
      list.push(id);
    }
    starts.push(list);
  });
  const first = N.length;
  // 3. join the places one by one, always the cheapest next
  const cost = new Float64Array(wants.length).fill(Infinity),
    to = new Int32Array(wants.length).fill(-1),
    done = new Uint8Array(wants.length);
  const look = (id: number) => {
    const n = N[id],
      [x, y, z] = n.p,
      [a, b, c] = n.way,
      far = home * n.far;
    for (let i = 0; i < wants.length; i++) {
      if (done[i]) continue;
      const w = wants[i],
        dx = w[0] - x,
        dy = w[1] - y,
        dz = w[2] - z,
        d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const turn = 1 - (dx * a + dy * b + dz * c) / (d || 1); // 0 straight on, 1 square, 2 back
      const v = d * (1 + 1.1 * turn * turn) + far;
      if (v < cost[i]) {
        cost[i] = v;
        to[i] = id;
      }
    }
  };
  N.forEach((n, i) => {
    if (n.open) look(i);
  });
  for (let k = 0; k < wants.length; k++) {
    let b = -1;
    const upTo = level.find((n) => n > k) ?? wants.length;
    for (let i = 0; i < upTo; i++) if (!done[i] && (b < 0 || cost[i] < cost[b])) b = i;
    if (to[b] < 0) break;
    done[b] = 1;
    const from = to[b],
      q = sub(wants[b], N[from].p);
    const n = Math.max(1, Math.round(len(q) / (apart * 1.5))); // a long way is walked in steps, so that it can bend and fork on the road
    let at = from;
    for (let j = 1; j <= n; j++) {
      const p = add(N[from].p, q, j / n),
        went = unit(sub(p, N[at].p));
      const id = node(p, at, {
        way: unit(add(mul(N[at].way, 0.3), went, 0.7)),
        far: N[at].far + len(q) / n,
      });
      N[at].kids.push(id);
      at = id;
      look(id);
    }
  }
  // 4. soften the zigzag a little
  for (let pass = 0; pass < 2; pass++)
    for (let i = first; i < N.length; i++) {
      const n = N[i];
      if (!n.kids.length) continue;
      const m = mul(
        n.kids.reduce((a, k) => add(a, N[k].p), [0, 0, 0]),
        1 / n.kids.length,
      );
      n.p = n.p.map((v, k) => 0.5 * v + 0.25 * N[n.from].p[k] + 0.25 * m[k]);
    }
  // 5. thickness: areas add up at every fork, and no branch is thicker than three quarters of what it leaves
  for (let i = N.length - 1; i >= first; i--)
    N[i].area = (N[i].kids.reduce((a, k) => a + N[k].area, 0) || tip ** 1.9) + 4e-6;
  for (let i = first; i < N.length; i++)
    N[i].r = Math.min(N[i].area ** (1 / 1.9), N[N[i].from].r * (N[i].from < first ? 0.72 : 0.97));
  // 6. nodes -> limbs: at a fork the thickest goes on, the others start a limb of their own
  const out = limbs.map((l) => ({ ...l })),
    tips: { limb: number; s: number; end: boolean; r: number }[] = [];
  const heavy = (n: Junction) => n.kids.filter((k) => k >= first).sort((a, b) => N[b].r - N[a].r);
  const follow = (id: number) => {
    const ids = [id];
    while (heavy(N[ids[ids.length - 1]]).length) ids.push(heavy(N[ids[ids.length - 1]])[0]);
    return ids;
  };
  const leave = (ids: number[], me: number, line: Line, bough: number | undefined) =>
    ids.forEach((k) => {
      const n = N[k],
        s = line.nearest(n.p[0], n.p[1], n.p[2]).s;
      for (const o of heavy(n).slice(1)) start(o, me, s, line, bough);
      if (n.r < 0.013) tips.push({ limb: me, s, end: !n.kids.length, r: n.r });
    });
  const lift = (places: number[][]) => {
    places[places.length - 1][1] += 0.08;
    return places;
  }; // ends look for the light
  const start = (id: number, parent: number, s0: number, on: Line, bough: number | undefined) => {
    const ids = follow(id),
      root = on.at(s0),
      r = N[id].r;
    const places = lift([[...root.p, r * 1.1], ...ids.map((k) => [...N[k].p, N[k].r])]);
    const before = add(root.p, on.way(s0), -0.6 * len(sub(N[id].p, root.p)));
    const line = smooth(places, { every: clamp(r * 3, 0.05, 0.16), before });
    const me = out.push({ line, parent, s0, grown: true, bough, boughFrom: 0 }) - 1;
    leave(ids, me, line, bough);
  };
  limbs.forEach((l, k) => {
    const last = starts[k][starts[k].length - 1],
      on = heavy(N[last])[0];
    if (on !== undefined) {
      const ids = follow(on),
        was = l.line.rows;
      const more = smooth(lift([was[was.length - 1], ...ids.map((i) => [...N[i].p, N[i].r])]), {
        every: 0.1,
        before: was.at(-2),
      }).rows.slice(1);
      out[k].line = new Line(even([...was, ...more]));
      leave(ids, k, out[k].line, l.bough);
    }
    for (const i of starts[k])
      for (const o of heavy(N[i]).slice(i === last ? 1 : 0)) start(o, k, N[i].s, out[k].line, l.bough);
  });
  return { limbs: out, tips, wants: wants.length, nodes: N.length };
}

export function branch(
  strands: ReturnType<typeof strand>[],
  {
    fill,
    apart = 0.5,
    deep = 1.5,
    seed = 1,
  }: { fill: Field; apart?: number; deep?: number; seed?: number },
) {
  if (!strands.length || !fill?.form) throw Error('Give branch a strand and a form to fill.');
  const crown = Object.assign((x: number, y: number, z: number) => -fill.sample(x, y, z), {
    box: { min: fill.bounds.min.toArray(), max: fill.bounds.max.toArray() },
  });
  const { limbs, tips } = grow(join(strands), crown, { apart, deep, seed });
  const bounds = new Box3();
  for (const l of limbs)
    for (const [x, y, z, r] of l.line.rows) {
      bounds.expandByPoint(new Vector3(x - r, y - r, z - r));
      bounds.expandByPoint(new Vector3(x + r, y + r, z + r));
    }
  return {
    form: true as const,
    bounds,
    wood: { limbs, stem: strands[0].line.long, flow: 0.25 },
    tips: tips.map((t) => {
      const l = limbs[t.limb],
        q = l.line.at(t.s);
      return Object.assign(
        new Place(new Vector3().fromArray(q.p), new Vector3().fromArray(l.line.way(t.s))),
        { ...t, crown: fill, bough: l.bough },
      );
    }),
    sample(x: number, y: number, z: number) {
      let d = -Infinity;
      for (const l of limbs) {
        const n = l.line.nearest(x, y, z);
        d = Math.max(d, n.r - n.d);
      }
      return d;
    },
  };
}
