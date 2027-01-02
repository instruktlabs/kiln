import { held, putBack } from '../engine/words.mjs';

// When a second hand later joins the blade the solver aims its grip axis, rather than its bare thumb.
function restAxis({ bar, thumb, fingers }) {
  const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0),
    y = dot(bar, thumb),
    f = fingers.map((x, i) => x - dot(fingers, thumb) * thumb[i]);
  const along = dot(bar, f) / Math.hypot(...f) / Math.hypot(0.87, 0.5);
  return [-0.87 * along, y, 0.5 * along];
}
/** At ease: all his weight on his left leg, so that hip is up and the shoulder over it down; the other leg is loose. One hand rests on the scabbard and tips the hilt forward, the other hangs. */
export const ease = (
  { hips, chest, neck, leftLeg, rightLeg, leftArm, rightArm, knight: { sword, tilt, swing } },
  shared = false,
) => [
  leftLeg.foot.to([0.085, 0, -0.03], { turn: 10 }),
  rightLeg.foot.to([-0.18, 0, 0.13], { turn: 32 }),
  hips.to([0.058, 0.944, 0], { turn: -10, lean: 0, tilt: -7 }),
  chest.to({ turn: 2, lean: 3, tilt: 4 }),
  neck.to([-0.7, 1.66, 4]),
  tilt.to(24),
  swing.to(4),
  leftArm.hand.to(sword.here([0, -0.06, 0]), {
    thumb: shared ? restAxis(leftArm.axes) : '+y',
    fingers: [-0.87, 0, 0.5],
  }),
  leftArm.hand.fist.to(0.5),
  rightArm.lift.to(-72),
  rightArm.swing.to(6),
  rightArm.elbow.to(16),
  rightArm.turn.to(12),
  rightArm.hand.fist.to(0.3),
];
/** He breathes, and while he breathes out a little of his weight goes over to the other leg and comes back. */
export function stand(man) {
  const { clip, hips, chest, leftArm, rightArm } = man;
  clip(
    'stand',
    [
      [0, ease(man), leftArm.shrug.to(0), rightArm.shrug.to(0)], // said here too: in a clip that goes round, what only a later row names has that value all the time
      [
        1.5,
        chest.to({ turn: 3, lean: 0.5, tilt: 4.4 }),
        leftArm.shrug.to(2.5),
        rightArm.shrug.to(2.5),
        rightArm.lift.to(-70.5).late(0.15),
      ],
      [
        2.4,
        hips.to([0.04, 0.941, 0.01], { turn: -8, lean: 0, tilt: -5 }),
        chest.to({ turn: 4, lean: 3, tilt: 3 }).late(0.1),
      ],
      [4],
    ],
    { repeats: true, settle: [] },
  );
}

// How he draws: so far the sword is out of the scabbard, in metres, then the scabbard (hilt to the front, hilt to the middle), the turn of his hips, turn, lean and tilt of his chest,
// where his right elbow points and how his fist lies round the hilt. His shoulders turn first and bring the right one forward: so the arm goes round the breastplate. Found with tools/solve-draw.mjs: no wrist bends by more than 53 degrees.
export const draw = [
  [0, [60, -3], 2, [42, -6, -10], [0.02, 0.05, 0.18], 41],
  [0.2, [50, -2], 9, [42, -3, -8], [-0.08, 0.01, 0.31], 50],
  [0.4, [50, 6], 19, [41, 3, -4], [-0.28, -0.01, 0.39], 46],
  [0.6, [56, 17], 29, [42, 9, 0], [-0.5, -0.15, 0.21], 43],
  [0.78, [50, 18], 32, [42, 9, 2], [-0.74, 0.13, 0.2], 48],
];

/** One row of the draw. */
export const pulls =
  ({ hips, chest, rightArm, leftArm, knight: { sword, tilt, swing } }) =>
  ([out, scabbard, turn, trunk, elbow, roll]) => [
    hips.to([0, 0.9, -0.18], { turn, lean: 5 }),
    chest.to({ turn: trunk[0], lean: trunk[1], tilt: trunk[2] }),
    tilt.to(scabbard[0]),
    swing.to(scabbard[1]),
    rightArm.hand.to(sword.here([0, 0.056 + out, 0]), {
      thumb: '-y',
      fingers: [Math.cos((roll * Math.PI) / 180), 0, Math.sin((roll * Math.PI) / 180)],
      elbow,
    }),
    leftArm.hand.to(sword.here([0, -0.06, 0]), { thumb: '+y', fingers: '-x' }),
  ];

