// The figure as an author sees it: every movement is set to a value with .to(). Angles take degrees, hips, feet and hands take places.

import { sole } from './foot.mjs';
import { limb } from './limb.mjs';
import { trunk } from './trunk.mjs';
import { minus, plus, unit } from './turns.mjs';

const WAYS = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
const way = (v, what) => {
  const m = typeof v === 'string' && /^([+-]?)([xyz])$/.exec(v);
  if (m) return WAYS[m[2]].map((n) => (m[1] === '-' ? -n : n));
  if (!Array.isArray(v) || v.length !== 3 || !v.every(Number.isFinite))
    throw new Error(
      `${what} is a direction: +x, -x, +y, -y, +z, -z or [x, y, z], got ${JSON.stringify(v)}`,
    );
  return unit(v);
};
const spot = (v, what) => {
  if (!Array.isArray(v) || v.length !== 3 || !v.every(Number.isFinite))
    throw new Error(`${what} goes to a place [x, y, z] in metres, got ${JSON.stringify(v)}`);
  return v;
};
const only = (o, names, what) => {
  for (const k of Object.keys(o))
    if (!names.includes(k)) throw new Error(`${what} has no \`${k}\`. It takes ${names.join(', ')}`);
};
const told = (v, what) => (v === undefined ? [0, 0, 0, 0] : [...way(v, what), 1]); // a direction, and whether it was given

const SLANT = Math.tan((22 * Math.PI) / 180); // a hilt does not lie square in the fist: its blade leans toward the fingers

/** A movement set to a value, in a row of a clip. */
export class Goal {
  constructor(move, v, more) {
    Object.assign(this, { move, v, wait: 0 }, more);
  }
  /** So many seconds after its row; below 0 before it. */
  late(seconds) {
    this.wait = seconds;
    return this;
  }
  /** Gets there faster and faster. It stops dead there (a stamp, a punch that lands), or, if the next row lies further the same way, goes through and runs out (a cut). */
  hits() {
    this.how = 'hits';
    return this;
  }
  /** Goes through this place without stopping: a throw at the moment of letting go, a kick through a ball. The speed in metres a second, as a number or as [x, y, z]; left out, it is twice the average speed on the way there. The next row says where it runs out. */
  passes(speed) {
    if (
      speed !== undefined &&
      !(Number.isFinite(speed) && speed > 0) &&
      !(Array.isArray(speed) && speed.length === 3 && speed.every(Number.isFinite))
    )
      throw new Error(
        `.passes() takes metres a second, as one number above 0 or as [x, y, z], got ${JSON.stringify(speed)}`,
      );
    this.how = 'passes';
    this.speed = speed;
    return this;
  }
  /** Starts at full speed and runs out: whatever was struck. */
  flung() {
    this.how = 'flung';
    return this;
  }
}
export class Movement {
  constructor(name, read, more) {
    Object.assign(this, { name, read }, more);
  }
  to(...value) {
    const r = this.read(...value);
    return new Goal(this, r.v ?? r, r.v && { on: r.on });
  }
  /** Until this row it keeps what it had in the last row that named it, in the first row what the stance has. A foot can be tipped or turned where it stands: `stays({ heel: 0.05 })`. */
  stays(o = {}) {
    if (this.kind === 'foot') only(o, ['turn', 'heel', 'toe', 'knee'], `${this.name}.stays()`);
    else if (Object.keys(o).length)
      throw new Error(`${this.name}.stays() takes nothing: it keeps what it had`);
    return new Goal(this, [], { stay: o });
  }
}
const lean = (name) => (p, o) => {
  if (p && !Array.isArray(p)) [p, o] = [undefined, p];
  o ??= {};
  only(o, ['turn', 'lean', 'tilt'], name);
  return [p, [o.turn ?? 0, o.lean ?? 0, o.tilt ?? 0]];
};
const hinge = (name, move) =>
  new Movement(
    name,
    (d) => {
      const [lo, hi] = move.range;
      if (!Number.isFinite(d) || d < lo - 1e-6 || d > hi + 1e-6)
        throw new Error(`${name} goes from ${lo} to ${hi} degrees, so it cannot go to ${d}`);
      return [d];
    },
    { kind: 'angle', hinge: move },
  );

/** Something beside him with rows of its own: a crate he carries, a ball he kicks, a door. Its place is that of its zero: a box stands on it, a ball lies round it. What a row does not say of it stays as it was. */
const thing = (name, shape, place, turn) => {
  const m = new Movement(
    name,
    (p, o = {}) => {
      only(o, ['turn', 'lean', 'tilt'], name);
      return [...spot(p, name), o.turn ?? NaN, o.lean ?? NaN, o.tilt ?? NaN];
    },
    { kind: 'thing', shape, flip: ([x, y, z, a, b, c]) => [-x, y, z, -a, b, -c] },
  );
  m.start = new Goal(m, [...spot(place, name), turn, 0, 0], {});
  return m;
};

