// node engine/run-whole.mjs <stage ...>: skin, shapes, flat, bake, file of a whole body that is the same on both sides. One half is meshed, laid flat and painted; the other half is its mirror.
import { readFileSync, writeFileSync } from 'node:fs';
import v8 from 'node:v8';
import '../../../look/page.mjs';
import { ask, bake, pack } from './bake.mjs';
import { apply, Bone, cross, dot, everything, pose, STILL, unit } from './base.mjs';
import { halves } from './flat.mjs';
import { slope3 } from './forms.mjs';
import { heatWeights } from './heat.mjs';
import { even, facts, levelSet, quick, sizeBy } from './mesh.mjs';
import { flip } from './mirror.mjs';
import { inHand, press } from './press.mjs';
import {
  back,
  bend,
  letGo,
  normals,
  rig,
  rings,
  shape,
  share,
  stand,
  turnNormals,
  welded,
} from './rig.mjs';
import { Skin } from './skin.mjs';
import { tangents } from './tangent.mjs';
import { lay, raise, Sheet } from './wrap.mjs';

const NAME = process.env.SHOW ?? 'bare',
  { show } = await import(`../knight/${NAME}.js`);
const at = (name) => new URL(`../out/${NAME}-${name}`, import.meta.url),
  keep = (name, v) => {
    writeFileSync(at(`${name}.bin`), v8.serialize(v));
    return v;
  };
export const kept = (name) => v8.deserialize(readFileSync(at(`${name}.bin`)));
const t0 = performance.now(),
  note = (stage, o) =>
    console.log(`${((performance.now() - t0) / 1000).toFixed(1)} s`, stage, JSON.stringify(o));
export const program = show(),
  things = everything(program),
  bones = things.filter((t) => t instanceof Bone),
  rigged = rig(bones),
  skinned = things.find((t) => t instanceof Skin),
  flesh = skinned.form,
  sheets = things.filter((t) => t instanceof Sheet);
export const quick2 = (f, cell = 0.004) => {
  const g = quick(f, { min: f.box.min.map((v) => v - 0.03), max: f.box.max.map((v) => v + 0.03) }, cell);
  g.box = f.box;
  return g;
};
const over = (A) => {
    const o = A.slice();
    for (let i = 0; i < o.length; i += 3) o[i] = -o[i];
    return o;
  },
  tri = (a, lo, mid, hi) =>
    Math.max(0, a <= mid ? (a - lo) / (mid - lo) : hi ? (hi - a) / (hi - mid) : 1);
const below = (b) => [b, ...b.children.flatMap(below)],
  isTwin = (b) => b.called?.startsWith('right ');
/** A joint seen in the mirror. */
export const twinJoint = rigged.joints.map((j, i) =>
  j.bone.twin ? rigged.main.get(j.bone.twin) + i - rigged.main.get(j.bone) : i,
);
// ------------------------------------------------ the clip, and the bent shapes that its poses need
export const clip = program.clips[0],
  values = (moves) => new Map(moves.map(({ move, degrees }) => [move, degrees]));
export function when(t) {
  const R = clip.rows;
  let i = 0;
  while (i < R.length - 2 && t > R[i + 1][0]) i++;
  const [a, b] = [R[i], R[i + 1]],
    k = Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0]))),
    e = k * k * (3 - 2 * k),
    A = values(a.slice(1)),
    B = values(b.slice(1)),
    v = new Map();
  for (const m of new Set([...A.keys(), ...B.keys()]))
    v.set(m, (A.get(m) ?? 0) * (1 - e) + (B.get(m) ?? 0) * e);
  return v;
}
const twinMove = (m) =>
  m.bone.turn === m ? m.bone.twin.turn : m.bone.twin.moves[m.bone.moves.indexOf(m)];
