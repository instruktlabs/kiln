// Places, bones, parts and what moves. A place knows the bone it was asked from, so it can be asked where it is when things move.
import { poseBy } from './stance.mjs';
export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const unit = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const RAD = Math.PI / 180;
/** v turned about a line through 0. */
export const turned = (v, about, degrees) => {
  const [c, s] = [Math.cos(degrees * RAD), Math.sin(degrees * RAD)];
  const across = cross(about, v);
  const k = dot(about, v) * (1 - c);
  return [0, 1, 2].map((i) => v[i] * c + across[i] * s + about[i] * k);
};
const WAYS = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
export const way = (v) => {
  const m = typeof v === 'string' && /^([+-]?)([xyz])$/.exec(v);
  if (m) return WAYS[m[2]].map((n) => (m[1] === '-' ? -n : n));
  if (!Array.isArray(v) || v.length !== 3)
    throw new Error(`a direction is +x, -x, +y, -y, +z, -z or [x, y, z], got ${v}`);
  return unit(v);
};
/** 0 degrees round a line is up, or the front if the line stands. 90 is the front, or +x if it stands or points to the front. */
export function roundOf(d) {
  const stands = Math.abs(d[1]) > 0.8;
  const hint = stands ? [0, 0, 1] : [0, 1, 0];
  const zero = unit(
    sub(
      hint,
      d.map((n) => n * dot(hint, d)),
    ),
  );
  const c = cross(d, zero);
  const k = stands || Math.abs(c[2]) < 0.5 ? 0 : 2;
  const hand = c[k] < 0 ? -1 : 1;
  return { zero, right: c.map((n) => n * hand), hand };
}
export const facing = (d, degrees) => {
  const { zero, right } = roundOf(d);
  return [0, 1, 2].map((i) => zero[i] * Math.cos(degrees * RAD) + right[i] * Math.sin(degrees * RAD));
};

