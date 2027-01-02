// From the curves of a clip to the turn of every bone, in every frame: hips and feet first, then legs, trunk, arms, hands, and last what hangs.
import { curve } from './curve.mjs';
import { pitchFor, foot as standFoot } from './foot.mjs';
import { lower, reach } from './limb.mjs';
import { Held } from './man.mjs';
import { room } from './trunk.mjs';
import {
  about,
  after,
  angle,
  at,
  between,
  carry,
  cross,
  dot,
  long,
  match,
  minus,
  mix,
  onto,
  plus,
  put,
  STILL,
  share,
  shortest,
  size,
  split,
  square,
  stance,
  undo,
  unit,
} from './turns.mjs';

export const RATE = 120; // about so many frames a second are solved
const SPREAD = 0.07; // seconds before and after, over which the hips give way
const CALM = 0.15; // the same for an elbow
const DOWN = [0, -1, 0];
const FAR = { wrist: 70, forearm: 85 }; // degrees: no person bends a wrist or turns a forearm further, counted from a loose hand with the thumb up

const ANKLE = { down: 60, up: 40 }; // and a foot no further from the square it makes with the shin

/** First the largest need nearby, then the mean of that over the same time: enough at every moment, and smooth. */
function spread(need, repeats, over = SPREAD) {
  const n = need.length,
    w = Math.round(over * RATE),
    get = (a, i) =>
      repeats ? a[((i % (n - 1)) + (n - 1)) % (n - 1)] : a[Math.min(n - 1, Math.max(0, i))];
  const most = need.map((_, i) => {
    let m = 0;
    for (let k = -w; k <= w; k++) m = Math.max(m, get(need, i + k));
    return m;
  });
  return most.map((_, i) => {
    let s = 0;
    for (let k = -w; k <= w; k++) s += get(most, i + k);
    return s / (2 * w + 1);
  });
}

