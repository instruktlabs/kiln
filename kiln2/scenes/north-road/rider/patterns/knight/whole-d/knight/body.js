import { blend, bone, chain, egg, loft, mirror, part, soft, strand } from '../engine/words.mjs';
import { arm } from './arm.js';
import { leg } from './leg.js';
import { braies, skin } from './looks.js';

/** A strong man of 1.82 m without his head, arms straight out, looking along z. One closed skin from the neck to the fingertips and toes. */
export function body() {
  const body = part();
  const [hips, waist, chest, neck] = chain([0, 0.96, 0], '+y', [0.11, 0.15, 0.27, 0.05]).map((b) =>
    body.add(b),
  );
  // Places in millimetres: to his left, up from the floor, to the front.
  const on = (b) => (x, y, z) =>
    b.from.move([x / 1000 - b.from.x, y / 1000 - b.from.y, z / 1000 - b.from.z]);
  const [H, W, C] = [hips, waist, chest].map(on);
  const side = body.add(part()); // his left: all of it is mirrored to the right
  const collar = side.add(bone(C(20, 1462, 34), C(183, 1434, -10)));
  const left = side.add(arm({ shoulder: collar.to }));
  const own = side.add(leg({ hip: H(92, 940, 0) }));
  side.offer({ collar, left, own });
  const at = (b, s, y, z) => b.at(s).move([0, y / 1000, z / 1000]);

  left.shrug = body.hinge(collar, { toward: '+y', opens: [-8, 35] });
  left.lift = body.hinge(left.upper, { toward: '+y', opens: [-85, 80], plain: true });
  left.swing = body.hinge(left.upper, { toward: '+z', opens: [-40, 110], plain: true });
  left.roll = body.spin(left.fore, { on: left.upper, from: -80, to: 80 });
  own.step = body.hinge(own.thigh, { toward: '+z', opens: [-25, 120], plain: true });
  own.out = body.hinge(own.thigh, { toward: '+x', opens: [-15, 50] });
  own.turn = body.spin(own.shin, { on: own.thigh, from: -45, to: 45 }); // the thigh turns along with its knee
  hips.holds([H(-70, 1000, -10), H(70, 1000, -10)], [H(-30, 900, -10), H(30, 900, -10)]);
  chest.holds([C(110, 1250, 5), C(118, 1350, -5)], [C(60, 1400, -60), C(100, 1390, -70)]);
  const { left: right, own: other } = body.add(mirror(side));

  // First the trunk by its sections: half as wide, then how far to the front and to the back.
  const mm = (rows) => rows.map(([p, ...r]) => [p, ...r.map((v) => v / 1000)]);
  const trunk = loft(
    mm([
      [H(0, 872, 4), 92, 66, 58],
      [H(0, 915, 0), 144, 88, 80],
      [H(0, 965, 0), 160, 97, 88],
      [H(0, 1030, 0), 151, 99, 86],
      [W(0, 1115, 0), 136, 97, 78],
      [W(0, 1195, 0), 144, 103, 88],
      [C(0, 1290, 0), 158, 110, 108],
      [C(0, 1365, 0), 156, 102, 118],
      [C(0, 1425, 0), 132, 78, 112],
      [C(0, 1468, 0), 96, 46, 94],
      [C(0, 1500, -8), 70, 43, 70],
      [C(0, 1535, -4), 62, 46, 64],
    ]),
    { square: 2.25, ends: [0.05, 0.012] },
  );

  // Then the muscles of one half, as long low strands from bone to bone.
  const muscle = (...rows) => strand(rows.map(([p, r]) => [p, r / 1000]));
  const half = [
    muscle([C(60, 1420, -14), 62], [C(132, 1432, -12), 58], [at(left.upper, 0.08, -2, 0), 46]), // what lies between the neck and the shoulder
    muscle(
      [C(30, 1428, 52), 20],
      [C(88, 1408, 66), 27],
      [C(146, 1408, 42), 27],
      [at(left.upper, 0.24, -4, 18), 13],
    ), // the breast, in three parts
    muscle(
      [C(34, 1368, 78), 27],
      [C(92, 1352, 83), 33],
      [C(148, 1382, 50), 29],
      [at(left.upper, 0.26, -6, 17), 13],
    ),
    muscle(
      [C(36, 1318, 87), 22],
      [C(92, 1310, 84), 30],
      [C(142, 1350, 54), 28],
      [at(left.upper, 0.26, -8, 16), 12],
    ),
    muscle(
      [C(22, 1510, -46), 21],
      [C(60, 1490, -42), 29],
      [C(116, 1470, -34), 26],
      [C(166, 1460, -20), 17],
    ), // from the neck to the shoulder
    muscle([C(12, 1250, -74), 18], [C(46, 1340, -90), 26], [C(94, 1426, -74), 24]),
    muscle(
      [C(74, 1330, -84), 24],
      [C(114, 1380, -80), 34],
      [at(left.upper, 0.02, 0, -24), 21],
      [at(left.upper, 0.14, 2, -20), 12],
    ), // on the blade of the shoulder
    muscle(
      [C(78, 1292, -72), 24],
      [C(124, 1340, -66), 32],
      [at(left.upper, 0.05, -14, -22), 21],
      [at(left.upper, 0.2, -12, -12), 10],
    ),
    muscle(
      [W(44, 1090, -56), 20],
      [W(92, 1180, -52), 32],
      [C(122, 1282, -38), 37],
      [C(142, 1352, -28), 31],
      [at(left.upper, 0.18, -12, -8), 11],
    ), // the broad one of the back
    muscle(
      [H(30, 985, -66), 22],
      [W(34, 1085, -58), 28],
      [C(36, 1230, -70), 28],
      [C(34, 1400, -90), 20],
    ), // beside the spine
    muscle(
      [C(44, 1262, 76), 24],
      [W(44, 1180, 76), 28],
      [W(42, 1090, 72), 29],
      [H(36, 985, 72), 26],
      [H(18, 905, 62), 17],
    ), // the belly
    muscle(
      [C(136, 1230, 14), 26],
      [W(112, 1140, 18), 36],
      [H(120, 1052, 26), 32],
      [H(104, 1010, 50), 20],
    ), // the flank, over the edge of the hip bone
    muscle(
      [H(34, 1016, -56), 30],
      [H(70, 956, -58), 62],
      [own.thigh.at(0.1).move([-0.012, 0, -0.058]), 54],
      [own.thigh.at(0.26).move([0.03, 0, -0.03]), 30],
    ), // what he sits on
    muscle(
      [H(104, 1046, -14), 30],
      [H(122, 985, -14), 42],
      [own.thigh.at(0.14).move([0.046, 0, -0.002]), 34],
    ), // over the hip
  ];
  const small = [
    muscle([C(18, 1464, 42), 8], [C(84, 1470, 42), 8], [C(130, 1475, 22), 8], [C(168, 1472, -6), 9]), // the collar bone
    muscle([C(14, 1474, 36), 7], [C(36, 1502, 17), 10], [C(44, 1526, 2), 9]), // from it up to the ear
    ...[1290, 1258, 1228].map((y, i) =>
      muscle(
        [C(146 - 4 * i, y + 12, -6), 9],
        [C(136 - 5 * i, y - 4, 38), 11],
        [C(112 - 4 * i, y - 20, 62), 7],
      ),
    ), // the teeth of the saw on the ribs
    ...[1222, 1160, 1098].map((y, i) => egg(W(43, y, 86 - 2 * i), [0.027, 0.021, 0.032])), // and of the belly
    egg(H(112, 1034, 46), [0.018, 0.016, 0.014]), // the front corner of the hip bone
  ];
  const bulge = egg(H(0, 898, 62), [0.05, 0.036, 0.042]); // what the linen covers
  const floor = egg(H(0, 892, -14), [0.04, 0.066, 0.046]);
  const two = (list) => [...list, ...list.map((f) => mirror(f))],
    bulk = blend(0.03, trunk, bulge, floor, ...two(half));
  const torso = blend(0.014, bulk, ...two(small)); // the trunk with its muscles and without limbs: what a coat or a breast plate lies on
  const flesh = blend(0.036, torso, [left.flesh, right.flesh, own.flesh, other.flesh]); // a list: they flow into the trunk, but a hand never into a thigh
  const front = (b, x, y) => flesh.surface(on(b)(x, y, 0), '+z');
  const spots = { spots: [[front(chest, 102, 1326)]], pits: [[front(waist, 0, 1104)]], blood: [] };
  body.add(
    soft(flesh, braies(skin(left.hand.marks, left.marks, own.marks, spots), { top: 1.005, leg: 0.77 })),
  );
  for (const [b, far] of [
    [waist, 45],
    [chest, 35],
    [neck, 30],
  ])
    body.hinge(b, { toward: '+z', opens: [-far, far] });
  return body.offer({
    hips,
    waist,
    chest,
    neck,
    collar,
    left,
    right,
    leg: own,
    other,
    trunk,
    torso,
    flesh,
  });
}