export class Place {
  constructor(at, face, of, share) {
    Object.assign(this, { at, facing: face, of, share });
  }
  get x() {
    return this.at[0];
  }
  get y() {
    return this.at[1];
  }
  get z() {
    return this.at[2];
  }
  move([x, y, z]) {
    return this.#to([this.x + x, this.y + y, this.z + z]);
  }
  /** Off the line or surface it lies on. On a bone, `degrees` says which way round. */
  out(d, degrees) {
    const f =
      degrees === undefined || !(this.of instanceof Bone) ? this.facing : facing(this.of.way, degrees);
    return Object.assign(this.#to(add(this.at, f, d)), { facing: f });
  }
  /** The same place, but it goes with only this much of the bend of its bone: a kneecap goes with half of it. */
  with(part) {
    return Object.assign(this.#to(this.at), { part });
  }
  #to(at) {
    return Object.assign(
      new Place(at, this.facing, this.of, this.of instanceof Bone ? this.of.shareOf(at) : undefined),
      { part: this.part },
    );
  }
}
export const spot = (v, what = 'a place') => {
  const a = v instanceof Place ? v.at : Array.isArray(v) ? v.map(Number) : undefined;
  if (a?.length !== 3 || !a.every(Number.isFinite))
    throw new Error(`${what} is [x, y, z] in metres or a place on something, got ${JSON.stringify(v)}`);
  return a;
};
export class Thing {
  constructor(kind) {
    Object.assign(this, { kind, called: undefined });
  }
}

/** A line that things hang on and that can turn where it starts. It belongs to the bone its first place was asked from. */
export class Bone extends Thing {
  constructor(from, to) {
    super('bone');
    const [a, b] = [spot(from, 'bone: from'), spot(to, 'bone: to')];
    this.long = len(sub(b, a));
    if (this.long < 1e-4) throw new Error('bone: from and to are the same place');
    Object.assign(this, {
      a,
      b,
      way: unit(sub(b, a)),
      parent: from instanceof Place && from.of instanceof Bone ? from.of : undefined,
      children: [],
      moves: [],
      hangs: from.share ?? 0,
    });
    this.parent?.children.push(this);
  }
  shareOf(p) {
    return dot(sub(p, this.a), this.way) / this.long;
  }
  at(share) {
    return new Place(add(this.a, this.way, this.long * share), facing(this.way, 0), this, share);
  }
  /** Flesh that goes with this bone although another one is nearer: lines of places, each from and to. */
  holds(...lines) {
    this.flesh = lines.map(([a, b]) => ({ from: spot(a), to: spot(b) }));
    return this;
  }
  get from() {
    return this.at(0);
  }
  get to() {
    return this.at(1);
  }
}
export const bone = (from, to) => new Bone(from, to);
/** Bones in a row: from a place, the way the first one goes, and their lengths. `curl` turns each a little further `toward`. */
export function chain(from, first, lengths, { curl = [], toward = 180 } = {}) {
  let d = way(first);
  let start = from;
  return lengths.map((long, i) => {
    const t = typeof toward === 'number' ? facing(d, toward) : way(toward);
    d = unit(turned(d, unit(cross(d, t)), curl[i] ?? 0));
    const b = new Bone(start, add(spot(start), d, long));
    start = b.to;
    return b;
  });
}

/** Something that moves. `.to(40)` is that movement at 40 degrees, for a pose or a clip. */
class Move {
  constructor(o) {
    Object.assign(this, o);
  }
  to(degrees) {
    const [lo, hi] = this.range;
    if (degrees < lo - 1e-6 || degrees > hi + 1e-6)
      throw new Error(`${this.name} goes from ${lo} to ${hi} degrees, so it cannot go to ${degrees}`);
    return { move: this, degrees };
  }
}
export class Part extends Thing {
  constructor() {
    super('part');
    this.things = [];
    this.clips = [];
  }
  add(thing, { on, as, into, against, turn, off } = {}) {
    if (!(thing instanceof Thing)) throw new Error('add() needs a shape, a bone or a part');
    if (as) thing.called = as;
    if (on) thing.on = on;
    if (into) thing.into = into;
    if (against || turn) thing.where = { against, turn, off };
    this.things.push(thing);
    thing.whole = this;
    return thing;
  }
  /** `plain`: the skin and the joint at half the angle keep the volume here, so no bent shape is made for it. */
  hinge(b, { toward, opens, plain }) {
    const t = typeof toward === 'number' ? facing(b.way, toward) : way(toward);
    const about = cross(b.way, t);
    if (len(about) < 0.05)
      throw new Error(
        `hinge: ${b.called ?? 'the bone'} already points that way, so it cannot turn toward it`,
      );
    const move = new Move({
      kind: 'bend',
      plain,
      bone: b,
      about: unit(about),
      range: Array.isArray(opens) ? opens : [0, opens],
      get name() {
        return `the bend of ${b.called}`;
      },
    });
    b.moves.push(move);
    return move;
  }
  /** A bone that turns about its own line and takes all that hangs on it along: a trunk that looks round. */
  twist(b, { from, to }) {
    const move = new Move({
      kind: 'twist',
      bone: b,
      about: b.way,
      range: [from, to],
      get name() {
        return `the twist of ${b.called}`;
      },
    });
    b.moves.push(move);
    return move;
  }
  spin(thing, { on, from, to }) {
    const move = new Move({
      kind: 'turn',
      bone: on,
      about: on.way,
      thing,
      range: [from, to],
      get name() {
        return `the turn of ${on.called}`;
      },
    });
    on.turn = move;
    return move;
  }
  clip(name, rows) {
    this.clips.push({ name, rows });
  }
  /** A place in the numbers of this part, also after the part was put against something. */
  here(at, toward = '+z') {
    return { inPart: this, at, toward: way(toward) };
  }
  offer(things) {
    for (const [k, t] of Object.entries(things)) {
      if (k in this) throw new Error(`"${k}" already means something on every part`);
      this[k] = t;
      if (t instanceof Thing) t.called ??= k;
      else if (t && typeof t === 'object' && !(t instanceof Place) && !Array.isArray(t))
        for (const [n, one] of Object.entries(t)) if (one instanceof Thing) one.called ??= `${k} ${n}`;
    }
    return this;
  }
}
export const part = () => new Part();
export const everything = (p) =>
  p.things.flatMap((t) => (t instanceof Part ? [t, ...everything(t)] : [t]));

// --- rigid movements as [r00 .. r22, tx, ty, tz]
export const STILL = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
export const times = (A, B) => {
  const o = new Array(12);
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++)
      o[i * 3 + j] = A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j];
    o[9 + i] = A[i * 3] * B[9] + A[i * 3 + 1] * B[10] + A[i * 3 + 2] * B[11] + A[9 + i];
  }
  return o;
};
export const apply = (M, p) =>
  [0, 1, 2].map((i) => M[i * 3] * p[0] + M[i * 3 + 1] * p[1] + M[i * 3 + 2] * p[2] + M[9 + i]);
export const swing = (M, v) =>
  [0, 1, 2].map((i) => M[i * 3] * v[0] + M[i * 3 + 1] * v[1] + M[i * 3 + 2] * v[2]);
export const about = (o, axis, degrees) => {
  const cols = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ].map((e) => turned(e, axis, degrees));
  const M = [0, 1, 2].flatMap((i) => cols.map((c) => c[i]));
  return [
    ...M,
    ...sub(
      o,
      [0, 1, 2].map((i) => M[i * 3] * o[0] + M[i * 3 + 1] * o[1] + M[i * 3 + 2] * o[2]),
    ),
  ];
};
/** How every bone stands when some movements are not at 0: gives (bone, share) -> movement from rest. */
export function pose(moved = []) {
  if (moved.turns) return poseBy(moved);
  const value = new Map(moved.map(({ move, degrees }) => [move, degrees]));
  const known = new Map();
  const start = (b) => {
    if (known.has(b)) return known.get(b);
    let M = b.parent ? at(b.parent, b.hangs) : STILL;
    for (const m of b.moves) if (value.get(m)) M = times(M, about(b.a, m.about, value.get(m)));
    known.set(b, M);
    return M;
  };
  const at = (b, share = 0, part = 1) => {
    const turn = b.turn && value.get(b.turn);
    if (part !== 1) {
      let M = b.parent ? at(b.parent, b.hangs) : STILL;
      for (const m of b.moves) if (value.get(m)) M = times(M, about(b.a, m.about, value.get(m) * part));
      return M;
    }
    return turn
      ? times(start(b), about(b.a, b.turn.about, turn * Math.min(1, Math.max(0, share))))
      : start(b);
  };
  return Object.assign(at, { value });
}
/** place([x, y, z]): a place that hangs on nothing, to start from. */
export const place = (v) => new Place(spot(v), [0, 1, 0]);