/** He steps back with his right foot, takes the scabbard in his left hand and the hilt in his right, draws, and stands on guard with both hands on the sword. */
export function toArms(man) {
  const { clip, hips, chest, neck, rightLeg, leftLeg, leftArm, rightArm } = man,
    { sword, tilt, swing } = man.knight,
    blade = rightArm.hand.holds();
  const fists = (right, left) => [rightArm.hand.fist.to(right), leftArm.hand.fist.to(left)];
  const row = pulls(man);
  clip(
    'to arms',
    [
      [0, ease(man, true)],
      [0.3, hips.to([0.05, 0.94, 0], { turn: -2, lean: 3, tilt: -3 })],
      [
        0.95,
        rightLeg.foot.to([-0.17, 0, -0.44], { turn: 48 }),
        leftLeg.foot.to([0.11, 0, -0.03], { turn: 4 }),
        neck.to([0, 1.6, 4]),
        row(draw[0]),
        fists(0.55, 0.6),
      ],
      [1.1, row(draw[0]), fists(0.92, 0.7), held(sword.blade, man.body.right.hand)],
      ...draw.slice(1).map((r, i) => [1.34 + 0.16 * i, row(r)]),
      [
        2,
        rightArm.hand.to([-0.05, 1.42, 0.5], {
          thumb: [0.45, -0.25, 0.86],
          fingers: [-0.45, 0.75, 0.48],
          elbow: [-0.75, 0.1, 0.2],
        }),
      ], // the point comes out and swings over before his chest, never before his face
      [
        2.2,
        tilt.to(6),
        swing.to(16),
        hips.to([0, 0.895, -0.18], { turn: 4, lean: 5 }),
        chest.to({ turn: -11, lean: 5 }),
        rightArm.hand.to([-0.29, 1.42, 0.45], {
          thumb: [0.38, 0.66, 0.65],
          fingers: [-0.88, 0.03, 0.48],
          elbow: [-0.66, 0.03, 0.23],
        }),
        leftArm.hand.to([0.16, 1.06, 0.14]),
        fists(0.92, 0.3),
      ],
      [
        2.8,
        tilt.to(4),
        swing.to(18),
        hips.to([0, 0.885, -0.18], { turn: -18, lean: 5 }),
        chest.to({ turn: -12, lean: 8 }),
        rightArm.hand.to([-0.06, 1.05, 0.2], { thumb: [0.1, 0.62, 0.77], fingers: [0.72, -0.56, 0.4] }),
        leftArm.hand.to(blade.at(-0.087)),
        fists(0.92, 0.9),
      ],
      [3.6],
    ],
    { settle: [0.6, 1.1, 1.3, 1.5, 1.66, 1.82, 2, 2.2, 2.8] },
  );
}

// One step of his walk and one of his run: `mirrored` adds the other one.
const WALK = 1.06,
  PACE = 1.35 * WALK,
  RUN = 0.7,
  STRIDE = 3.3 * RUN; // seconds for two steps, and metres
