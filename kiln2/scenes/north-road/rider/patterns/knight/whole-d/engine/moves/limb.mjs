// Two bones and the hinge between them, brought to a place. Exact for any rest pose, also for a limb that is built quite straight.
import {
  about,
  after,
  carry,
  cross,
  dot,
  long,
  match,
  minus,
  plus,
  square,
  undo,
  unit,
} from './turns.mjs';

const RAD = Math.PI / 180;

/** What does not change: the two bones at rest, and the line about which the hinge closes. `least` and `most` are the angle one sees between the two bones; a leg at rest already has 2 degrees of it. */
export function limb(top, joint, end, line, { least = 4, most = 140 } = {}) {
  const t = minus(joint, top),
    s = minus(end, joint),
    a = unit(line),
    flat = dot(t, a) * dot(s, a),
    c = cross(a, s),
    A = dot(t, s) - flat,
    B = dot(t, c),
    own = dot(t, t) + dot(s, s);
  const seen = Math.acos(Math.min(1, dot(unit(t), unit(s)))) / RAD;
  [least, most] = [least - seen, most - seen];
  const way = (bend) => plus(t, carry(about(a, bend), s)),
    reach = (bend) => long(way(bend)),
    far = reach(least),
    near = reach(most);
  /** How many degrees the hinge has to close until the two ends lie that far apart. */
  const bendFor = (d) => {
    const K = ((d * d - own) / 2 - flat) / Math.hypot(A, B);
    return (Math.atan2(B, A) + Math.acos(Math.min(1, Math.max(-1, K)))) / RAD;
  };
  return { t, s, line: a, way, far, near, bendFor };
}
/**
 * `from` and `goal` in the room, `side` is where the knee or elbow points. Gives the turn of the upper bone in the room, the bend, and by how many metres the goal is missed.
 * The upper bone is turned about its own length as well, so that its hinge lies square to the bend: the skin is not wrung.
 */
export function reach(l, from, goal, side) {
  const d = minus(goal, from),
    want = long(d),
    got = Math.min(l.far, Math.max(l.near, want)),
    bend = l.bendFor(got),
    v = l.way(bend),
    w = unit(d);
  const out = unit(cross(v, l.line)); // at rest the joint stands out to this side of the straight line
  return {
    turn: match(unit(v), out, w, unit(square(side, w))),
    bend,
    miss: Math.abs(want - got),
    near: want < got,
  };
}
/** Where the joint points if nothing is said: the front of the limb, carried along by the shortest swing. */
export const along = (rest, now, front, q) => carry(q(rest, now), front);
/** The turn of the lower bone in the room. */
export const lower = (l, r) => after(r.turn, about(l.line, r.bend));
export { undo };
