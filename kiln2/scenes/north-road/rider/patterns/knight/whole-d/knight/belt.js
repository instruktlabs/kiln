import { bone, drawn, grow, hull, part, rivet, strap, tube, turned } from '../engine/words.mjs';
import { buckle, keeper } from './buckle.js';
import { PAD } from './clothes.js';
import {
  beltLeather,
  bladeSteel,
  brass,
  gripLeather,
  leather,
  scabbardLeather,
  steel,
} from './looks.js';

/** A belt round the hips with its buckle in front, and a sword on the left that hangs from it on two straps. */
export function belt({ hips, waist, torso }, over = []) {
  const belt = part();
  const round = hull(grow(torso, PAD), { along: [hips.at(0.35), waist.at(0.25)], calm: [4, 3] });
  const high = (a) => 0.52 - 0.05 * Math.cos(((a - 75) * Math.PI) / 180); // it sags to the side of the sword
  const ring = (from, to, n) =>
    Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n).map((a) =>
      round.at(high(a), a),
    );
  const own = belt.add(
    strap(ring(-180, 150, 11), { wide: 0.04, thick: 0.0036, closed: true, over }, beltLeather),
    { on: hips, as: 'belt' },
  );
  const end = belt.add(
    strap(ring(8, -58, 6), { wide: 0.038, thick: 0.0032, over: [own, ...over], tip: true }, beltLeather),
    { on: hips, as: 'belt' },
  );
  belt.add(buckle(0.04, 0.0026), { against: end.at(0.07) });
  belt.add(keeper(0.04, 0.0034), { against: end.at(0.34), as: 'belt', off: -0.0034 });
  const hook = belt.add(bone(hips.at(0.55).move([0.185, 0, 0.09]), hips.at(0.2).move([0.19, 0, 0.075]))); // the sword swings about this
  const tilt = belt.hinge(hook, { toward: '-z', opens: [-8, 60] }),
    swing = belt.hinge(hook, { toward: '+x', opens: [-5, 40] }); // the hilt to the front, and to the middle
  const side = belt.add(sword(), {
    against: round.at(0.4, 66),
    off: 0.036,
    turn: { z: 10, x: -4 },
    on: hook,
  });
  for (const [a, b, y, x] of [
    [26, 46, -0.018, -0.027],
    [118, 84, -0.088, 0.027],
  ]) {
    const hanger = belt.add(
      strap(
        [
          round.at(high(a) + 0.1, a),
          round.at(high(b) - (b > 62 ? 0.36 : 0.12), b, 0.003),
          side.here([x, y, 0]),
        ],
        { wide: 0.018, thick: 0.0028, over: [own, end] },
        leather,
      ),
      { as: 'strap' },
    );
    belt.add(rivet(0.0036, brass), { against: hanger.at(0.14), as: 'rivet' });
  }
  return belt.offer({ strap: own, sword: side, hook, tilt, swing });
}

/** Points round a blade: half as wide as `w` and half as thick as `t` at its ridge, from which two hollow faces fall to the edges. So one half of it always mirrors something else than the other. */
const lens = (w, t) => {
  const half = [
    [w, 0],
    [0.9 * w, 0.14 * t],
    [0.55 * w, 0.37 * t],
    [0.2 * w, 0.72 * t],
    [0, t],
    [-0.2 * w, 0.72 * t],
    [-0.55 * w, 0.37 * t],
    [-0.9 * w, 0.14 * t],
  ];
  return [...half, ...half.map(([x, y]) => [-x, -y])];
};
const shell = (w, t) =>
  Array.from({ length: 14 }, (_, i) => (2 * Math.PI * i) / 14).map((a) => [
    w * Math.cos(a),
    Math.sign(Math.sin(a)) * t * Math.abs(Math.sin(a)) ** 0.8,
  ]);