/** A straight thing that a fist holds, such as a sword. `at(0.1)` is a place on it, so many metres from the middle of the fist toward the blade. */
export class Held {
  constructor(hand, more) {
    Object.assign(this, { hand }, more);
  }
  at(metres) {
    return { on: this, metres };
  }
}

/** `hinges`: what swings on him and is moved by the clip, such as a scabbard. `parts`: what he wears -> the bone it goes with and how it lies on it. */
export function figure(body, points, { hinges = [], things: parts = new Map(), worn } = {}) {
  const man = {
    body,
    clips: [],
    faults: [],
    trunk: trunk(points, worn),
    parts,
    hinged: new Map(),
    hinges: new Map(hinges.map((h) => [h, hinge(h.name, h)])),
    sword: { name: 'the sword', kind: 'sword' },
  };
  for (const h of hinges) man.hinged.set(h.bone, [...(man.hinged.get(h.bone) ?? []), h]);
  const H = lean('hips'),
    C = lean('chest');
  man.hips = new Movement(
    'hips',
    (p, o) => {
      const [q, r] = H(p, o);
      return [...(q ? spot(q, 'hips') : man.hips.rest), ...r];
    },
    { kind: 'hips', flip: ([x, y, z, a, b, c]) => [-x, y, z, -a, b, -c] },
  );
  man.chest = new Movement('chest', (o) => C(undefined, o)[1], {
    kind: 'chest',
    flip: ([a, b, c]) => [-a, b, -c],
  });
  man.neck = new Movement('neck', (p) => spot(p, 'neck'), {
    kind: 'neck',
    flip: ([x, y, z]) => [-x, y, z],
  });
  for (const [name, leg, arm, side] of [
    ['left', body.leg, body.left, 1],
    ['right', body.other, body.right, -1],
  ]) {
    const L = {
      side,
      leg,
      sole: sole(points, leg.foot, leg.toes, side),
      limb: limb(leg.thigh.a, leg.shin.a, leg.foot.a, leg.knee.about, { least: 3 }),
    };
    L.foot = new Movement(
      `${name}Leg.foot`,
      (p, o = {}) => {
        only(o, ['turn', 'heel', 'toe', 'knee'], 'foot');
        return [...spot(p, 'foot'), o.turn ?? NaN, o.heel ?? 0, o.toe ?? 0, ...told(o.knee, 'knee')];
      },
      { kind: 'foot', flip: (v) => [-v[0], v[1], v[2], v[3], v[4], v[5], -v[6], v[7], v[8], v[9]] },
    );
    const h = arm.hand,
      grip = plus(h.palm.a, [0.07 * side, -0.031, 0]),
      knuckles = unit(minus(h.index.near.a, h.little.near.a));
    const A = {
      side,
      arm,
      grip,
      axes: {
        palm: [0, -1, 0],
        fingers: h.palm.way,
        thumb: knuckles,
        bar: unit(plus(knuckles, h.palm.way, SLANT)),
      },
      limb: limb(arm.upper.a, arm.fore.a, h.palm.a, arm.elbow.about, { least: 4, most: 145 }),
      whole: limb(arm.upper.a, arm.fore.a, grip, arm.elbow.about, { least: 4, most: 145 }),
    };
    for (const k of ['lift', 'swing', 'roll', 'elbow', 'turn']) A[k] = hinge(`${name}Arm.${k}`, arm[k]);
    A.shrug = hinge(`${name}Arm.shrug`, arm.shrug);
    const flip = (v) => {
      const o = [...v];
      for (const i of [0, 3, 7, 11, 15]) o[i] = -o[i];
      return o;
    };
    A.hand = new Movement(
      `${name}Arm.hand`,
      (p, o = {}) => {
        only(o, ['palm', 'fingers', 'thumb', 'elbow', 'with'], 'hand');
        if (o.with === man.sword) {
          const other = name === 'left' ? man.rightArm : man.leftArm;
          p = (other.holding ?? other.hand.holds()).at(spot(p, 'hand')[1]);
        }
        const held = p?.on instanceof Held;
        if (o.with && ![man.chest, man.sword].includes(o.with) && o.with.kind !== 'thing')
          throw new Error(
            'a hand can go along `with` the chest, with a thing made by man.thing() or with man.sword',
          );
        return {
          on: held ? p.on : (p?.inPart ?? o.with),
          v: [
            ...(held ? [p.metres, 0, 0] : p?.inPart ? p.at : spot(p, 'hand')),
            ...told(o.palm, 'palm'),
            ...told(o.fingers, 'fingers'),
            ...told(o.thumb, 'thumb'),
            ...told(o.elbow, 'elbow'),
          ],
        };
      },
      { kind: 'hand', flip },
    );
    A.hand.nod = hinge(`${name}Arm.hand.nod`, h.nod);
    A.hand.fist = new Movement(
      `${name}Arm.hand.fist`,
      (k) => {
        if (!(k >= 0 && k <= 1)) throw new Error(`fist goes from 0, open, to 1, closed, got ${k}`);
        return [k];
      },
      { kind: 'angle' },
    );
    A.hand.letsGo = (what) => {
      if (what?.kind !== 'thing')
        throw new Error(`${name}Arm.hand.letsGo() takes the thing it holds, such as letsGo(stone)`);
      return new Goal(what, [], { free: A });
    };
    A.hand.holds = (what) => {
      if (what?.kind === 'thing') return new Goal(what, [], { by: A }); // from this row on it goes with the hand, as it lies in it then
      if (what !== undefined && what !== man.sword)
        throw new Error(`${name}Arm.hand.holds() takes a thing made by man.thing(), or man.sword`);
      A.holding ??= new Held(A, { at0: grip, line: A.axes.bar });
      return what ? new Goal(man.sword, []) : A.holding;
    };
    man[`${name}Leg`] = L;
    man[`${name}Arm`] = A;
  }
  const pairs = (a, b) => {
    for (const k of Object.keys(a))
      if (a[k] instanceof Movement) {
        a[k].twin = b[k];
        for (const j of Object.keys(a[k]))
          if (a[k][j] instanceof Movement && j !== 'twin') a[k][j].twin = b[k][j];
      }
  };
  pairs(man.leftLeg, man.rightLeg);
  pairs(man.rightLeg, man.leftLeg);
  pairs(man.leftArm, man.rightArm);
  pairs(man.rightArm, man.leftArm);

  // How he stands when nobody says anything: at ease, arms hanging, no limb quite straight.
  man.hips.rest = [0, 0.957, 0];
  const limbs = (L, A, s) => [
    L.foot.to([0.11 * s, 0, 0]),
    A.shrug.to(0),
    A.lift.to(-76),
    A.swing.to(-3),
    A.roll.to(0),
    A.elbow.to(17),
    A.turn.to(18),
    A.hand.nod.to(4),
    A.hand.fist.to(0.16),
  ];
  man.stance = [
    man.hips.to(),
    man.chest.to({ lean: 2 }),
    man.neck.to([0, 1.55, 3]),
    ...limbs(man.leftLeg, man.leftArm, 1),
    ...limbs(man.rightLeg, man.rightArm, -1),
    ...[...man.hinges.values()].map((h) => h.to(0)),
  ];
  man.things = [];
  man.thing = (shape, o = {}) => {
    only(o, ['at', 'turn', 'weight'], 'man.thing()');
    if (o.weight !== undefined && !(o.weight > 0))
      throw new Error(`the weight of a thing is in kilograms and above 0, got ${o.weight}`);
    const ball = Number.isFinite(shape) && shape > 0;
    if (!ball && !(Array.isArray(shape) && shape.length === 3 && shape.every((v) => v > 0)))
      throw new Error(
        `man.thing() takes [wide, high, deep] of a box or the radius of a ball, in metres, got ${JSON.stringify(shape)}`,
      );
    const t = thing(
      man.names?.[man.things.length] ?? `thing ${man.things.length + 1}`,
      shape,
      o.at ?? [0, 0, 0],
      o.turn ?? 0,
    );
    t.weight = o.weight;
    t.weighs = (kg) => {
      if (!(kg > 0)) throw new Error(`${t.name}.weighs() takes kilograms above 0, got ${kg}`);
      t.weight = kg;
      return t;
    };
    t.placed = o.at !== undefined;
    man.things.push(t);
    man.stance.push(t.start);
    return t;
  };
  man.clip = (name, rows, o = {}) => {
    only(o, ['repeats', 'mirrored', 'except', 'travels', 'marks', 'settle'], 'clip');
    man.clips.push({
      name,
      rows: rows.map((r) => [
        r[0],
        ...r
          .slice(1)
          .flat(3)
          .filter((g) => g.move !== man.sword),
      ]),
      o,
    });
    return man;
  };
  return man;
}
