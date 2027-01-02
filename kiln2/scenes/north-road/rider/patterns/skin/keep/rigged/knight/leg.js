import { blend, bone, egg, loft, part, strand, wrap } from '../engine/words.mjs';
import { nail } from './looks.js';

/** A left leg from the hip down to the toes, standing. */
export function leg({ hip }) {
  const leg = part();
  const thigh = leg.add(bone(hip, hip.move([0.004, -0.44, 0.004])));
  const shin = leg.add(bone(thigh.to, thigh.to.move([0.004, -0.42, -0.012])));
  const foot = leg.add(bone(shin.to, shin.to.move([0.016, -0.054, 0.134])));
  const toes = leg.add(bone(foot.to, foot.to.move([0.006, -0.012, 0.062])));

  // How far down (0 hip, 1 knee, 2 ankle), then in millimetres outward, to the front, and how thick.
  const at = (s, x, z) => (s < 1 ? thigh.at(s) : shin.at(s - 1)).move([x / 1000, 0, z / 1000]);
  const muscle = (...rows) =>
    strand(rows.map(([s, x, z, r]) => [typeof s === 'number' ? at(s, x, z) : s, r / 1000]));
  const mm = (b, rows) =>
    rows.map(([s, x, z, ...r]) => [b.at(s).move([x / 1000, 0, z / 1000]), ...r.map((v) => v / 1000)]);
  const long = [
    loft(
      mm(thigh, [
        [-0.05, -2, -2, 75, 77, 75],
        [0.1, 3, -2, 86, 90, 85],
        [0.28, 4, 2, 84, 92, 85],
        [0.5, 3, 4, 74, 83, 74],
        [0.72, 2, 3, 60, 65, 59],
        [0.9, 0, 1, 49, 47, 47],
        [1.03, 0, 0, 47, 42, 44],
      ]),
    ),
    loft(
      mm(shin, [
        [-0.03, 0, 0, 47, 42, 45],
        [0.1, 0, -2, 46, 39, 49],
        [0.28, 1, -4, 48, 37, 60],
        [0.45, 1, -4, 43, 35, 55],
        [0.62, 1, -3, 34, 32, 42],
        [0.8, 0, -3, 28, 29, 33],
        [0.93, 0, -2, 28, 31, 34],
        [1.02, 0, 0, 30, 34, 34],
      ]),
    ),
  ];
  const muscles = [
    muscle([0.02, 16, 42, 24], [0.3, 6, 56, 36], [0.6, 2, 46, 32], [0.84, 0, 36, 15]), // stretches the knee: in the middle, outside, and the drop inside
    muscle([0.14, 40, 14, 32], [0.45, 38, 20, 40], [0.74, 29, 22, 31], [0.94, 22, 24, 14]),
    muscle([0.42, -22, 26, 26], [0.68, -28, 22, 29], [0.84, -28, 18, 26], [1, -23, 18, 12]),
    muscle([0.08, -30, -6, 38], [0.26, -30, -4, 40], [0.5, -28, -6, 25], [0.9, -30, -12, 12]), // inside, high up
    muscle(
      [0.1, 2, -32, 36],
      [0.42, 18, -38, 35],
      [0.72, 24, -32, 22],
      [0.96, 31, -26, 9],
      [1.08, 32, -14, 8],
    ), // bends it: two ropes that end beside the hollow of the knee
    muscle(
      [0.1, -12, -32, 36],
      [0.42, -16, -38, 35],
      [0.72, -22, -33, 22],
      [0.96, -29, -27, 9],
      [1.1, -25, -10, 8],
    ),
    muscle(
      [0.9, -18, -24, 14],
      [1.1, -20, -36, 26],
      [1.26, -22, -43, 32],
      [1.44, -16, -40, 22],
      [1.64, -5, -36, 11],
    ), // the calf, the inner half longer
    muscle(
      [0.9, 18, -24, 14],
      [1.08, 19, -36, 25],
      [1.22, 21, -42, 30],
      [1.38, 15, -40, 21],
      [1.58, 4, -36, 10],
    ),
    muscle(
      [1.15, 0, -28, 32],
      [1.42, 2, -30, 33],
      [1.66, 0, -28, 18],
      [1.84, 0, -32, 11],
      [1.97, 0, -38, 13],
    ), // and the cord to the heel
    muscle(
      [1.04, 16, 24, 15],
      [1.24, 19, 20, 23],
      [1.5, 13, 20, 18],
      [1.8, 0, 25, 8],
      [1.97, -8, 27, 7],
    ), // beside the shin, lifts the foot
    muscle([1.08, 31, 0, 16], [1.3, 31, -4, 20], [1.58, 26, -8, 15], [1.88, 25, -18, 8]),
  ];
  const small = [
    muscle([1.1, -6, 33, 10], [1.35, -9, 30, 9], [1.7, -9, 26, 8], [1.94, -14, 23, 8]), // the edge of the shin
    egg(shin.at(-0.016).move([0, 0, 0.04]).with(0.5), [0.027, 0.013, 0.023]), // the cap of the knee, which goes with half of the bend
    muscle(
      [0.88, 0, 34, 12],
      [shin.at(0.01).move([0, 0, 0.037]).with(0.5), 0, 0, 12],
      [1.07, 0, 36, 10],
      [1.13, -2, 37, 10],
    ),
    egg(at(0.99, -24, 2), [0.034, 0.034, 0.027]), // the two knobs of the thigh bone, and the head of the thin bone below
    egg(at(0.99, 24, 0), [0.034, 0.032, 0.026]),
    egg(at(1.085, 34, -8), [0.018, 0.015, 0.012]),
    egg(at(1.975, -26, 3), [0.019, 0.017, 0.013]), // the ankles: inside higher and further to the front
    egg(at(2.01, 28, -9), [0.021, 0.014, 0.012]),
  ];
  // The foot by its sections from the heel to the ball: half as wide, then how far up and down. On the floor at 0.
  const on = (b) => (x, y, z) =>
    b.from.move([(x + 16) / 1000 - b.from.x, y / 1000 - b.from.y, z / 1000 - b.from.z]);
  const [F, T] = [on(foot), on(toes)];
  const base = loft(
    [
      [F(82, 33, -52), 27, 30, 27],
      [F(82, 34, -38), 31, 40, 33],
      [F(83, 34, -8), 32, 54, 32],
      [F(86, 34, 32), 32, 48, 27],
      [F(91, 33, 68), 37, 32, 24],
      [F(97, 27, 102), 45, 20, 25],
      [F(101, 21, 130), 48, 14, 20],
      [F(103, 17, 148), 44, 11, 16],
    ].map(([p, ...r]) => [p, ...r.map((v) => v / 1000)]),
    { square: 2.5, ends: [0.012, 0.012] },
  );
  const ray = (rows) => strand(rows.map(([p, r]) => [p, r / 1000]));
  const rays = [
    ray([
      [F(74, 56, 40), 15],
      [F(68, 34, 96), 15],
      [F(65, 22, 130), 18],
    ]), // the high inner edge
    ray([
      [F(104, 40, 40), 14],
      [F(124, 20, 92), 14],
      [F(138, 16, 118), 14],
    ]), // and the low outer one
    ray([
      [F(83, 76, 22), 9],
      [F(80, 52, 62), 6],
      [F(72, 36, 112), 5],
    ]), // the cord to the big toe
    egg(F(82, 26, -44), [0.028, 0.03, 0.029]),
    ray([
      [T(74, 13, 172), 9],
      [T(93, 12, 167), 8.5],
      [T(110, 11, 159), 8],
      [T(128, 10, 145), 7.5],
    ]), // between the toes
  ];
  const ends = [
    [
      [67, 20, 132, 16],
      [68, 18, 160, 14],
      [71, 15, 186, 13.5],
      [73, 13, 199, 10],
    ],
    [
      [86, 19, 136, 11],
      [89, 22, 160, 9],
      [92, 13, 184, 9],
      [93, 10.5, 192, 7.5],
    ],
    [
      [101, 17, 134, 10.5],
      [104, 20, 154, 8.6],
      [108, 12, 175, 8.6],
      [109, 9.8, 182, 7.2],
    ],
    [
      [115, 15, 129, 10.5],
      [118, 17, 146, 8.3],
      [123, 11, 163, 8.4],
      [124, 9.4, 169, 7],
    ],
    [
      [129, 14, 119, 11],
      [133, 14, 134, 8.6],
      [136, 10.5, 148, 8.6],
      [137, 9.6, 153, 7.2],
    ],
  ].map((rows) => ray(rows.map(([x, y, z, r]) => [T(x, y, z), r])));
  const flesh = blend(
    0.006,
    blend(
      0.014,
      blend(0.022, ...long, ...muscles, base, ...rays.slice(0, 2)),
      ...small,
      ...rays.slice(2),
    ),
    ends,
  ); // the toes flow into the foot, but not into each other

  const knee = leg.hinge(shin, { toward: '-z', opens: 140 });
  const ankle = leg.hinge(foot, { toward: '+y', opens: [-50, 30] });
  const tread = leg.hinge(toes, { toward: '+y', opens: [-30, 65] });
  const knees = [0, 45, 90, 135, 180, 225, 270, 315].map((a) =>
    at(0.985, 22 * Math.cos((a * Math.PI) / 180), 56).move([
      0,
      0.024 * Math.sin((a * Math.PI) / 180),
      0,
    ]),
  );
  const nails = [
    [73, 197, 7],
    [93, 190, 3.4],
    [109, 180, 3.2],
    [124, 167, 3],
    [137, 151, 2.4],
  ].map(([x, z, wide]) => [-1, 0, 1].map((k) => flesh.surface(T(x + k * wide, 12, z), '+y')));
  const marks = {
    nails,
    veins: [],
    blood: [knees, ...ends.map((_, i) => [T(70 + 16 * i, 14, 192 - 9 * i)]), [F(82, 20, -60)]],
  };
  return leg.offer({ thigh, shin, foot, toes, flesh, marks, knee, ankle, tread });
}
