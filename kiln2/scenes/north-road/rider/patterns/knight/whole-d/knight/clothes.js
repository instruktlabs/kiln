import { blend, egg, gather, grow, layer, loft, mirror, part, sole, strand } from '../engine/words.mjs';
import { boot, brass, hoseWool, leather, linen, soleLeather, wool } from './looks.js';

/** How thick all cloth under the steel is, pressed. */
export const PAD = 0.014;

/** What he wears under his steel: hose, boots and the quilted coat. Each is one piece with its seams where a tailor has them. */
export function clothes({ torso, hips, chest, left, right, leg, other }) {
  const clothes = part();
  const cm = (x, y, z) => [x / 100, y / 100, z / 100]; // to his left, up from the floor, to the front

  // Hose: one piece from the hips to below the knee, where the boots hide its ends. He rides and marches: the thighs fill the skirt, and the muscle hangs over the inside of the knee.
  const { thigh, shin } = leg,
    on = (b, s, x, z, r) => [b.at(s).move([x / 1000, 0, z / 1000]), r / 1000];
  const thick = blend(
    0.022,
    leg.flesh,
    strand([
      on(thigh, 0.12, 40, 4, 44),
      on(thigh, 0.42, 42, 14, 50),
      on(thigh, 0.7, 33, 20, 38),
      on(thigh, 0.9, 24, 20, 19),
    ]), // outside
    strand([
      on(thigh, 0.1, 8, 44, 36),
      on(thigh, 0.4, 2, 56, 43),
      on(thigh, 0.68, 0, 46, 34),
      on(thigh, 0.86, 0, 38, 17),
    ]), // in front
    strand([
      on(thigh, 0.46, -24, 30, 30),
      on(thigh, 0.72, -35, 25, 35),
      on(thigh, 0.86, -36, 20, 31),
      on(thigh, 0.97, -25, 20, 13),
    ]), // the drop over the inside of the knee
    strand([
      on(thigh, 0.04, -28, -4, 46),
      on(thigh, 0.28, -28, -4, 47),
      on(thigh, 0.55, -24, -6, 31),
      on(thigh, 0.8, -28, -12, 14),
    ]),
    strand([
      on(thigh, 0.1, 0, -34, 46),
      on(thigh, 0.42, 2, -42, 44),
      on(thigh, 0.72, 0, -36, 28),
      on(thigh, 0.94, 0, -28, 14),
    ]),
  ); // behind
  const knee = blend(
    0.007,
    thick,
    egg(shin.at(-0.02).move([0, 0, 0.047]).with(0.5), [0.029, 0.033, 0.021]),
  );
  const legs = blend(0.03, torso, [knee, mirror(knee)]);
  const hose = clothes.add(
    layer(
      legs,
      {
        open: [[hips.at(0.55), '+y'], shin.at(0.5)],
        off: 0.0015,
        thick: 0.002,
        detail: 0.015,
        seen: '+x',
        hem: 0,
        close: true,
        taut: 14,
      },
      hoseWool,
    ),
    { as: 'hose' },
  );

  // Boots: a shoe round all the toes, a shaft that follows the calf to below the knee, and heavy rolls of leather where it has sunk down on the ankle.
  const { ankle, ball } = { ankle: shin.to, ball: leg.toes.from };
  const mm = (p, [x, y, z]) => p.move([x / 1000, y / 1000, z / 1000]);
  const last = blend(
    0.02,
    grow(leg.flesh, 0.003),
    strand([
      [mm(ball, [-22, -2, 52]), 0.018],
      [mm(ball, [4, -4, 57]), 0.0175],
      [mm(ball, [29, -6, 24]), 0.0165],
    ]), // one room for all the toes
    strand([
      [mm(ankle, [2, 4, 30]), 0.034],
      [mm(ball, [-4, 22, -40]), 0.029],
      [mm(ball, [-2, 2, 10]), 0.022],
    ]), // over the instep
    strand([
      on(shin, 0.1, 0, -4, 54),
      on(shin, 0.27, 1, -13, 60),
      on(shin, 0.45, 2, -12, 57),
      on(shin, 0.66, 1, -5, 47),
      on(shin, 0.84, 0, -3, 42),
      [mm(ankle, [0, -14, -6]), 0.04],
    ]),
  ); // the shaft
  const roll = (y, r, ...turns) =>
    strand(
      turns.map(([a, dy, k = 1]) => [
        last.surface(shin.at((500 - y - dy) / 420), [
          Math.sin((a * Math.PI) / 180),
          0,
          Math.cos((a * Math.PI) / 180),
        ]),
        (r * k) / 1000,
      ]),
    );
  const upper = blend(
    0.009,
    last,
    roll(108, 10, [-130, 24, 0.4], [-66, 8], [-6, -6, 1.1], [58, 3], [126, 26, 0.4]),
    roll(138, 12, [-170, 6, 0.5], [-96, 0], [-20, 8, 1.1], [50, -6], [132, -12, 0.5]),
    roll(174, 11, [-120, 20, 0.4], [-40, 2, 1.1], [34, -4], [118, 10, 0.5]),
    roll(206, 9, [-40, 0, 0.4], [40, 9], [112, 0, 1.1], [176, -12, 0.5]),
    roll(246, 7, [-150, 10, 0.4], [-84, 0], [-10, 8, 0.4]),
  );
  const boots = clothes.add(
    layer(
      upper,
      {
        open: [
          [shin.at(0.2), [0.06, 1, -0.16]],
          [cm(0, 0.4, 0), '-y'],
        ],
        over: hose,
        off: 0.0015,
        thick: 0.003,
        detail: 0.0115,
        seen: '+x',
        hem: 0.02,
        taut: 4,
      },
      boot,
    ),
    { as: 'boots' },
  );
  clothes.add(
    sole(grow(last, 0.003), { from: mm(ankle, [1, 0, -22]), to: mm(ball, [2, 0, 34]) }, soleLeather),
    { as: 'soles' },
  );

  // The quilted coat. It is cut with the arms half down, so that they can be raised, and from the belt on it is wider than he is.
  const cut = [left.lift.to(-45), right.lift.to(-45)];
  const skirt = loft(
    [
      [hips.at(0.85), 0.153, 0.101, 0.093],
      [hips.at(0.2), 0.174, 0.114, 0.114],
      [hips.at(-0.9), 0.198, 0.142, 0.15],
      [hips.at(-2.4), 0.228, 0.178, 0.19],
    ],
    { ends: [0.02, 0.03] },
  );
  // Padding does not show the muscles under it: the trunk and the sleeves are calm round shapes. Steel will press it, so it is cut close.
  const up = (y) => chest.from.move([0, y - chest.from.y, 0]);
  const trunk = loft(
    [
      [up(1.03), 0.153, 0.099, 0.088],
      [up(1.115), 0.145, 0.1, 0.084],
      [up(1.195), 0.15, 0.106, 0.093],
      [up(1.29), 0.161, 0.113, 0.111],
      [up(1.365), 0.162, 0.108, 0.12],
      [up(1.425), 0.142, 0.085, 0.114],
      [up(1.468), 0.106, 0.052, 0.097],
      [up(1.5), 0.075, 0.045, 0.08],
      [up(1.54), 0.06, 0.047, 0.064],
    ],
    { ends: [0.02, 0.01] },
  );
  const sleeve = ({ upper, fore }) =>
    strand([
      [upper.at(0.02), 0.06],
      [upper.at(0.28), 0.058],
      [upper.at(0.62), 0.053],
      [upper.to, 0.048],
      [fore.at(0.22), 0.047],
      [fore.at(0.55), 0.038],
      [fore.at(0.85), 0.03],
      [fore.at(1.1), 0.03],
    ]);
  const calm = blend(0.045, trunk, [sleeve(left), sleeve(right)], skirt);
  const waist = [hips.at(0.64), hips.at(1.06)]; // where the belt lies on it
  const coat = clothes.add(
    layer(
      blend(0.006, calm, [torso, left.flesh, right.flesh]),
      {
        open: [[cm(0, 148.8, -1), [0, 1, 0.22]], left.fore.at(0.95), [hips.at(-2.15), '-y']],
        slit: hips.at(0.66),
        gape: -0.035,
        over: hose,
        off: 0.004,
        thick: 0.009,
        pose: cut,
        full: [[hips.at(0.7), hips.at(-2.1), 0.3]],
        folds: 8,
        belt: waist,
        armhole: left.upper.at(0.1),
        detail: 0.0118,
        soft: 5e-7,
        pressed: [[chest.at(0.9), hips.at(1.3), 1, 0.17]], // here lie the breast and back plate
      },
      linen,
    ),
    { as: 'coat' },
  );
  return clothes.offer({ hose, boots, coat });
}

/** A cloak of heavy wool from a clasp in front of one shoulder behind the neck to the other. It is pushed back, so it runs over the shoulders and falls behind the arms. */
export function cloak({ chest }) {
  const cloak = part(),
    cm = (x, y, z) => [x / 100, y / 100, z / 100];
  const half = [cm(10.5, 148.5, 5.5), cm(11.5, 151.5, 0), cm(10.5, 152, -5), cm(6.5, 151.5, -10)];
  const line = [...half, cm(0, 151, -12), ...half.toReversed().map(([x, y, z]) => [-x, y, z])];
  const cloth = cloak.add(
    gather(
      line,
      {
        wide: 0.74,
        long: 1.26,
        flare: 1.55,
        cell: 0.0165,
        thick: 0.005,
        over: 0.004,
        by: chest,
        clasp: { r: 0.018, look: brass },
        cord: { r: 0.0036, look: leather, sag: 0.03 },
      },
      wool,
    ),
    { as: 'cloak' },
  );
  return cloak.offer({ cloth });
}
