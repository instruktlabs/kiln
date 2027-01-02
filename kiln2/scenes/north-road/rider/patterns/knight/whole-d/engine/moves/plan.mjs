// From the rows of a clip to one curve for every movement.
import { curve } from './curve.mjs';
import { Goal, Held } from './man.mjs';
import { ease } from './turns.mjs';

const STEP = { up: 0.2, down: 0.9 }; // while a foot takes a step by itself: when its ball leaves the ground, and when it touches again
const BALL = 0.134; // metres from the spot under the ankle to the ball
const long_ = (v) => Math.hypot(...v),
  far = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

/**
 * The first row is a whole pose: the stance, and over it what the row names. Every later row names only what has a value there; the rest passes by.
 * In a clip that repeats only what no row names comes from the stance: there is no first moment, and what a later row names flows round through the seam.
 * After its last row a movement stays. A clip that repeats ends as it began, so its last row may hold nothing but the time.
 * A foot that stands stays where it is until the row before the one that names its next place, and then takes a step by itself. Whoever names the same place once more says himself until when it stands.
 */
export function plan(man, { name, rows: written, o }, { unnamed = 'passes' } = {}) {
  const own = (g) => (g instanceof Goal ? g : man.hinges.get(g.move).to(g.degrees)),
    rows = written.map((r) => [r[0], ...r.slice(1).flat(3).map(own)]); // what a part offers as a hinge is a movement like his own
  if (o.except) o = { ...o, except: o.except.map((r) => [r[0], ...r.slice(1).flat(3).map(own)]) };
  const faults = [],
    way = o.travels ?? [0, 0, 0],
    last = rows.at(-1)[0],
    long = o.mirrored ? 2 * last : last,
    list = [];
  const turned = (g, k) =>
    Object.assign(
      new Goal(g.move.twin ?? g.move, g.move.flip && !g.stay ? g.move.flip(g.v) : g.v, {
        stay: g.stay,
        wait: g.wait,
        how: g.how,
        on: g.on,
        speed: Array.isArray(g.speed) ? [-g.speed[0], ...g.speed.slice(1)] : g.speed,
      }),
      k,
    );
  const moved = (g, share) =>
    ['hips', 'foot', 'neck', 'hand', 'thing'].includes(g.move.kind) && !g.on
      ? Object.assign(
          new Goal(
            g.move,
            g.v.map((v, i) => (i < 3 ? v + way[i] * share : v)),
            {},
          ),
          { stay: g.stay, wait: g.wait, how: g.how, speed: g.speed },
        )
      : g;
  rows.forEach((r, i) => {
    if (i && r[0] <= rows[i - 1][0])
      throw new Error(
        `clip ${name}: row ${i + 1} is at ${r[0]} s, but the row before it is at ${rows[i - 1][0]} s`,
      );
  });
  const body = o.repeats ? rows.slice(0, -1) : rows;
  for (const r of body) list.push([r[0], r.slice(1).flat()]);
  if (o.mirrored)
    for (const r of body)
      list.push([
        r[0] + last,
        r
          .slice(1)
          .flat()
          .map((g) => moved(turned(g), 0.5)),
      ]);
  // `mirrored: 0.015`: the step onto the right foot is 15 mm longer than the other one. Its places lie half of that further on, all round.
  if (o.mirrored > 0 && o.mirrored !== true)
    for (const r of list)
      r[1] = r[1].map((g) =>
        g.move === man.rightLeg.foot
          ? Object.assign(
              new Goal(
                g.move,
                g.v.map((v, i) => (i < 3 ? v + (way[i] / (long_(way) || 1)) * (o.mirrored / 2) : v)),
                {},
              ),
              { stay: g.stay, wait: g.wait, how: g.how },
            )
          : g,
      );
  // what is not the same on both sides: a movement that `except` names in a moment has that value there; a movement that it names nowhere stays mirrored
  for (const r of o.except ?? []) {
    let at = list.find((x) => Math.abs(x[0] - r[0]) < 2e-3);
    if (!at) {
      at = [r[0], []];
      list.push(at);
      list.sort((a, b) => a[0] - b[0]);
    }
    for (const g of r.slice(1).flat()) {
      at[1] = at[1].filter((x) => x.move !== g.move);
      at[1].push(g);
    }
  }
  const named = new Set(list[0][1].map((g) => g.move));
  const other = (g) => man.stance.find((s) => s.move === g.move);
  const later = new Set(o.repeats ? list.slice(1).flatMap((r) => r[1].map((g) => g.move)) : []); // a clip that goes round has no beginning: what any of its rows names flows on through the seam
  for (const s of man.stance) if (!named.has(s.move) && !later.has(s.move)) list[0][1].push(s);
  const had = new Map(); // `.stays()` takes over what the last row had that named it
  for (const [t, goals] of list)
    for (const g of goals) {
      if (g.stay) {
        const p = had.get(g.move) ?? (o.repeats ? undefined : other(g));
        if (!p)
          throw new Error(
            `clip ${name}: ${g.move.name}.stays() at ${t.toFixed(2)} s has no row before it that says where`,
          );
        g.v =
          g.move.kind === 'foot'
            ? [...p.v.slice(0, 3), ...g.move.read([0, 0, 0], g.stay).slice(3)]
            : p.v;
        g.on = p.on;
        g.by = p.by;
      }
      had.set(g.move, g);
    }
  if (o.repeats && rows.at(-1).length > 1)
    for (const g of rows.at(-1).slice(1).flat()) {
      const a = (o.mirrored ? list[body.length] : list[0])[1].find((x) => x.move === g.move),
        end = o.mirrored ? a : a && moved(a, 1);
      if (!end || end.v.some((v, i) => Math.abs(v - g.v[i]) > 1e-6))
        faults.push(`jump: ${g.move.name} does not end where it began`);
    }

  // only to compare: what a row does not name could also stay as in the row before, or fall back to the stance
  if (unnamed !== 'passes')
    for (let i = 1, now = new Map(list[0][1].map((g) => [g.move, g])); i < list.length; i++) {
      const has = new Set(list[i][1].map((g) => g.move)),
        rest = [...now.values()].filter(
          (g) => !has.has(g.move) && (unnamed === 'stays' || g.move.kind !== 'hand'),
        );
      for (const g of rest) {
        const v = unnamed === 'stays' ? g : (other(g) ?? g),
          share =
            ['hips', 'foot', 'neck'].includes(g.move.kind) && unnamed !== 'stays'
              ? list[i][0] / long
              : 0;
        list[i][1].push(
          Object.assign(
            new Goal(v.move, share ? v.v.map((x, c) => (c < 3 ? x + way[c] * share : x)) : v.v, {}),
            { wait: 0, on: v.on },
          ),
        );
      }
      for (const g of list[i][1]) now.set(g.move, g);
    }
  const keys = new Map(),
    times = list.map((r) => r[0]);
  for (const [t, goals] of list)
    for (const g of goals) {
      if (g.stay && g.move.kind === 'thing' && !g.v.length) continue;
      if (!keys.has(g.move)) keys.set(g.move, []);
      let at = t + g.wait;
      at = o.repeats ? at : t === 0 ? 0 : Math.min(long, Math.max(0, at));
      keys
        .get(g.move)
        .push({ t: at, row: t, v: g.v, how: g.how, on: g.on, by: g.by, free: g.free, speed: g.speed });
    }
  if (o.repeats && [...keys.values()].flat().some((k) => k.by))
    throw new Error(
      `clip ${name}: a clip that goes round and round cannot take a thing up. Let the clip play once, or let the thing have rows and the hand go along with it: { with: thing }`,
    );
  // an arm is led by angles or by the place of its hand: whichever a row names
  const led = new Map();
  for (const A of [man.leftArm, man.rightArm]) {
    if (!keys.has(A.hand)) continue;
    const by = list.flatMap(([t, goals]) => {
      const h = goals.some((g) => g.move === A.hand),
        a = goals.some(
          (g) => [A.lift, A.swing, A.elbow].includes(g.move) && !(t === 0 && g === other(g) && h),
        );
      return h || a ? [{ t, v: [h ? 1 : 0] }] : [];
    });
    led.set(A, curve(by, o.repeats && { long }));
  }
  const curves = new Map(),
    feet = new Map();
  for (const [m, K] of keys) {
    K.sort((a, b) => a.t - b.t);
    if (m.kind === 'foot')
      K.forEach((k, i) => {
        if (Number.isNaN(k.v[3])) k.v = k.v.map((x, c) => (c === 3 ? (i ? K[i - 1].v[3] : 8) : x));
      });
    K.forEach((k, i) => {
      if (i && k.t - K[i - 1].t < 0.004)
        throw new Error(
          `clip ${name}: ${m.name} has two values at ${k.t.toFixed(2)} s. Look at its rows and at .late()`,
        );
    });
    if (m.kind === 'thing') {
      let who;
      for (const k of K) {
        const side = (A) => A.hand.name.replace('Arm.hand', ' hand');
        if (k.by) who = k.by;
        else if (k.free) {
          if (who !== k.free)
            throw new Error(
              `clip ${name}: his ${side(k.free)} lets go of ${m.name} at ${k.t.toFixed(2)} s and does not hold it${who ? `, his ${side(who)} does` : ''}`,
            );
          who = undefined;
          k.v = [];
        } else if (who)
          throw new Error(
            `clip ${name}: ${m.name} has a place of its own at ${k.t.toFixed(2)} s, but his ${side(who)} still holds it. Say in which row before that it lets go: ${who.hand.name}.letsGo(${m.name})`,
          );
      }
      const own = K.findIndex((k) => k.by);
      K.forEach((k, i) => {
        const p = i ? K[i - 1].v : m.start.v;
        if (k.by && (i === own || !K[i - 1].by)) k.v = p;
        else if (own < 0 || i < own) k.v = k.v.map((x, c) => (Number.isNaN(x) ? p[c] : x));
      });
      if (own >= 0) {
        curves.set(m, { keys: K });
        continue;
      } // while a hand has it, its place follows from that hand: see `things` in solve.mjs
    }
    const adds = ['hips', 'foot', 'neck', 'hand', 'thing'].includes(m.kind)
      ? [...way, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
      : undefined;
    if (m.kind === 'hand')
      curves.set(m, { keys: K, round: o.repeats && { long, adds: K[0].on ? undefined : adds } }); // its places may go along with something, so this curve is drawn anew in every frame
    else if (m.kind === 'foot')
      feet.set(m, footsteps(K, times, o.repeats && { long, adds }, m === man.leftLeg.foot ? 1 : -1));
    else curves.set(m, curve(K, o.repeats && { long, adds }));
  }
  const holds = [...keys].some(([m, K]) => m.kind === 'hand' && K.some((k) => k.on instanceof Held));
  return {
    name,
    long,
    way,
    repeats: !!o.repeats,
    marks: o.marks ?? {},
    faults,
    curves,
    feet,
    led,
    holds,
    rows: times,
    keys,
    value: (m, t) => curves.get(m)(t),
  };
}

/** Where a foot is, and whether it stands. */
function footsteps(K, times, round, side) {
  const flat = (k) => Math.abs(k.v[1]) < 1e-4,
    list = [];
  const after = (i) =>
    i < K.length - 1
      ? K[i + 1]
      : round && {
          ...K[0],
          t: K[0].t + round.long,
          row: K[0].row + round.long,
          v: K[0].v.map((v, c) => v + (round.adds[c] ?? 0)),
        };
  K.forEach((k, i) => {
    list.push(k);
    const b = after(i),
      p = K[i - 1],
      said = p && flat(p) && far(p.v, k.v) < 1e-3;
    if (!b || !flat(k) || (flat(b) && far(k.v, b.v) < 1e-3) || said) return; // the same place named again means: here until now
    const rows = round ? [...times, ...times.map((t) => t + round.long)] : times,
      stays = Math.max(...rows.filter((t) => t < b.row - 1e-6)); // the row before the one that names its next place
    if (stays > k.t + 1e-3) list.push({ ...k, t: stays, v: [...k.v.slice(0, 5), 0, ...k.v.slice(6)] });
  });
  const n = list.length,
    beside = (i) => (i >= 0 && i < n ? list[i] : round && list[(i + n) % n]);
  list.forEach((k, i) => {
    const p = beside(i - 1),
      q = beside(i + 1);
    list[i] = { ...k, lands: flat(k) && !!p && !flat(p), leaves: flat(k) && !!q && !flat(q) };
  });
  const run = curve(list, round, [6]),
    ahead = (v) => {
      const y = (v[3] * side * Math.PI) / 180;
      return [Math.sin(y) * BALL, Math.cos(y) * BALL];
    };
  // A foot that stands turns on its ball. The ball stays where the first row of this stand has put it.
  const balls = [];
  list.forEach((k, i) => {
    const p = list[i - 1],
      same = p && flat(p) && flat(k) && far(p.v, k.v) < 1e-3,
      [x, z] = ahead(k.v);
    balls.push(same ? balls[i - 1] : [k.v[0] + x, k.v[2] + z]);
  });
  const stood = (i, v, gain = [0, 0, 0]) => {
    const o = [...v],
      [x, z] = ahead(v);
    o[0] = balls[i][0] - x + gain[0];
    o[2] = balls[i][1] - z + gain[2];
    return o;
  };
  return (time) => {
    const v = run(time);
    let t = time,
      lap = 0;
    if (round) {
      lap = Math.floor((time - list[0].t) / round.long);
      t = time - lap * round.long;
    }
    let i = 0;
    while (i < n - 1 && t >= list[i + 1].t) i++;
    const a = list[i],
      more = (k) => k && { ...k, v: k.v.map((x, c) => x + lap * (round?.adds[c] ?? 0)) },
      b =
        i < n - 1
          ? list[i + 1]
          : round && {
              ...list[0],
              t: list[0].t + round.long,
              v: list[0].v.map((x, c) => x + (round.adds[c] ?? 0)),
            };
    const gain = [0, 1, 2].map((c) => lap * (round?.adds[c] ?? 0));
    if (!b || t < a.t) return { v: flat(a) ? stood(i, v, gain) : v, down: flat(a) };
    if (!flat(a) || !flat(b)) return { v, down: false };
    const d = far(a.v, b.v);
    if (d < 1e-3) return { v: stood(i, v, gain), down: true };
    // a step that nobody wrote out: the heel comes up first, the foot swings low over the ground, and lands on its heel in front or on its ball behind
    const [A, B] = [stood(i, more(a).v, gain), more(b).v],
      u = (t - a.t) / (b.t - a.t),
      s = ease(STEP.up, STEP.down, u),
      w = Math.min(1, Math.max(0, (u - STEP.up) / (STEP.down - STEP.up))),
      big = Math.min(1, d / 0.6);
    const yaw = (v[3] * Math.sign(A[0] || 1) * Math.PI) / 180,
      ahead = ((B[0] - A[0]) * Math.sin(yaw) + (B[2] - A[2]) * Math.cos(yaw)) / d;
    const up =
        (ahead < -0.3 ? 0.5 : 1) * (0.02 + 0.1 * big ** 2) * ease(0, 0.3, u) * (1 - ease(0.35, 0.72, u)), // backward the heel hardly comes up first
      land = 0.055 * Math.max(0.35, big) * ease(0.55, STEP.down, u) * (1 - ease(STEP.down, 1, u));
    const o = [...v];
    for (const c of [0, 2]) o[c] = A[c] + (B[c] - A[c]) * s;
    o[3] = A[3] + (B[3] - A[3]) * s; // it has turned before it touches the ground
    o[1] = (0.008 + 0.012 * big) * 4 * w * (1 - w); // so much air under its lowest point, no more: nobody marches when he shifts a foot
    o[4] = A[4] * (1 - ease(0, 0.3, u)) + up + (ahead < -0.3 ? land : 0);
    o[5] = ahead > 0.3 ? land : 0;
    return { v: o, down: u <= STEP.up || u >= STEP.down };
  };
}