const walks = ({ hips, leftLeg: left, rightLeg: right }, chest) => {
  const t = (share) => share * WALK,
    z = (share, more = 0) => share * PACE + more,
    L = [0.06, 0, 0.213 * PACE],
    R = [-0.06, 0, -0.287 * PACE];
  return [
    [0, left.foot.to(L, { toe: 0.08 }), right.foot.to(R, { heel: 0.066 }), ...chest],
    [
      t(0.065),
      left.foot.to(L),
      hips.to([0.005, 0.915, z(0.065, 0.006)], { turn: -4, lean: 3, tilt: -2.5 }),
    ],
    [t(0.105), right.foot.to(R, { heel: 0.171 })],
    [t(0.15), right.foot.to([-0.063, 0.012, -0.235 * PACE], { heel: 0.185 })],
    [t(0.175), hips.to([0.019, 0.946, z(0.175, 0.01)], { turn: -2, lean: 3, tilt: -4.5 })],
    [t(0.22), right.foot.to([-0.065, 0.025, -0.035 * PACE], { heel: 0.145 })],
    [t(0.25), hips.to([0.024, 0.951, z(0.25, 0.002)], { turn: 0.5, lean: 3, tilt: -4 })],
    [t(0.3), right.foot.to([-0.065, 0.015, 0.29 * PACE], { heel: 0.05 }), left.foot.to(L)],
    [t(0.4), right.foot.to([-0.062, 0.02, 0.57 * PACE], { toe: 0.045 })],
    [t(0.425), hips.to([0.015, 0.936, z(0.425, -0.012)], { turn: 4, lean: 3, tilt: -1.5 })],
    [t(0.5)],
  ];
};
const runs = ({ hips, neck, leftLeg: left, rightLeg: right }, chest) => {
  const t = (share) => share * RUN,
    z = (share, more = 0) => share * STRIDE + more,
    L = [0.035, 0, 0.3]; // on the ground for 0.17 of the round on each foot, and a little more
  return [
    [
      0,
      left.foot.to(L, { toe: 0.03 }),
      right.foot.to([-0.05, 0.15, z(0, -0.47)], { heel: 0.2 }),
      hips.to([0.01, 0.885, z(0, 0)], { turn: -8, lean: 9, tilt: -2 }),
      neck.to([0, 1.6, 6]),
      ...chest,
    ],
    [t(0.05), left.foot.to(L)],
    [
      t(0.12),
      hips.to([0.022, 0.855, z(0.12)], { turn: -3, lean: 10, tilt: -4 }),
      right.foot.to([-0.05, 0.19, z(0.12, -0.16)], { heel: 0.2 }),
    ],
    [
      t(0.22),
      left.foot.to(L, { heel: 0.06 }),
      right.foot.to([-0.05, 0.175, z(0.22, 0.14)], { heel: 0.12 }),
    ],
    [
      t(0.34),
      left.foot.to(L, { heel: 0.16 }),
      hips.to([0.012, 0.902, z(0.34)], { turn: 6, lean: 9, tilt: 1 }),
      right.foot.to([-0.045, 0.22, z(0.34, 0.42)], { heel: 0.02 }),
    ],
    [
      t(0.43),
      hips.to([0, 0.925, z(0.43)], { turn: 8, lean: 9, tilt: 1 }),
      right.foot.to([-0.04, 0.1, z(0.43, 0.42)], { toe: 0.05 }),
    ],
    [t(0.5)],
  ];
};
/** He walks with the sword in its scabbard. His left arm hangs beside a hilt, so it swings less and stays a little further out. */
export function walk(man) {
  const { clip, chest, leftArm, rightArm } = man,
    { tilt, swing } = man.knight,
    t = (share) => share * WALK;
  clip(
    'walk',
    walks(man, [
      chest.to({ turn: 5, lean: 4 }).late(0.03),
      leftArm.swing.to(-20).late(0.03),
      leftArm.elbow.to(11).late(0.08),
      rightArm.swing.to(9).late(0.03),
      rightArm.elbow.to(26).late(0.08),
      leftArm.lift.to(-70),
      rightArm.lift.to(-70),
    ]),
    {
      repeats: true,
      mirrored: 0.015,
      travels: [0, 0, PACE],
      settle: [],
      except: [
        [
          0,
          leftArm.swing.to(-13).late(0.05),
          leftArm.elbow.to(18).late(0.1),
          leftArm.lift.to(-64),
          tilt.to(9),
          swing.to(7),
        ],
        [t(0.15), tilt.to(5)],
        [t(0.425), tilt.to(9)],
        [t(0.5), leftArm.swing.to(6).late(0.05), leftArm.elbow.to(24).late(0.1), leftArm.lift.to(-64)],
        [t(0.65), tilt.to(5)],
        [t(0.925), tilt.to(9)],
      ],
    },
  );
}
const beats = ({ tilt, swing }, high, low) => [
  [0, tilt.to(high), swing.to(8)],
  [0.12 * RUN, tilt.to(low)],
  [0.43 * RUN, tilt.to(high)],
  [0.62 * RUN, tilt.to(low)],
  [0.93 * RUN, tilt.to(high)],
];
const pumps = ({ chest, leftArm, rightArm }) => [
  chest.to({ turn: 11, lean: 11 }).late(0.02),
  rightArm.swing.to(24).late(0.02),
  rightArm.elbow.to(95).late(0.04),
  leftArm.swing.to(-34).late(0.02),
  leftArm.elbow.to(78).late(0.04),
  leftArm.lift.to(-66),
  rightArm.lift.to(-70),
  ...[leftArm, rightArm].flatMap((a) => [a.hand.fist.to(0.55), a.turn.to(30)]),
];
/** He runs, the sword in its scabbard: on one foot, in the air, on the other. */
export const run = (man) =>
  man.clip('run', runs(man, pumps(man)), {
    repeats: true,
    mirrored: true,
    travels: [0, 0, STRIDE],
    settle: [],
    except: beats(man.knight, 20, 12),
  });

