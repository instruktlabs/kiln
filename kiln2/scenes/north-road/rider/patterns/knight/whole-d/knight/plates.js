import { cover, grow, hull, mirror, panel, part, rivet, step, strap } from '../engine/words.mjs';
import { fastened } from './buckle.js';
import { PAD } from './clothes.js';
import { brass, leather, mail, steel } from './looks.js';

const plate = { thick: 0.0018, rim: 0.0023 };

/** Mail, breast and back, shoulders and forearms, each fastened to what lies below it. */
export function plates({ torso, flesh, chest, hips, waist, neck, collar, left }) {
  const plates = part();
  // Mail from the collar of the helmet over the shoulders: under the plates, over the coat.
  const neckline = hull(grow(flesh, PAD), {
    along: [neck.at(1.5), neck.from, chest.at(0.5)],
    lean: (share) => 26 * step(0.18, 0.62, share),
    calm: [6, 7, 0.4],
  });
  const ring = plates.add(
    cover(
      neckline,
      {
        from: 0,
        to: 1,
        off: (at) => 0.001 - 0.013 * step(1.47, 1.505, at.y) * step(0.14, 0.1, at.away),
        thick: 0.0024,
      },
      mail,
    ),
    { as: 'mail' },
  );
  plates.add(mirror(ring));

  // Breast and back: one calm surface round the padded trunk, cut out at the neck, the arms and the waist.
  const trunk = hull(grow(torso, PAD), {
    along: [hips.at(0.2), waist.from, chest.to],
    calm: [5, 5],
    wide: 0.175,
  });
  const flare = (at) => 0.017 * step(0.38, 0.17, at.run) ** 1.3; // turned out below the waist, so the body can bend over it
  const keel = (at) =>
    0.003 +
    0.034 *
      step(0.2, 0.5, at.run) *
      step(1.02, 0.5, at.run) *
      Math.exp(-((Math.abs(at.round) / 55) ** 2)) +
    0.006 * Math.exp(-Math.abs(at.round) / 9) * step(0.3, 0.5, at.run) +
    flare(at); // a belly over the ribs with a soft edge down the middle
  const edge = (neckAt, side) => [
    [neckAt, 0, 0.1],
    [0.945, 44, 0.012],
    [0.91, 49, 0.03],
    [0.72, 48, 0.07],
    [0.5, side, 0.03],
    [0.25, side, 0.02],
    [0.235, 0],
  ];
  const breast = plates.add(panel(trunk, { ...plate, off: keel, edge: edge(0.85, 82) }, steel), {
    on: chest,
    as: 'breast',
  });
  const back = plates.add(
    panel(
      trunk,
      { ...plate, off: (at) => 0.003 + 1.8 * flare(at), middle: 180, edge: edge(0.91, 82) },
      steel,
    ),
    { on: chest, as: 'back' },
  );
  for (const s of [0.3, 0.44]) {
    const own = plates.add(
      fastened([back.at(s, -66), back.at(s, -86)], [breast.at(s, 81), breast.at(s, 50)], {
        at: 0.6,
        over: [breast, back],
      }),
    );
    plates.add(mirror(own));
  }
  const ridge = hull([grow(flesh, PAD), ring], {
    along: [collar.at(0.25), collar.to],
    round: [-70, 70],
    calm: [3, 5],
  }); // the top of the shoulder, along the collar bone
  const over = plates.add(
    fastened(
      [back.at(0.84, -37), back.at(0.93, -42)],
      [
        ridge.at(0.34, -30),
        ridge.at(0.28, 0),
        ridge.at(0.2, 30),
        breast.at(0.92, 46),
        breast.at(0.79, 40),
      ],
      { wide: 0.028, at: 0.78, over: [breast, back, ring] },
    ),
  );
  plates.add(mirror(over));

  // Shoulders: four strips from the lowest up, each over the last. The top one goes a part of the way with the arm.
  const arm = hull([grow(flesh, PAD), ring], {
    along: [collar.at(0.66), collar.to, left.upper.at(0.66)],
    round: [-84, 84],
    calm: [3, 5],
  });
  const tile = (at) => 0.003 + 0.0028 * step(0.1, 0.6, at.run);
  const lip = (at) => (at.run > 0.6 ? 0.0021 : 0.001);
  const strips = [0.72, 0.5, 0.28].map((s, i) => [
    [s, 0, 0.03],
    [s + 0.02, 84 - 3 * i, 0.01],
    [s + 0.25, 92 - 3 * i, 0.012],
    [s + 0.28, 0, 0.05],
  ]);
  strips.push([
    [0.05, 0, 0.05],
    [0.13, 58, 0.03],
    [0.24, 84, 0.012],
    [0.33, 86, 0.01],
    [0.36, 0, 0.05],
  ]);
  const lames = strips.map((edge, i) => {
    return plates.add(
      panel(
        arm,
        {
          size: i === 3 ? 0.008 : 0.012,
          thick: 0.0017,
          rim: lip,
          off: tile,
          free: ['shoulder', 0.022, 18],
          edge,
        },
        steel,
      ),
      { on: left.upper.from.with([1, 0.92, 0.8, 0.55][i]), as: 'lame' },
    );
  });
  for (const [i, own] of lames.entries())
    for (const a of [-1, 1])
      plates.add(
        mirror(
          plates.add(rivet(0.0032, steel), {
            against: own.at(
              strips[i][1][0] + (i === 3 ? 0.13 : 0.1),
              a * (i === 3 ? 74 : strips[i][1][1] - 6),
            ),
            as: 'rivet',
          }),
        ),
      );
  for (const own of lames) plates.add(mirror(own));
  const hanger = plates.add(
    strap(
      [ridge.at(0.28, 4), lames[3].at(0.11, 8), lames[3].at(0.2, 8)],
      { wide: 0.02, thick: 0.0024, over: [ring, over.strap] },
      leather,
    ),
    { as: 'strap' },
  ); // the top strip hangs from the strap over the shoulder
  plates.add(mirror(hanger));
  plates.add(mirror(plates.add(rivet(0.0034, brass), { against: hanger.at(0.86), as: 'rivet' })));
  return plates.offer({ breast, back, mail: ring, lames, trunk, neckline });
}

