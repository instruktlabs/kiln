// How he stands at one moment, solved: one turn for every bone, where the hips are and how far the hands are shut.
import { about, after, at, carry, minus, onto, STILL, share, split } from './moves/turns.mjs';

const row = (q) =>
    [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ].map((e) => carry(q, e)),
  round = (o, q) => at(q, minus(o, carry(q, o)));
/** A movement as the twelve numbers that bend points, and back. */
export const twelve = (m) => {
  const [x, y, z] = row(m.q);
  return [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2], ...m.p];
};
export function four(R) {
  const [a, b, c, d, e, f, g, h, k] = R,
    t = a + e + k,
    q =
      t > 0
        ? [h - f, c - g, d - b, 1 + t]
        : a > e && a > k
          ? [1 + a - e - k, b + d, c + g, h - f]
          : e > k
            ? [b + d, 1 + e - a - k, f + h, c - g]
            : [c + g, f + h, 1 + k - a - e, d - b],
    l = Math.hypot(...q);
  return at(
    q.map((v) => v / l),
    R.slice(9, 12),
  );
}
/** The turn of a bone in two steps: its swing, and its twist if it has joints along its length. */
const two = (b, v) => {
  const q = v.turns.get(b) ?? STILL;
  return b.turn ? split(q, b.way) : { swing: q, twist: 0 };
};
/** The turn of one joint inside its parent. */
export function turnOf(j, v) {
  if (j.parent < 0) return v.root.q;
  if (j.extra && !j.moves.length) return STILL;
  const { swing, twist } = two(j.bone, v);
  if (j.moves.length === 1 && j.moves[0] === j.bone.turn) return about(j.bone.way, twist * j.share);
  return j.share === 1 ? swing : share(swing, j.share);
}
/** Where every joint goes, as movements from rest. */
export function standBy({ joints }, v) {
  const M = [];
  joints.forEach((j, i) => {
    M[i] = j.parent < 0 ? at(v.root.q, v.root.p) : onto(M[j.parent], round(j.at, turnOf(j, v)));
  });
  return M.map(twelve);
}
/** The same for places on bones: (bone, how far along it, how much of its turn) -> movement from rest. */
export function poseBy(v) {
  const known = new Map(),
    over = (b) => (b.parent ? go(b.parent, b.hangs) : undefined),
    start = (b) => {
      if (!known.has(b))
        known.set(b, b.parent ? onto(over(b), round(b.a, two(b, v).swing)) : at(v.root.q, v.root.p));
      return known.get(b);
    };
  const go = (b, s = 0) => {
    const { twist } = b.parent ? two(b, v) : { twist: 0 };
    return twist
      ? onto(start(b), round(b.a, about(b.way, twist * Math.min(1, Math.max(0, s)))))
      : start(b);
  };
  return Object.assign(
    (b, s = 0, part = 1) =>
      twelve(
        part !== 1 && b.parent ? onto(over(b), round(b.a, share(two(b, v).swing, part))) : go(b, s),
      ),
    { value: v },
  );
}
/** A stance between two others. */
export function blendStance(a, b, k) {
  const near = (p, q) => after(p, share(after([-p[0], -p[1], -p[2], p[3]], q), k)),
    turns = new Map();
  for (const bone of new Set([...a.turns.keys(), ...b.turns.keys()]))
    turns.set(bone, near(a.turns.get(bone) ?? STILL, b.turns.get(bone) ?? STILL));
  return {
    turns,
    root: at(
      near(a.root.q, b.root.q),
      a.root.p.map((v, c) => v + k * (b.root.p[c] - v)),
    ),
    shut: a.shut.map((v, c) => v + k * (b.shut[c] - v)),
    t: a.t + k * (b.t - a.t),
  };
}
/** A pose written in degrees as turns of bones. */
export function asStance(value) {
  if (value.turns) return value;
  const turns = new Map(),
    bones = new Set([...value.keys()].map((m) => m.bone));
  for (const b of bones) {
    let q = STILL;
    for (const m of b.moves) if (value.get(m)) q = after(q, about(m.about, value.get(m)));
    if (b.turn && value.get(b.turn)) q = after(q, about(b.turn.about, value.get(b.turn)));
    turns.set(b, q);
  }
  return { turns, root: at(STILL, [0, 0, 0]), shut: [0, 0], t: 0 };
}