function findTargets() {
  const most = new Map(),
    list = [],
    hands = bones.filter((b) => b.children.length > 2 && !isTwin(b) && b.twin),
    fingers = new Set(hands.flatMap((h) => h.children.flatMap(below)));
  const tell = (m, d) => {
    const [lo, hi] = most.get(m) ?? [0, 0];
    most.set(m, [Math.min(lo, d), Math.max(hi, d)]);
  };
  for (const r of clip.rows)
    for (const { move, degrees } of r.slice(1)) tell(isTwin(move.bone) ? twinMove(move) : move, degrees);
  for (const [m, [lo, hi]] of most) {
    if (m.kind !== 'bend' || m.plain || fingers.has(m.bone)) continue;
    for (const d of [lo, hi])
      if (Math.abs(d) > 50) {
        const steps = Math.abs(d) > 100 ? [d / 2, d] : [d];
        steps.forEach((s, i) => {
          list.push({
            name: `${m.bone.called} ${Math.round(s)}`.replaceAll(' ', '_'),
            moves: [{ move: m, degrees: s }],
            by: (v) => {
              const a = (v.get(m) ?? 0) / s;
              return steps.length === 1
                ? Math.min(1.15, Math.max(0, a))
                : i
                  ? tri(a, 0.5, 1)
                  : tri(a, 0, 1, 2);
            },
            root: m.bone,
          });
        });
      }
  }
  for (const h of hands) {
    const row = clip.rows
      .map((r) => r.slice(1).filter((x) => fingers.has(x.move.bone)))
      .sort((a, b) => b.length - a.length)[0];
    if (row.length)
      list.push({
        name: 'fist',
        moves: row,
        hand: h,
        by: (v) => row.reduce((s, m) => s + (v.get(m.move) ?? 0) / m.degrees / row.length, 0),
      });
  }
  const used = (t, other) =>
    clip.rows.some((r) =>
      t.moves.some(({ move }) => r.slice(1).some((x) => x.move === (other ? twinMove(move) : move))),
    );
  return list.flatMap((t) => [
    ...(used(t, false) ? [{ ...t, of: t.name }] : []),
    ...(t.moves[0].move.bone.twin && used(t, true)
      ? [
          {
            ...t,
            name: `right_${t.name}`,
            of: t.name,
            twin: true,
            by: (v) =>
              t.by(
                new Map(
                  [...v]
                    .filter(([m]) => m.bone.twin && isTwin(m.bone))
                    .map(([m, d]) => [twinMove(m), d]),
                ),
              ),
          },
        ]
      : []),
  ]);
}
export const targets = findTargets();
export const shaped = (P, deltas, v) => {
  const Q = Float64Array.from(P);
  for (const t of targets) {
    const k = t.by(v),
      d = deltas?.[t.name]?.P;
    if (k && d) for (let i = 0; i < Q.length; i++) Q[i] += k * d[i];
  }
  return Q;
};
/** Both halves from one: points on the middle line are shared. */
function both({ P, I }) {
  const n = P.length / 3,
    twin = new Int32Array(n),
    Q = Array.from(P);
  let c = n;
  for (let i = 0; i < n; i++) {
    if (P[i * 3] === 0) twin[i] = i;
    else {
      twin[i] = c++;
      Q.push(-P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
    }
  }
  const J = Array.from(I);
  for (let t = 0; t < I.length; t += 3) J.push(twin[I[t]], twin[I[t + 2]], twin[I[t + 1]]);
  const all = new Int32Array(c);
  twin.forEach((m, i) => {
    all[i] = m;
    all[m] = i;
  });
  return { P: Float64Array.from(Q), I: Int32Array.from(J), twin: all, n };
}
/** An edge inside the half with both its ends on the middle line would belong to four triangles in the whole: it gets a point of its own beside the line. */
function unchord({ P, I }) {
  const n = P.length / 3,
    edge = new Map(),
    Q = Array.from(P),
    J = Array.from(I);
  for (let t = 0; t < I.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = I[t + k],
        b = I[t + ((k + 1) % 3)];
      if (P[a * 3] === 0 && P[b * 3] === 0) {
        const e = a < b ? a * n + b : b * n + a;
        edge.set(e, [...(edge.get(e) ?? []), t]);
      }
    }
  for (const [e, at] of edge)
    if (at.length === 2) {
      const a = Math.floor(e / n),
        b = e % n,
        m = Q.length / 3;
      Q.push(0.0009, (P[a * 3 + 1] + P[b * 3 + 1]) / 2, (P[a * 3 + 2] + P[b * 3 + 2]) / 2);
      for (const t of at) {
        const k = [0, 1, 2].find((k) => J[t + k] !== a && J[t + k] !== b),
          [o, p, q] = [J[t + k], J[t + ((k + 1) % 3)], J[t + ((k + 2) % 3)]];
        J.splice(t, 3, o, p, m);
        J.push(o, m, q);
      }
    }
  return { P: Float64Array.from(Q), I: Int32Array.from(J) };
}
export const stages = {
  async skin() {
    const thick = (p) => {
      let best = 1e9,
        r = 0.01;
      for (const l of flesh.limbs) {
        const d = l.b.map((n, i) => n - l.a[i]),
          q = p.map((n, i) => n - l.a[i]),
          k = Math.min(1, Math.max(0, dot(q, d) / (dot(d, d) || 1))),
          R = l.ra + (l.rb - l.ra) * k,
          e = Math.hypot(...q.map((n, i) => n - d[i] * k)) - R;
        if (e < best) {
          best = e;
          r = R;
        }
      }
      return r;
    };
    const left = bones.filter((b) => b.parent && !isTwin(b) && b.twin),
      size = sizeBy(
        flesh,
        left.map((b) => ({ at: b.a, r: Math.min(0.06, Math.max(thick(b.a), 0.006)), finer: 0.7 })),
        { round: 15, least: 0.003, most: 0.0138 },
      );
    const raw = levelSet(flesh, 0.004, true);
    note('level set', facts(raw.P, raw.I));
    const h = unchord(even(raw, raw.f, size, { half: true, rounds: 6 })),
      m = both(h);
    note('even', facts(m.P, m.I));
    keep('half', h);
    keep('mesh', m);
    await stages.weights();
  },
  async weights() {
    const h = kept('half'),
      m = kept('mesh'),
      n = h.P.length / 3,
      lines = bones.flatMap((b, k) =>
        isTwin(b) ? [] : [{ from: b.a, to: b.b, k }, ...(b.flesh ?? []).map((l) => ({ ...l, k }))],
      ),
      { W: each } = heatWeights(h.P, h.I, lines),
      W = bones.map(() => new Float64Array(n));
    each.forEach((w, i) => {
      const b = bones[lines[i].k],
        o = b.twin && bones.indexOf(b.twin);
      for (let p = 0; p < n; p++) {
        const v = Math.max(0, w[p]),
          s = o === undefined ? 1 : step(-0.03, 0.03, h.P[p * 3]);
        W[lines[i].k][p] += v * s;
        if (o !== undefined) W[o][p] += v * (1 - s);
      }
    });
    const { J, V, keep: k } = share(h.P, W, rigged),
      N = m.P.length / 3,
      full = { J: new Uint16Array(N * k), V: new Float32Array(N * k), keep: k };
    for (let i = 0; i < n; i++)
      for (const [o, t] of [
        [i, false],
        [m.twin[i], true],
      ])
        if (!t || o !== i)
          for (let q = 0; q < k; q++) {
            full.J[o * k + q] = t ? twinJoint[J[i * k + q]] : J[i * k + q];
            full.V[o * k + q] = V[i * k + q];
          }
    note('weights', { joints: rigged.joints.length, points: N });
    keep('weights', { ...full, bone: W });
  },
  async shapes() {
    const { P, I, twin } = kept('mesh'),
      W = kept('weights'),
      near = rings(I, P.length / 3),
      N = normals(P, I),
      out = {},
      only = process.env.ONLY?.split(',');
    if (only) Object.assign(out, kept('shapes'));
    for (const t of targets.filter((t) => !t.twin || !targets.some((o) => !o.twin && o.of === t.of))) {
      if (only && !only.some((o) => t.of.startsWith(o))) continue;
      let from, s, q, M, posed, apart, forms;
      for (const part of t.root ? [1] : [0.25, 0.5, 0.75, 1]) {
        q = pose(t.moves.map((m) => ({ ...m, degrees: m.degrees * part })));
        M = stand(rigged, q.value);
        posed = flesh.pose(q);
        if (t.root) {
          const down = new Set(below(t.root)),
            up = new Set(bones.filter((b) => !down.has(b)));
          apart = {
            a: quick2(posed.only(up)),
            b: quick2(posed.only(down)),
            of: (j) => {
              const J = rigged.joints[j];
              return J.name.endsWith(' half') ? 0 : down.has(J.bone) ? 1 : -1;
            },
          };
        } else {
          const fore = t.hand.parent,
            base = [fore, t.hand],
            F = t.hand.children.map((f) => ({
              set: below(f),
              form: quick2(posed.only(new Set([...base, ...below(f)]))),
            })),
            rest = quick2(posed.only(new Set([...base, ...t.hand.children]))),
            n = W.bone[0].length;
          forms = (i) => {
            if (i >= n) return rest;
            let best = 0.12,
              f = rest;
            for (const o of F) {
              let w = 0;
              for (const b of o.set) w += W.bone[bones.indexOf(b)][i];
              if (w > best) {
                best = w;
                f = o.form;
              }
            }
            return f;
          };
        }
        s = shape(P, I, W, M, quick2(posed), { near, apart, forms, from, most: t.root ? 0.05 : 0.022 });
        from = s.delta;
      }
      let d = letGo(P, I, W, M, s.delta, near);
      if (t.hand)
        d = press(
          P,
          W,
          M,
          d,
          near,
          inHand(t.hand, bones, W, (l, alone) => quick2(posed.only(new Set(l), alone))),
        ); // the closed hand: fingers and palm press flat, none goes through another
      if (t.root?.twin)
        for (let i = 0; i < d.length; i += 3) {
          const k = step(0.004, 0.05, P[i]);
          d[i] *= k;
          d[i + 1] *= k;
          d[i + 2] *= k;
        } // what one side does ends before the middle line
      out[t.of] = { P: d, N: turnNormals(P, I, N, W, M, d) };
      note('shape', {
        [t.of]: s.moved,
        mm: +(
          1000 *
          Math.max(
            ...Array.from({ length: P.length / 3 }, (_, i) =>
              Math.hypot(d[i * 3], d[i * 3 + 1], d[i * 3 + 2]),
            ),
          )
        ).toFixed(1),
      });
    }
    // the other side is the mirror of this one
    const swap = (D) => {
      const o = new Float64Array(D.length);
      for (let i = 0; i < twin.length; i++) {
        const j = twin[i];
        o[i * 3] = -D[j * 3];
        o[i * 3 + 1] = D[j * 3 + 1];
        o[i * 3 + 2] = D[j * 3 + 2];
      }
      return o;
    };
    for (const t of targets) if (t.twin) out[t.name] = { P: swap(out[t.of].P), N: swap(out[t.of].N) };
    keep('shapes', out);
  },
  async flat() {
    const { P, I } = kept('half'),
      W = kept('weights'),
      n = P.length / 3,
      main = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      let b = 0;
      W.bone.forEach((w, k) => {
        if (!isTwin(bones[k]) && w[i] > W.bone[b][i]) b = k;
      });
      main[i] = b;
    }
    const palm = bones.find((b) => b.children.length > 2 && b.twin && !isTwin(b)),
      fore = palm.parent,
      upper = fore.parent,
      collar = upper.parent,
      fingers = palm.children,
      thigh = bones.find((b) => b.called === 'thigh'),
      foot = bones.find((b) => b.called === 'foot'),
      root = (b) => {
        while (b.parent && !fingers.includes(b)) b = b.parent;
        return b;
      };
    const kind = (b) =>
        b === palm || b === fingers.at(-1)
          ? 1
          : b === upper || b === fore
            ? 0
            : below(palm).includes(b)
              ? 2 + fingers.indexOf(root(b))
              : below(foot).includes(b)
                ? 9
                : below(thigh).includes(b)
                  ? 8
                  : 7,
      regionOf = bones.map(kind);
    const ups = [
      [0, 1, 0],
      [0, 1, 0],
      ...fingers.map((b) => {
        const m = b.children[0],
          c = unit(cross(m.way, m.moves[0].about));
        return c[1] < 0 ? c.map((v) => -v) : c;
      }),
      [0, 0, 1],
      [0, 0, 1],
      [0, 1, 0],
    ];
    const region = (t) => {
      const r = [0, 1, 2].map((k) => regionOf[main[I[t * 3 + k]]]);
      return r[0] === r[1] || r[0] === r[2] ? r[0] : r[1];
    };
    const f = halves(P, I, region, ups, {
      density: [1.1, 1.8, 1.8, 1.8, 1.8, 1.8, 1.8, 0.85, 0.8, 1.1],
    });
    note('flat', f.facts);
    keep('flat', { from: f.from, I: f.I, flat: f.flat, chart: f.chart });
  },
  async bake(size = Number(process.env.SIZE ?? 1024)) {
    const h = kept('half'),
      m = kept('mesh'),
      f = kept('flat'),
      N = normals(m.P, m.I),
      pick = (A, from, k = 3) => {
        const o = new Float64Array(from.length * k);
        for (let i = 0; i < from.length; i++)
          for (let c = 0; c < k; c++) o[i * k + c] = A[from[i] * k + c];
        return o;
      },
      form = quick2(flesh);
    const pieces = [
      {
        name: 'skin',
        kind: 'skin',
        P: pick(h.P, f.from),
        N: pick(N, f.from),
        I: f.I,
        flat: f.flat,
        chart: f.chart,
        look: skinned.look,
        from: f.from,
        true: (i, j, k, u, v, out, pos, o) => {
          const x = pos[o * 3],
            y = pos[o * 3 + 1],
            z = pos[o * 3 + 2],
            g = slope3(form, x, y, z, form(x, y, z));
          out[0] = g[0];
          out[1] = g[1];
          out[2] = g[2];
        },
      },
    ];
    for (const sheet of sheets) {
      // nails
      const grid = lay(sheet, { forms: [form], sheets: [], size: 0.002, span: [0.008, 0.002] }),
        body = raise(sheet, grid, { deep: 0 }),
        joint = rigged.main.get(sheet.on),
        P = body.put(grid.X, new Float64Array(body.list.length)),
        I = body.I,
        n = P.length / 3,
        J = new Uint16Array(n * 4),
        V = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) {
        J[i * 4] = joint;
        V[i * 4] = 1;
      }
      const [a0, a1] = sheet.o.round,
        rim = (along, round) =>
          Math.max(
            0,
            Math.min(
              along,
              body.long - along,
              ((round - a0) * body.wide) / (a1 - a0),
              ((a1 - round) * body.wide) / (a1 - a0),
            ),
          );
      pieces.push({
        name: 'nail',
        kind: 'nail',
        P,
        I,
        N: welded(P, I),
        base: welded(P, I),
        W: { J, V, keep: 4 },
        along: Float64Array.from(body.list, (q) => q.along),
        round: Float64Array.from(body.list, (q) => q.round),
        across: Float64Array.from(body.list, (q) => (q.round * body.wide) / (a1 - a0)),
        flat: body.flat,
        chart: body.chart,
        long: body.long,
        wide: body.wide,
        look: sheet.look,
        from: Int32Array.from({ length: n }, (_, i) => i),
        more: 2,
        rim,
      });
    }
    pieces.forEach((p, i) => {
      p.seed = i * 7.31;
    });
    const texels = pack(pieces, size);
    for (const p of pieces) {
      const t = await tangents(p.P, p.N, p.uv, p.I),
        sub = (A, k = 3) => pick(A, t.from, k);
      Object.assign(p, {
        P: sub(p.P),
        N: sub(p.N),
        uv: Float32Array.from(sub(p.uv, 2)),
        I: t.I,
        T: t.T,
        chart: Array.from(t.from, (i) => p.chart[i]),
        from: Int32Array.from(t.from, (i) => p.from[i]),
      });
      if (p.along) {
        p.along = sub(p.along, 1);
        p.round = sub(p.round, 1);
        p.across = sub(p.across, 1);
        const B = sub(p.base);
        p.true = (i, j, k, u, v, out) => {
          for (let q = 0; q < 3; q++)
            out[q] = B[i * 3 + q] * u + B[j * 3 + q] * v + B[k * 3 + q] * (1 - u - v);
          const l = Math.hypot(...out) || 1;
          for (let q = 0; q < 3; q++) out[q] /= l;
        };
      }
    }
    const ms = {},
      maps = bake(pieces, {
        size,
        grid: Number(process.env.GRID ?? 384),
        rays: Number(process.env.RAYS ?? 24),
        log: ms,
        beside: { P: m.P, I: m.I.subarray(h.I.length) },
      });
    note('bake', { size, 'texels a metre': Math.round(texels), filled: +maps.filled.toFixed(2), ...ms });
    keep('maps', maps);
    keep(
      'pieces',
      pieces.map(({ look, rim, true: _, ...p }) => p),
    );
  },
  async file() {
    const { file } = await import('./whole-file.mjs');
    await file(`${NAME}.glb`);
  },
};
const step = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