/** Two shells round a forearm, the outer over the inner, with two straps. */
export function vambrace({ flesh, fore }) {
  const vambrace = part();
  const form = hull(grow(flesh, PAD), { along: [fore.at(0.27), fore.at(0.96)], calm: [3, 3] }),
    tight = ['forearm', 0.007, 5]; // both shells give way as one, and little, because two straps hold them
  const inner = vambrace.add(
    panel(
      form,
      {
        ...plate,
        rim: 0.002,
        off: 0.002,
        free: tight,
        middle: 180,
        edge: [
          [0.16, 0, 0.03],
          [0.16, -60, 0.03],
          [0.12, -88, 0.01],
          [0.97, -88, 0.01],
          [0.97, 88, 0.01],
          [0.24, 88, 0.01],
          [0.24, 60, 0.03],
        ],
      },
      steel,
    ),
    { on: fore, as: 'forearm' },
  );
  const outer = vambrace.add(
    panel(
      form,
      {
        ...plate,
        rim: 0.002,
        free: tight,
        off: (at) => 0.0048 + 0.004 * Math.exp(-Math.abs(at.round) / 20),
        edge: [
          [0.05, 0, 0.05],
          [0.24, 84, 0.03],
          [0.25, 98, 0.01],
          [0.98, 98, 0.01],
          [0.98, -98, 0.01],
          [0.1, -98, 0.01],
          [0.08, -70, 0.03],
        ],
      },
      steel,
    ),
    { on: fore, as: 'forearm' },
  );
  for (const s of [0.36, 0.78])
    vambrace.add(
      fastened(
        [outer.at(s, 78), outer.at(s, 97)],
        [inner.at(s, -60), inner.at(s, 0), inner.at(s, 60), outer.at(s, -97), outer.at(s, -74)],
        { wide: 0.018, at: 0.5, over: [outer, inner] },
      ),
    );
  return vambrace.offer({ inner, outer });
}