/** An arming sword in its scabbard, hilt up: 0 is where the blade leaves it. The scabbard stays on the belt, `blade` is what the hand draws. */
export function sword({ long = 0.76 } = {}) {
  const sword = part(),
    blade = sword.add(part());
  const wide = (y) => 0.0285 - 0.0095 * Math.max(0, y / long) ** 1.4;
  const tube2 = [1, 0.96, 0.85, 0.7, 0.5, 0.3, 0.12, 0].map((s) => [
    -s * (long + 0.014),
    shell(wide(s * long), 0.0092 - 0.0028 * s),
  ]);
  sword.add(
    drawn(
      [
        [-long - 0.018, shell(0.012, 0.004)],
        ...tube2,
        [-0.0002, shell(0.0255, 0.0052)],
        [-0.04, shell(0.025, 0.005)],
      ],
      scabbardLeather,
      { crease: 50 },
    ),
    { as: 'scabbard' },
  );
  const metal = (from, to, grow) =>
    sword.add(
      drawn(
        [
          [from, shell(wide(-from) + 0.0002, 0.0094)],
          [from, shell(wide(-from) + grow, 0.0094 + grow)],
          [to, shell(wide(-to) + grow, 0.0094 + grow)],
          [to, shell(wide(-to) + 0.0002, 0.0094)],
        ],
        brass,
        { crease: 40 },
      ),
      { as: 'scabbard mount' },
    );
  metal(-0.034, 0.001, 0.0014);
  metal(-0.1, -0.084, 0.0014);
  sword.add(
    drawn(
      [
        [-long - 0.026, shell(0.005, 0.0035)],
        [-long - 0.02, shell(0.0125, 0.0058)],
        [-long - 0.008, shell(0.0196, 0.0078)],
        [-long + 0.05, shell(wide(long - 0.05) + 0.0014, 0.0082)],
        [-long + 0.05, shell(wide(long - 0.05), 0.0068)],
      ],
      brass,
      { crease: 40 },
    ),
    { as: 'scabbard mount' },
  );

  const rows = [
    [0.01, 0.0245, 0.0046],
    [-0.2, 0.0225, 0.0043],
    [-0.42, 0.0195, 0.0039],
    [-0.58, 0.0165, 0.0035],
    [-0.68, 0.0125, 0.003],
    [-long + 0.03, 0.0072, 0.0023],
    [-long + 0.008, 0.0028, 0.0014],
    [-long, 0.0006, 0.0004],
  ];
  blade.add(
    drawn(
      rows.toReversed().map(([y, w, t]) => [y, lens(w, t)]),
      bladeSteel,
      { crease: 3 },
    ),
    { as: 'sword' },
  );
  blade.add(
    tube(
      [
        [-0.093, 0.003, 0],
        [-0.05, 0.0085, 0],
        [0, 0.0105, 0],
        [0.05, 0.0085, 0],
        [0.093, 0.003, 0],
      ],
      (s) => {
        const e = Math.abs(2 * s - 1);
        return [0.0046 + 0.0022 * e ** 3, 0.0058 + 0.0016 * e ** 3];
      },
      steel,
      { bend: 0.02, sides: 8 },
    ),
    { as: 'sword' },
  );
  const grip = blade.add(
    turned(
      [
        [0.0001, 0.0136],
        [0.0128, 0.014],
        [0.0142, 0.0165],
        [0.0142, 0.0195],
        [0.0118, 0.0215],
        [0.0124, 0.06],
        [0.0126, 0.094],
        [0.0134, 0.095],
        [0.0134, 0.099],
        [0.0126, 0.1],
        [0.012, 0.13],
        [0.0108, 0.165],
        [0.0122, 0.1665],
        [0.0122, 0.1705],
        [0.0106, 0.172],
      ],
      gripLeather,
      { flat: 0.8, sides: 14, crease: 50 },
    ),
    { as: 'hilt' },
  );
  blade.add(
    turned(
      [
        [0.0001, -0.0115],
        [0.0125, -0.0115],
        [0.0165, -0.0085],
        [0.0225, -0.0072],
        [0.0242, -0.0055],
        [0.0242, 0.0055],
        [0.0225, 0.0072],
        [0.0165, 0.0085],
        [0.0125, 0.0115],
        [0.0001, 0.0115],
      ],
      steel,
      { sides: 22, crease: 30 },
    ).put({ about: [1, 0, 0], degrees: 90, to: [0, 0.193, 0] }),
    { as: 'sword' },
  );
  blade.add(
    turned(
      [
        [0.0055, 0.215],
        [0.0055, 0.219],
        [0.0001, 0.221],
      ],
      steel,
      { sides: 8 },
    ),
    { as: 'sword' },
  );
  return sword.offer({ blade, hilt: grip });
}