const taken = (man) => held(man.knight.sword.blade, man.body.right.hand);
/** On guard: the place where the draw ends and every blow begins. */
const guard = (man, blade) => {
  const {
    hips,
    chest,
    neck,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    knight: { tilt, swing },
  } = man;
  return [
    rightLeg.foot.to([-0.17, 0, -0.44], { turn: 48 }),
    leftLeg.foot.to([0.11, 0, -0.03], { turn: 4 }),
    neck.to([0, 1.6, 4]),
    tilt.to(4),
    swing.to(18),
    hips.to([0, 0.885, -0.18], { turn: -18, lean: 5 }),
    chest.to({ turn: -12, lean: 8 }),
    rightArm.hand.to([-0.06, 1.05, 0.2], { thumb: [0.1, 0.62, 0.77], fingers: [0.72, -0.56, 0.4] }),
    leftArm.hand.to(blade.at(-0.087)),
    rightArm.hand.fist.to(0.92),
    leftArm.hand.fist.to(0.9),
  ];
};
/** He waits on guard, breathes, and lets his weight go from leg to leg. */
export function onGuard(man) {
  const { clip, hips, chest, rightArm } = man,
    blade = rightArm.hand.holds();
  clip(
    'guard',
    [
      [0, guard(man, blade), taken(man)],
      [
        1.2,
        hips.to([0.012, 0.879, -0.165], { turn: -17, lean: 5.5 }),
        chest.to({ turn: -11, lean: 7, tilt: 0.8 }),
        rightArm.hand.to([-0.055, 1.064, 0.205], {
          thumb: [0.1, 0.65, 0.75],
          fingers: [0.72, -0.53, 0.44],
        }),
      ],
      [
        2.1,
        hips.to([-0.01, 0.883, -0.19], { turn: -19, lean: 5 }),
        chest.to({ turn: -12.5, lean: 8.5 }),
      ],
      [3.2],
    ],
    { repeats: true, settle: [] },
  );
}
/** The same legs, and above them he stays on guard. */
export function walkArmed(man) {
  const { clip, chest, leftArm, rightArm } = man,
    { tilt, swing } = man.knight,
    blade = rightArm.hand.holds();
  clip('walk armed', walks(man, [chest.to({ turn: 2, lean: 7 }).late(0.03)]), {
    repeats: true,
    mirrored: 0.015,
    travels: [0, 0, PACE],
    settle: [],
    except: [
      [
        0,
        taken(man),
        chest.to({ turn: -8, lean: 8 }).late(0.03),
        rightArm.hand.to([0.035, 1.12, 0.39], {
          thumb: [0.2, 0.68, 0.7],
          fingers: [0.7, -0.56, 0.4],
          with: chest,
        }),
        leftArm.hand.to(blade.at(-0.087)),
        rightArm.hand.fist.to(0.92),
        leftArm.hand.fist.to(0.9),
        tilt.to(5),
        swing.to(15),
      ],
      [0.15 * WALK, tilt.to(2)],
      [0.425 * WALK, tilt.to(5)],
      [0.5 * WALK, chest.to({ turn: -13, lean: 8 }).late(0.03)],
      [0.65 * WALK, tilt.to(2)],
      [0.925 * WALK, tilt.to(5)],
    ],
  });
}
/** He charges: the sword high beside his shoulder, the free arm swings. */
export function runArmed(man) {
  const { clip, chest, rightArm } = man,
    [turn, , , ...arms] = pumps(man);
  const high = (place, thumb) =>
    rightArm.hand.to(place, {
      thumb,
      fingers: [0.2, 0.3, 0.93],
      elbow: [-0.8, -0.7, -0.1],
      with: chest,
    });
  clip('run armed', runs(man, [turn, ...arms]), {
    repeats: true,
    mirrored: true,
    travels: [0, 0, STRIDE],
    settle: [],
    except: [
      [
        0,
        taken(man),
        ...beats(man.knight, 12, 6)[0].slice(1),
        high([-0.3, 1.38, 0.2], [0.1, 0.94, -0.3]),
        rightArm.hand.fist.to(0.92),
      ],
      ...beats(man.knight, 12, 6).slice(1),
      [0.5 * RUN, high([-0.31, 1.35, 0.14], [0.1, 0.96, -0.24]), rightArm.hand.fist.to(0.92)],
    ],
  });
}
/** With one hand, from above his right shoulder down to his left. His rear foot passes the other one under the blow, and comes back. */
export function cut(man) {
  const { clip, hips, chest, rightLeg, leftArm, rightArm } = man,
    blade = rightArm.hand.holds();
  const hilt = (place, thumb, fingers, more) => rightArm.hand.to(place, { thumb, fingers, ...more }); // the fist goes where the edge looks
  const free = (place) => leftArm.hand.to(place, { with: chest, elbow: [1, -0.8, -0.3] }),
    rear = [-0.17, 0, -0.44],
    front = [-0.13, 0, 0.33];
  const top = (z) =>
    hilt([-0.22, 1.72, 0.2 + z], [-0.25, 0.55, -0.8], [0.1, 0.8, 0.6], {
      with: chest,
      elbow: [-1, -0.7, 0.2],
    });
  clip(
    'cut',
    [
      [0, guard(man, blade), taken(man)],
      [0.2, free([0.2, 1.24, 0.34]), leftArm.hand.fist.to(0.4)],
      [
        0.26,
        hips.to([-0.06, 0.9, -0.28], { turn: -30, lean: 1 }),
        chest.to({ turn: -37, lean: -3, tilt: -4 }),
        top(0),
      ],
      [0.34, rightLeg.foot.to(rear, { turn: 40, heel: 0.05 }), top(-0.01)],
      [0.56, rightLeg.foot.to(front, { turn: 10 }), hips.to([0.0, 0.83, 0.06], { turn: 16, lean: 8 })],
      [
        0.6,
        chest.to({ turn: 20, lean: 12, tilt: 2 }),
        hilt([0.0, 1.16, 0.7], [0.15, 0.35, 0.93], [0.3, -0.92, 0.3]).hits(),
        free([0.3, 1.2, 0.18]),
      ],
      [
        0.74,
        hilt([0.155, 0.85, 0.46], [0.4, -0.3, 0.87], [-0.119, -0.96, -0.22]),
        chest.to({ turn: 40, lean: 18, tilt: 3 }),
        hips.to([-0.01, 0.835, 0.095], { turn: 26, lean: 8 }),
      ],
      [
        0.9,
        rightLeg.foot.to(front, { turn: 10 }),
        hilt([0.16, 0.88, 0.48], [0.42, -0.21, 0.88], [-0.125, -0.965, -0.18]),
        chest.to({ turn: 36, lean: 15, tilt: 2 }),
        free([0.28, 1.2, 0.2]),
      ],
      [1.16, hips.to([0, 0.87, -0.04], { turn: 2, lean: 5 })],
      [1.5, guard(man, blade)],
    ],
    { marks: { hit: [0.55, 0.66] }, settle: [] },
  );
}
/** Back across with one hand, from his left to his right, out of the hips: both feet stay. */
export function slash(man) {
  const { clip, hips, chest, leftArm, rightArm } = man,
    blade = rightArm.hand.holds();
  const hilt = (place, thumb, fingers, more) => rightArm.hand.to(place, { thumb, fingers, ...more }),
    free = (place) => leftArm.hand.to(place, { with: chest, elbow: [1, -0.8, -0.3] });
  clip(
    'slash',
    [
      [0, guard(man, blade), taken(man)],
      [0.18, free([0.26, 1.16, 0.26]), leftArm.hand.fist.to(0.4)],
      [
        0.28,
        hips.to([0.05, 0.87, -0.14], { turn: 8, lean: 5 }),
        chest.to({ turn: 34, lean: 5 }),
        hilt([0.2, 1.34, 0.26], [0.35, 0.72, -0.6], [0.86, 0.0, 0.5]),
      ],
      [0.34, hilt([0.21, 1.35, 0.25], [0.37, 0.68, -0.63], [0.86, 0.0, 0.5])],
      [0.5, hips.to([0.01, 0.85, -0.13], { turn: -16, lean: 6 })],
      [
        0.54,
        chest.to({ turn: -14, lean: 9 }),
        hilt([-0.06, 1.24, 0.48], [0.72, 0.12, 0.68], [-0.68, 0.1, 0.72]).hits(),
        free([0.28, 1.1, 0.16]),
      ],
      [
        0.68,
        hilt([-0.42, 1.16, 0.29], [-0.2, 0.15, 0.97], [-0.95, -0.2, -0.16]),
        chest.to({ turn: -40, lean: 7 }),
        hips.to([0, 0.855, -0.15], { turn: -28, lean: 6 }),
      ],
      [
        0.8,
        hilt([-0.43, 1.13, 0.28], [-0.2, 0.2, 0.96], [-0.95, -0.25, -0.16]),
        free([0.24, 1.12, 0.22]),
      ],
      [1.25, guard(man, blade)],
    ],
    { marks: { hit: [0.49, 0.6] }, settle: [] },
  );
}
/** The draw the other way round: his left hand finds the scabbard, the point its mouth, and when the blade is home he lets go and steps up. */
export function sheathe(man) {
  const { clip, hips, chest, leftArm, rightArm } = man,
    { sword, tilt, swing } = man.knight,
    blade = rightArm.hand.holds(),
    row = pulls(man);
  const fists = (right, left) => [rightArm.hand.fist.to(right), leftArm.hand.fist.to(left)];
  clip(
    'sheathe',
    [
      [0, guard(man, blade), taken(man)],
      [
        0.55,
        tilt.to(6),
        swing.to(16),
        hips.to([0, 0.895, -0.18], { turn: 4, lean: 5 }),
        chest.to({ turn: -11, lean: 5 }),
        rightArm.hand.to([-0.29, 1.42, 0.45], {
          thumb: [0.38, 0.66, 0.65],
          fingers: [-0.88, 0.03, 0.48],
          elbow: [-0.66, 0.03, 0.23],
        }),
        leftArm.hand.to([0.16, 1.06, 0.14]),
        fists(0.92, 0.3),
      ],
      [
        0.8,
        rightArm.hand.to([-0.05, 1.42, 0.5], {
          thumb: [0.45, -0.25, 0.86],
          fingers: [-0.45, 0.75, 0.48],
          elbow: [-0.75, 0.1, 0.2],
        }),
      ],
      ...draw
        .slice(1)
        .toReversed()
        .map((r, i) => [1.05 + 0.18 * i, row(r), ...(i ? [] : [fists(0.92, 0.7)])]),
      [1.8, row(draw[0]), fists(0.92, 0.7)],
      [1.9, row(draw[0]), fists(0.8, 0.6), putBack(sword.blade)],
      [2.15, rightArm.hand.to([-0.05, 1.1, 0.22], { elbow: [-1, -0.6, -0.2] }), fists(0.3, 0.5)],
      [2.9, ease(man, true)],
    ],
    { settle: [] },
  );
}
