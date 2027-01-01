import { centred, part, plate, rod } from 'kiln';
import { hearth } from './hearth.js';
import { ash, block, chalk, dark, gold, iron, oak, slate, standard, wood } from './works.js';
export function hall() {
  const p = part();
  for (const s of [-1, 1]) {
    block(p, centred(8, 6 * s), [0, 1.34], [58, 58.6]);
    block(p, centred(8, 6 * s), [4.74, 6], [58, 58.6]);
    for (const [a, b] of [
      [2, 5.04],
      [6.04, 7.62],
      [8.62, 10],
    ])
      block(p, centred(b - a, (a + b) * s * 0.5), [1.34, 4.74], [58, 58.6]);
    block(p, centred(0.6, 9.7 * s), [0, 6], [58.6, 67]);
    block(p, centred(0.24, 2.12 * s), [0, 4], [57.77, 58], dark);
    p.add(standard(1.4, 3.3), { x: s * 3.44, y: 4.8, z: 57.905 });
    for (const x of [5.54 * s, 8.12 * s]) {
      for (const { a, b, m } of [
        { a: 1.19, b: 1.34, m: chalk },
        { a: 4.74, b: 4.93, m: ash },
      ])
        block(p, centred(1.42, x), [a, b], [57.73, 58], m);
      for (const d of [-0.53, 0.53]) block(p, centred(0.19, x + d), [1.34, 4.74], [57.86, 58], chalk);
      for (const d of [-0.27, 0, 0.27])
        block(p, centred(0.049, x + d), [1.34, 4.74], [58.18, 58.24], iron);
      for (const h of [2.03, 2.74, 3.45, 4.16])
        block(p, centred(1, x), [h, h + 0.055], [58.24, 58.29], iron);
      p.add(
        plate(
          [
            [x - 0.7, 4.93],
            [x, 5.47],
            [x + 0.7, 4.93],
          ],
          [57.81, 58],
          chalk,
        ),
      );
    }
  }
  block(p, [-10, 10], [0, 6], [67, 67.6]);
  block(p, [-2, 2], [4, 6], [58, 58.6]);
  block(p, [-2.44, 2.44], [4, 4.29], [57.76, 58], dark);
  for (const x of [-9, -6, -3, 0, 3, 6, 9]) block(p, centred(0.24, x), [5.7, 6], [58.6, 67], wood);
  for (const z of [58.85, 66.75]) block(p, [-9.4, 9.4], [5.2, 5.7], centred(0.26, z), dark);
  block(p, [-10, 10], [6, 6.27], [58, 67.6], oak);
  // Pitched roof, long ridge running east-west
  p.add(
    plate(
      [
        [57.26, 6.27],
        [62.8, 11.1],
        [68.34, 6.27],
      ],
      [-10.58, 10.58],
      slate,
      { axis: 'x' },
    ),
  );
  for (const x of [-4.6, 4.6]) {
    for (const i of [-1, 1])
      for (const j of [-1, 1])
        block(p, centred(0.19, x + i * 1.42), [0, 0.84], centred(0.19, 63 + j * 0.53), dark);
    block(p, centred(3.7, x), [0.84, 1], [62.26, 63.74], oak);
    for (const z of [61.59, 64.41]) {
      for (const s of [-1, 1]) block(p, centred(0.25, x + s * 1.16), [0, 0.43], centred(0.34, z), wood);
      block(p, centred(3.25, x), [0.43, 0.53], centred(0.43, z), oak);
    }
    for (const i of [-1, 0, 1]) p.add(rod([x + i, 1, 63], [x + i, 1.27, 63], [0.11, 0.15], gold));
  }
  p.add(hearth());
  return p;
}
