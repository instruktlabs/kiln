// Places are [x, y, z]. Turns are four numbers [x, y, z, w]. Angles are degrees.
const RAD = Math.PI / 180;
export const plus = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const long = (a) => Math.hypot(a[0], a[1], a[2]);
export const unit = (a) => {
  const l = long(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
/** The part of v that is square to the line d. */
export const square = (v, d) => plus(v, d, -dot(v, d));
export const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
export const ease = (from, to, x) => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

export const STILL = [0, 0, 0, 1];
/** First b, then a. */
export const after = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
export const undo = (q) => [-q[0], -q[1], -q[2], q[3]];
export const carry = (q, v) => {
  const u = [q[0], q[1], q[2]],
    t = cross(u, v).map((n) => 2 * n);
  return plus(plus(v, t, q[3]), cross(u, t));
};
export const about = (line, degrees) => {
  const [x, y, z] = unit(line),
    s = Math.sin((degrees * RAD) / 2);
  return [x * s, y * s, z * s, Math.cos((degrees * RAD) / 2)];
};
const tidy = (q) => {
  const l = Math.hypot(...q) || 1;
  return q.map((v) => v / l);
};
/** The shortest turn that brings one direction to another. */
export function shortest(from, to) {
  const [a, b] = [unit(from), unit(to)],
    d = dot(a, b);
  if (d < -0.999999) return about(unit(square(Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0], a)), 180);
  const c = cross(a, b);
  return tidy([c[0], c[1], c[2], 1 + d]);
}
/** How many degrees a turn is, and the same turn part of the way. */
export const size = (q) => (2 * Math.atan2(Math.hypot(q[0], q[1], q[2]), Math.abs(q[3]))) / RAD;
export function share(q, k) {
  const s = q[3] < 0 ? q.map((v) => -v) : q,
    l = Math.hypot(s[0], s[1], s[2]);
  return l < 1e-9 ? STILL : about([s[0], s[1], s[2]], (2 * Math.atan2(l, s[3]) * k) / RAD);
}
export const between = (a, b, k) => after(a, share(after(undo(a), b), k));
/** A turn in two steps: first `twist` degrees about the line itself, then the shortest swing of the line. */
export function split(q, line) {
  const swing = shortest(line, carry(q, line)),
    t = after(undo(swing), q),
    a = dot([t[0], t[1], t[2]], line);
  let twist = (2 * Math.atan2(a, t[3])) / RAD;
  if (twist > 180) twist -= 360;
  if (twist < -180) twist += 360;
  return { swing, twist };
}
/** Signed degrees from a to b, seen along the line d. */
export const angle = (a, b, d) => {
  const [p, q] = [square(a, d), square(b, d)];
  return Math.atan2(dot(cross(p, q), d), dot(p, q)) / RAD;
};
/** The turn that brings the line v with its side m to the line w with its side n. */
export const match = (v, m, w, n) => {
  const q = shortest(v, w);
  return after(about(w, angle(carry(q, m), n, unit(w))), q);
};
/** Facing: turned to his left, then leaning forward, then tilted to his left. */
export const stance = (turn = 0, lean = 0, tilt = 0) =>
  after(about([0, 1, 0], turn), after(about([1, 0, 0], lean), about([0, 0, 1], -tilt)));
/** A movement in the room: a turn and where zero goes. onto(a, b): first b, then a. */
export const at = (q, p) => ({ q, p });
export const put = (m, v) => plus(carry(m.q, v), m.p);
export const onto = (a, b) => at(after(a.q, b.q), put(a, b.p));
export const undoAt = (m) => {
  const q = undo(m.q);
  return at(
    q,
    carry(q, m.p).map((v) => -v),
  );
};