export function solve(man, plan, { turnThigh = true, giveWay = true, heelFirst = true } = {}) {
  const { hips, waist, chest, neck } = man.body,
    steps = 2 * Math.round((plan.long * RATE) / 2),
    rate = steps / plan.long,
    n = steps + 1,
    times = Array.from({ length: n }, (_, i) => i / rate), // the last frame is the very end, and half a round is a frame too
    faults = [...plan.faults],
    worst = new Map(),
    bent = new Map();
  const tell = (what, much, t) => {
    if (much > (worst.get(what)?.much ?? 0)) worst.set(what, { much, t });
  };
  const sides = [
      [man.leftLeg, man.leftArm],
      [man.rightLeg, man.rightArm],
    ],
    rootAt = (v, down = 0) => {
      const q = stance(v[3], v[4], v[5]);
      return at(q, minus([v[0], v[1] - down, v[2]], carry(q, hips.a)));
    };
  const H = times.map((t) => plan.value(man.hips, t));
  // 1. The feet as written. Where a standing foot is out of reach, first its heel comes up, if the hips are already ahead of it. What is still missing, the hips give way.
  const feet = sides.map(([L]) =>
    times.map((t) => {
      const { v, down } = plan.feet.get(L.foot)(t);
      return { v, down, pitch: pitchFor(L.sole, v[4], v[5]) };
    }),
  );
  const short = (L, f, root, pitch) => {
    const F = standFoot(L.sole, [f.v[0], 0, f.v[2]], f.v[3], pitch, f.v[1]),
      j = put(root, L.leg.thigh.a);
    return { F, d: long(minus(F.ankle, j)) - L.limb.far, j };
  };
  sides.forEach(([L], s) => {
    const more = spread(
      times.map((_t, i) => {
        const f = feet[s][i],
          root = rootAt(H[i]);
        let { d, F, j } = short(L, f, root, f.pitch),
          up = 0;
        if (!heelFirst || !f.down || d <= 0 || f.pitch < 0) return 0;
        const ahead = dot(minus(j, F.ankle), carry(about([0, 1, 0], f.v[3] * L.side), [0, 0, 1]));
        if (ahead < 0.05) return 0;
        while (d > 0 && f.pitch + up < 48) {
          up += 1;
          d = short(L, f, root, f.pitch + up).d;
        }
        return up;
      }),
      plan.repeats,
    );
    feet[s].forEach((f, i) => {
      f.rolled = more[i];
      if (f.pitch >= 0 && f.down) f.pitch += more[i];
      else if (f.pitch >= 0) f.pitch = Math.max(f.pitch, more[i]);
    });
  });
  // a foot in the air may pull the hips down by a centimetre at most
  const need = spread(
    times.map((_t, i) =>
      Math.max(
        0,
        ...sides.map(([L], s) => {
          const f = feet[s][i],
            root = rootAt(H[i]);
          const { F, j } = short(L, f, root, f.pitch),
            flat = Math.hypot(F.ankle[0] - j[0], F.ankle[2] - j[2]),
            gives = Math.max(0, j[1] - F.ankle[1] - Math.sqrt(Math.max(0, L.limb.far ** 2 - flat ** 2)));
          return f.down ? gives : Math.min(0.01, gives);
        }),
      ),
    ),
    plan.repeats,
  );

  let low = 0;
  need.forEach((v, i) => {
    if (v > need[low]) low = i;
  });
  const missing = sides.map(([L], s) => short(L, feet[s][low], rootAt(H[low]), feet[s][low].pitch).d),
    lowest = { t: times[low], leg: missing[0] > missing[1] ? 'left' : 'right' };
  // Where the things are. Each has stretches in which its own rows move it, and stretches in which a hand has it: from the row that takes it up to the row before the one that names it again.
  const done = [],
    taken = new Map(),
    lies = (v) => at(stance(v[3], v[4], v[5]), v.slice(0, 3)),
    back = (T) => {
      const q = undo(T.q);
      return at(
        q,
        carry(q, T.p).map((x) => -x),
      );
    };
  const angles = ({ p, q }) => {
    const X = carry(q, [1, 0, 0]),
      Y = carry(q, [0, 1, 0]),
      Z = carry(q, [0, 0, 1]),
      R = 180 / Math.PI;
    return [
      ...p,
      Math.atan2(Z[0], Z[2]) * R,
      Math.asin(Math.max(-1, Math.min(1, -Z[1]))) * R,
      -Math.atan2(X[1], Y[1]) * R,
    ];
  };
  /** What nobody holds any more falls, on along its way, until it lies on the ground or on another thing. Put down gently, it goes straight down. */
  const falls = (m, t0, v, go) => {
    const low = Array.isArray(m.shape) ? 0 : m.shape,
      tops = man.things
        .filter(
          (o) =>
            o !== m &&
            Array.isArray(o.shape) &&
            (!plan.keys.has(o) || typeof plan.curves.get(o) === 'function'),
        )
        .map((o) => {
          const T = lies(plan.curves.has(o) ? plan.value(o, t0) : o.start.v);
          return { T, q: undo(T.q), half: [o.shape[0] / 2, o.shape[2] / 2], top: T.p[1] + o.shape[1] };
        });
    const floor = (x, z, y) =>
      tops.reduce((best, { T, q, half, top }) => {
        const p = carry(q, [x - T.p[0], 0, z - T.p[2]]);
        return top <= y + 0.03 && Math.abs(p[0]) <= half[0] && Math.abs(p[2]) <= half[1]
          ? Math.max(best, top)
          : best;
      }, 0);
    const u = long(go) < 1 ? [0, 0, 0] : go,
      step = 1 / 240,
      path = [[...v.slice(0, 3)]];
    let [x, y, z] = v,
      up = u[1];
    for (let i = 0; i < 960; i++) {
      const ground = floor(x, z, y - low) + low;
      if (y <= ground + 1e-6) break;
      x += u[0] * step;
      z += u[2] * step;
      up -= 9.81 * step;
      y += up * step;
      const g = floor(x, z, y - low - up * step) + low;
      if (y < g) y = g;
      path.push([x, y, z]);
    }
    return (t) => {
      const k = Math.min(path.length - 1, Math.max(0, (t - t0) / step)),
        i = Math.floor(k),
        a = path[i],
        b = path[Math.min(path.length - 1, i + 1)];
      return [...a.map((n, c) => n + (b[c] - n) * (k - i)), ...v.slice(3)];
    };
  };
  const stretch = (m, t) => {
    const K = plan.keys.get(m),
      i = K.findLastIndex((k) => k.by && k.t <= t + 1e-9);
    if (i < 0) return { K, i };
    const next = K[i + 1];
    return { K, i, k: K[i], until: next ? next.t : Infinity };
  }; // the next row of a thing in a hand is the one in which that hand lets go, or another hand takes it
  const heldBy = (m, t) => {
    const c = plan.curves.get(m);
    if (typeof c === 'function') return undefined;
    const s = stretch(m, t);
    return s.k && t <= s.until + 1e-9 ? s.k.by : undefined;
  };
  const poseAt = (t, live) => {
    const had = new Map();
    return (m) => {
      if (had.has(m)) return had.get(m);
      let T;
      if (typeof plan.curves.get(m) === 'function') T = lies(plan.value(m, t));
      else {
        const { K, i, k, until } = stretch(m, t),
          hand = (A, s) =>
            live && s >= t - 1e-9
              ? live.get(A)
              : done[Math.min(done.length - 1, Math.max(0, Math.round(s * rate)))].hands.find(
                  (h) => h.arm === A,
                ).move;
        if (!k) {
          const first = K.findIndex((x) => x.by);
          T = lies(curve(K.slice(0, first + 1))(t));
        } else {
          const id = `${m.name} ${i}`;
          if (!taken.has(id)) {
            const H = hand(k.by, k.t),
              lay = i ? poseJust(m, K, i) : m.placed ? lies(k.v) : undefined,
              rel = lay
                ? onto(back(H), lay)
                : at(
                    match(
                      [0, 1, 0],
                      [0, 0, 1],
                      k.by.axes.bar,
                      unit(square(k.by.axes.palm, k.by.axes.bar)),
                    ),
                    k.by.grip,
                  );
            taken.set(id, { rel });
            if (lay) {
              const g = put(back(lay), put(H, k.by.grip)),
                d = Array.isArray(m.shape)
                  ? Math.hypot(
                      ...[g[0], g[1] - m.shape[1] / 2, g[2]].map((x, c) =>
                        Math.max(0, Math.abs(x) - m.shape[c] / 2),
                      ),
                    )
                  : Math.max(0, long(g) - m.shape);
              if (d > 0.05)
                tell(
                  `reach: ${k.by.hand.name} takes up ${m.name} without touching it, the middle of the fist is this far from it`,
                  d * 1000,
                  k.t,
                );
            }
          }
          const had_ = taken.get(id);
          if (t <= until + 1e-9) T = onto(hand(k.by, t), had_.rel);
          else {
            had_.own ??= (() => {
              const last = K.findIndex((x, j) => j > i && x.by),
                part = K.slice(i + 1, last < 0 ? undefined : last + 1).filter((x) => !x.free),
                list = [{ t: until, v: angles(onto(hand(k.by, until), had_.rel)) }];
              if (!part.some((x) => !x.by))
                return falls(
                  m,
                  until,
                  list[0].v,
                  minus(
                    onto(hand(k.by, until), had_.rel).p,
                    onto(hand(k.by, until - 1 / rate), had_.rel).p,
                  ).map((x) => x * rate),
                );
              for (const x of part)
                list.push({
                  ...x,
                  v: (x.by ? list.at(-1).v : x.v).map((n, c) =>
                    Number.isNaN(n) ? list.at(-1).v[c] : n,
                  ),
                });
              return curve(list);
            })();
            T = lies(had_.own(t));
          }
        }
      }
      had.set(m, T);
      return T;
    };
  };
  /** Where a thing lay when a hand took it up: at the end of the rows before. */
  const poseJust = (m, K, i) => {
    const before = K.findLastIndex((x, j) => j < i && x.by);
    if (before < 0) return lies(K[i].v);
    const o = taken.get(`${m.name} ${before}`);
    return o?.own
      ? lies(o.own(K[i].t))
      : onto(done.at(-1).hands.find((h) => h.arm === K[before].by).move, o.rel);
  };
  const lefty = man.things.some((m) => plan.keys.get(m)?.some((k) => k.by === man.leftArm));
  const go = (gives) => {
    done.length = 0;
    taken.clear();
    times.forEach((t, i) => {
      done.push(frameAt(t, i, gives));
    });
    return [...done];
  };
  const frameAt = (t, i, gives) => {
    const held = new Map(),
      pose = poseAt(t, held);
    const turns = new Map(),
      root = rootAt(H[i], need[i]),
      frame = { t, turns, root, feet: [], hands: [], lowered: need[i] };
    // 2. Legs. The knee looks where the foot points, a little less far out; the thigh turns with it.
    sides.forEach(([L], s) => {
      const f = feet[s][i],
        { thigh, shin, foot, toes } = L.leg,
        j = put(root, thigh.a);
      const at_ = (pitch) => {
        const F = standFoot(L.sole, [f.v[0], 0, f.v[2]], f.v[3], pitch, f.v[1]),
          d = unit(minus(F.ankle, j));
        const yaw = H[i][3] + 0.7 * (f.v[3] * L.side - H[i][3]),
          lead = carry(after(shortest(DOWN, d), about([0, 1, 0], yaw)), [0, 0, 1]),
          side = f.v[9] > 0 ? mix(lead, f.v.slice(6, 9), f.v[9]) : lead;
        const r = reach(L.limb, j, F.ankle, side);
        return { F, r, tips: split(after(undo(lower(L.limb, r)), F.turn), [1, 0, 0]).twist };
      };
      let pitch = f.pitch,
        now = at_(pitch);
      const over = () =>
        now.tips > ANKLE.down ? ANKLE.down - now.tips : now.tips < -ANKLE.up ? -ANKLE.up - now.tips : 0;
      if (!f.down)
        for (let k = 0; k < 6 && Math.abs(over()) > 0.2; k++) {
          pitch += over();
          now = at_(pitch);
        } // in the air the foot gives way to its ankle
      else if (Math.abs(over()) > 0.5) {
        const name = `ankle of ${L.foot.name}`,
          much = Math.abs(now.tips);
        if (much > (bent.get(name)?.much ?? 0))
          bent.set(name, { much, t, most: now.tips > 0 ? ANKLE.down : ANKLE.up });
      }
      const { F, r } = now;
      let up = r.turn;
      if (!turnThigh) up = after(root.q, split(after(undo(root.q), r.turn), thigh.way).swing);
      const since = plan.keys.get(L.foot)?.findLast((k) => k.t < t - 1e-6)?.how;
      if (r.miss > 0.0005 && since !== 'passes')
        tell(
          `reach: ${L.foot.name} is ${r.near ? 'too near to' : 'too far from'} the hip`,
          r.miss * 1000,
          t,
        );
      turns.set(thigh, after(undo(root.q), up));
      turns.set(shin, turnThigh ? about(L.limb.line, r.bend) : after(undo(up), lower(L.limb, r)));
      turns.set(foot, after(undo(lower(L.limb, r)), F.turn));
      turns.set(toes, after(undo(F.turn), F.toes));
      frame.feet.push({
        down: f.down,
        pitch,
        bend: r.bend,
        place: f.v.slice(0, 3),
        height: f.v[1],
        turn: f.v[3],
      });
    });
    for (const [b, list] of man.hinged)
      turns.set(
        b,
        list.reduce((q, h) => after(q, about(h.about, plan.value(man.hinges.get(h), t)[0])), STILL),
      );
    // 3. The trunk: waist and chest share the way from the hips to where the chest looks. The neck turns half of the way to what he looks at.
    const c = plan.value(man.chest, t),
      rel = after(undo(root.q), stance(c[0], c[1], c[2])),
      half = share(rel, 0.5);
    turns.set(waist, half);
    turns.set(chest, after(undo(half), rel));
    const end = (b) => {
        let m = root;
        const line = [];
        for (let p = b; p.parent; p = p.parent) line.unshift(p);
        for (const p of line) {
          const q = turns.get(p) ?? STILL;
          m = onto(m, at(q, minus(p.a, carry(q, p.a))));
        }
        return m;
      },
      C = end(chest);
    const look = minus(plan.value(man.neck, t), put(C, neck.a)),
      to = stance(
        (Math.atan2(look[0], look[2]) * 180) / Math.PI,
        (-Math.atan2(look[1], Math.hypot(look[0], look[2])) * 180) / Math.PI,
      ),
      nq = after(undo(C.q), to),
      ns = size(nq);
    turns.set(neck, share(nq, Math.min(0.5, 45 / (ns || 1))));
    const worn = (part) => {
      const w = man.parts.get(part);
      if (!w) throw new Error('a hand can only go to a part that is put against something he wears');
      return onto(end(w.bone), w.rest);
    };
    // 4. Arms: the right one first, because what it holds may carry the left hand.
    for (const A of lefty ? [man.leftArm, man.rightArm] : [man.rightArm, man.leftArm]) {
      const { collar, upper, fore, hand } = bonesOf(A, man),
        val = (m) => plan.value(m, t)[0],
        lead = plan.led.get(A)?.(t)[0] ?? 0,
        parts = [];
      let goal,
        needs = 0,
        _clear = 9,
        _high = 0;
      const shoulder = (way) => {
        const up = way[1] > 0 ? 24 * way[1] : 5 * way[1],
          on = way[2] > 0 ? 15 * way[2] : 8 * way[2];
        return after(
          about(cross(collar.way, [0, 0, 1]), on),
          about(cross(collar.way, [0, 1, 0]), up + val(A.shrug)),
        );
      };
      if (lead < 1) {
        const u = after(
          after(about(A.arm.lift.about, val(A.lift)), about(A.arm.swing.about, val(A.swing))),
          about(A.arm.roll.about, val(A.roll)),
        );
        parts.push([
          shoulder(carry(u, upper.way)),
          u,
          after(about(A.arm.elbow.about, val(A.elbow)), about(A.arm.turn.about, val(A.turn))),
          about(A.arm.hand.nod.about, val(A.hand.nod)),
        ]);
      }
      if (lead > 0) {
        const path = plan.curves.get(A.hand),
          g = curve(
            path.keys.map((k) => ({ ...k, v: inRoom(k, C, held, pose, worn) })),
            path.round,
            [3, 7, 11, 15],
          )(t),
          P = g.slice(0, 3),
          told = (k) =>
            g[k + 3] > 0.02 ? { way: unit(g.slice(k, k + 3)), much: Math.min(1, g[k + 3]) } : undefined;
        goal = P;
        const k = shoulder(carry(undo(C.q), unit(minus(P, put(C, collar.a))))),
          K = onto(C, at(k, minus(collar.a, carry(k, collar.a)))),
          S = put(K, upper.a),
          thumb = told(11),
          palm = told(3),
          fingers = told(7),
          elbow = told(15);
        const plain = carry(C.q, [0.5 * A.side, -1, -0.45]),
          told0 = elbow ? mix(plain, elbow.way, elbow.much) : plain,
          axis = unit(minus(P, S)),
          out = carry(C.q, [A.side, 0, 0]),
          sign = gives || dot(carry(about(axis, 10), told0), out) > dot(told0, out) ? 1 : -1,
          turned = (d) => carry(about(axis, sign * d), told0),
          side = turned(gives?.get(A)[i] ?? 0);
        let R = after(C.q, shortest([A.side, 0, 0], [0, 0, 1])),
          r,
          E;
        const plainHand = !thumb && !palm && !fingers;
        if (plainHand) {
          r = reach(A.whole, S, P, side);
          E = R = lower(A.whole, r);
        } else
          for (let round = 0; round < 8; round++) {
            // the wrist depends on how the hand is turned, and that on the forearm
            r = reach(A.limb, S, minus(P, carry(R, minus(A.grip, hand.palm.a))), side);
            E = lower(A.limb, r);
            let Q = E;
            const one = thumb ?? palm ?? fingers;
            if (one) {
              const rest =
                  one === thumb
                    ? A.holding || path.keys.some((k) => k.on instanceof Held)
                      ? A.axes.bar
                      : A.axes.thumb
                    : one === palm
                      ? A.axes.palm
                      : A.axes.fingers,
                line = carry(E, fore.way),
                two =
                  one !== palm && palm
                    ? [A.axes.palm, palm.way]
                    : one !== fingers && fingers
                      ? [A.axes.fingers, fingers.way]
                      : undefined;
              const full = two
                ? match(rest, unit(square(two[0], rest)), one.way, unit(square(two[1], one.way)))
                : (() => {
                    const free = square(carry(E, rest), line),
                      want = square(one.way, line),
                      tw =
                        long(free) > 0.1 && long(want) > 0.1
                          ? Math.max(-85, Math.min(85, angle(carry(E, rest), one.way, line)))
                          : 0,
                      N = after(about(line, tw), E);
                    return after(shortest(carry(N, rest), one.way), N);
                  })();
              Q = between(E, full, one.much);
            }
            R = round ? between(R, Q, 0.8) : Q;
          }
        if (!plainHand) {
          r = reach(A.limb, S, minus(P, carry(R, minus(A.grip, hand.palm.a))), side);
          E = lower(A.limb, r);
        }
        const Q = after(undo(E), R),
          back = split(undo(Q), fore.way),
          twist = -back.twist; // the forearm turns first, then the wrist bends
        // 5. Where the forearm would go through the trunk, the elbow turns outward about the line from shoulder to hand, no further than it must.
        {
          const wrist = minus(P, carry(R, minus(A.grip, hand.palm.a))),
            frames = [
              { m: C, from: chest.a[1] },
              { m: end(waist), from: waist.a[1] },
              { m: root, from: -9 },
            ],
            free = (d, all = true) => {
              const e = plus(S, carry(reach(A.limb, S, wrist, turned(d)).turn, A.limb.t));
              return Math.min(
                ...(all ? [0.05, 0.25, 0.45, 0.65, 0.85, 1] : [0.05, 0.25, 0.45, 0.65]).map((k) =>
                  room(man.trunk, frames, mix(e, wrist, k), 0.046 - 0.016 * k + (man.padded ?? 0)),
                ),
                ...[0.7, 0.9].map((k) =>
                  room(man.trunk, frames, mix(S, e, k), 0.05 + (man.padded ?? 0)),
                ),
              );
            };
          _clear = free(gives?.get(A)[i] ?? 0);
          _high = plus(S, carry(r.turn, A.limb.t))[1] - S[1];
          if (!gives) {
            // only what the elbow can change counts: a wrist that lies close to him stays there however the elbow turns, and no turn would ever be enough. Of those that do as well the smallest is taken, or the choice jumps from frame to frame.
            const F = Array.from({ length: 34 }, (_, k) => free(3 * k, false)),
              enough = Math.min(0, Math.max(...F) - 0.002),
              k = F.findIndex((f) => f >= enough);
            needs = sign * lead * (k > 0 ? 3 * (k - 1 + (enough - F[k - 1]) / (F[k] - F[k - 1])) : 0);
          }
        }
        const now = path.keys.findLastIndex((k) => k.t < t - 1e-6);
        if (r.miss > 0.0005 && lead === 1 && path.keys[now]?.how !== 'passes')
          tell(
            `reach: the place of ${A.hand.name} is ${r.near ? 'too near to' : 'too far from'} the shoulder`,
            r.miss * 1000,
            t,
          );
        parts.push([
          k,
          after(undo(K.q), r.turn),
          after(about(A.limb.line, r.bend), about(fore.way, twist)),
          undo(back.swing),
        ]);
      }
      const e = parts.length > 1 ? parts[0].map((q, x) => between(q, parts[1][x], lead)) : parts[0];
      [collar, upper, fore, hand.palm].forEach((b, x) => {
        turns.set(b, e[x]);
      });
      held.set(A, end(hand.palm));
      const shut = val(A.hand.fist);
      for (const { move, degrees } of hand.fist) {
        const late =
          hand.thumb.near === move.bone || hand.thumb.mid === move.bone || hand.thumb.tip === move.bone
            ? Math.max(0, (shut - 0.3) / 0.7)
            : shut;
        turns.set(move.bone, about(move.about, degrees * late));
      }
      const wrist = size(e[3]),
        twist = split(undo(e[2]), fore.way).twist;
      if (gives || !giveWay)
        for (const [what, much] of [
          ['wrist', wrist],
          ['forearm', Math.abs(twist)],
        ]) {
          const name = `${what} of ${A.hand.name}`;
          if (much > FAR[what] + 0.5 && much > (bent.get(name)?.much ?? 0))
            bent.set(name, { much, t, most: FAR[what] });
        }
      frame.hands.push({
        arm: A,
        holds: man.things.find((m) => heldBy(m, t) === A),
        elbow:
          size(e[2]) &&
          Math.abs(split(undo(after(undo(after(end(upper).q, STILL)), end(fore).q)), A.limb.line).twist),
        needs,
        shut,
        move: held.get(A),
        grip: put(held.get(A), A.grip),
        lead,
        goal,
        wrist,
        twist,
        with:
          lead > 0
            ? ((() => {
                const K = plan.curves.get(A.hand).keys,
                  j = K.findLastIndex((k) => k.t <= t + 1e-6),
                  on = K[Math.max(0, j)].on;
                return on?.kind === 'thing' && (K[j + 1] ? K[j + 1].on : on) === on ? on : undefined;
              })() ?? man.things.find((m) => heldBy(m, t) === A))
            : man.things.find((m) => heldBy(m, t) === A),
      });
    }
    frame.hands.sort((a, b) => (a.arm === man.rightArm ? 0 : 1) - (b.arm === man.rightArm ? 0 : 1));
    for (const m of man.things) if (heldBy(m, t)) pose(m);
    return frame;
  };
  let frames = go();
  const gives = new Map(
      frames[0].hands.map((h, x) => [
        h.arm,
        ((one) => one(1).map((v, i) => v - one(-1)[i]))((way) =>
          spread(
            frames.map((f) => Math.max(0, way * f.hands[x].needs)),
            plan.repeats,
            CALM,
          ),
        ),
      ]),
    ),
    gave = Math.max(...[...gives.values()].flat().map(Math.abs));
  if (giveWay) frames = go(gives);
  for (const [what, { much, t }] of worst)
    faults.push(`${what}, ${much.toFixed(1)} mm at ${t.toFixed(2)} s`);
  for (const [what, { much, t, most }] of bent)
    faults.push(
      `limit: the ${what} goes to ${much.toFixed(0)} degrees at ${t.toFixed(2)} s, ${most} is as far as a person can`,
    );
  return { plan, frames, faults, times, rate, pose: poseAt, lowered: Math.max(...need), lowest, gave };
}
/** The place of a hand in the room, now: it may go along with the chest, or lie on something that the other hand holds. */
function inRoom({ v, on }, C, held, pose, worn) {
  if (on?.things) {
    const G = worn(on),
      o = [...put(G, v.slice(0, 3))];
    for (const k of [3, 7, 11]) o.push(...carry(G.q, v.slice(k, k + 3)), v[k + 3]);
    o.push(...carry(C.q, v.slice(15, 18)), v[18]);
    return o;
  } // on a part that he wears; an elbow is always told as seen from the chest
  if (on?.kind === 'thing') C = pose(on);
  if (!on) return v;
  if (on instanceof Held) {
    const B = held.get(on.hand);
    return [
      ...put(B, plus(on.at0, on.line, v[0])),
      ...v.slice(3, 11),
      ...carry(B.q, on.line),
      1,
      ...v.slice(15),
    ];
  }
  const o = [...put(C, v.slice(0, 3))];
  for (const k of [3, 7, 11, 15]) o.push(...carry(C.q, v.slice(k, k + 3)), v[k + 3]);
  return o;
}
/** The bones of an arm by name. Its collar bone hangs on the trunk, the rest hang in a row. */
function bonesOf(A, _man) {
  const { upper, fore, hand } = A.arm,
    collar = upper.parent;
  return { collar, upper, fore, hand };
}
