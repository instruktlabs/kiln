// Joints that no bone asks for. A stiff thing may go only a part of the way with a bone, `on: upper.from.with(0.25)`; it goes with the way the bone points and never with the turn of a limb about itself, because a strap slides round a sleeve. And a plate that is `free` has a joint of its own, because it gives way where it would press.
import { Place } from './base.mjs';
import { Panel } from './steel.mjs';

const key = (b, part) => `${part.toFixed(3)}|${b.called}`,
  far = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]),
  over = ([x, y, z]) => [-x, y, z];
export function parts(rigged, things) {
  rigged.parts = new Map();
  rigged.own = new Map();
  rigged.twins = new Map();
  const { joints } = rigged,
    put = (j) => {
      joints.push(j);
      return joints.length - 1;
    };
  const want = [
    ...new Map(
      things
        .map((t) => t.on)
        .filter((on) => on instanceof Place && on.part !== undefined)
        .map((on) => [key(on.of, on.part), on]),
    ).values(),
  ];
  for (const { of, part } of want) {
    const two = [of, of.twin].filter(Boolean).map((b) => {
      const j = joints[rigged.main.get(b)],
        i = put({
          name: `${j.name} part ${Math.round(100 * part)}`,
          bone: b,
          parent: j.parent,
          at: j.at,
          moves: j.moves,
          share: part,
          extra: true,
        });
      rigged.parts.set(key(b, part), i);
      return i;
    });
    if (two[1]) pair(rigged, ...two);
  }
  let n = 0;
  for (const t of things)
    if (t instanceof Panel && t.o.free) {
      const q = middle(t),
        one = jointAt(rigged, t.on, q),
        b = joints[one].bone,
        two =
          b.twin &&
          jointAt(
            rigged,
            t.on instanceof Place ? Object.assign(b.twin.at(t.on.share), { part: t.on.part }) : b.twin,
            over(q),
          );
      n++;
      const own = [one, two]
        .filter((i) => i !== undefined)
        .map((i) =>
          put({
            name: `${joints[i].name} plate ${n}`,
            bone: joints[i].bone,
            parent: i,
            at: joints[i].at,
            moves: [],
            share: 1,
            extra: true,
            free: t,
          }),
        );
      rigged.own.set(t, own);
      if (own[1]) pair(rigged, ...own);
    }
  return rigged;
}
const pair = ({ twins }, a, b) => {
  twins.set(a, b);
  twins.set(b, a);
};
/** The middle of a plate at rest. */
const middle = (t) =>
  t.shape.line.on((t.o.edge.reduce((s, [u]) => s + u, 0) / t.o.edge.length) * t.shape.line.long).p;
/** The joint that a stiff thing goes with. On a bone that turns it is the nearest of several. */
export function jointAt(rigged, on, at) {
  const b = on instanceof Place ? on.of : on;
  if (on instanceof Place && on.part !== undefined) return rigged.parts.get(key(b, on.part));
  const t = rigged.turns.get(b);
  return t
    ? t.toSorted((p, q) => far(rigged.joints[p].at, at) - far(rigged.joints[q].at, at))[0]
    : rigged.main.get(b);
}
export const jointOfPanel = (rigged, t, main) =>
  rigged.own.get(t)?.[0] ?? jointAt(rigged, t.on ?? main, middle(t));
