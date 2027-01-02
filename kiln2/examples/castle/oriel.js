import { centred, paint, part, plate } from 'kiln';
import { ash, block, chalk, dark, oak, slate, stone, wood } from './works.js';
// A cantilever over the rear curtain. Corbels seated into the pier under each projecting beam.
export function oriel() {
  const p = part(),
    glass = paint('#4b5557'),
    plaster = paint('#d6bf97');
  block(p, [-0.93, 0.93], [0, 0.6], [-1.15, 0], ash);
  p.add(
    plate(
      [
        [-1.15, 0.6],
        [0, 0.6],
        [0, 4.54],
        [-0.44, 4.54],
      ],
      [-0.76, 0.76],
      stone,
      { axis: 'x' },
    ),
  );
  block(p, [-0.83, 0.83], [4.54, 4.84], [-0.86, 0], chalk);
  for (const x of [-0.58, 0.58])
    p.add(
      plate(
        [
          [-0.83, 4.84],
          [0, 4.84],
          [0, 5.42],
          [-1.66, 5.42],
        ],
        centred(0.31, x),
        dark,
        { axis: 'x' },
      ),
    );
  block(p, [-1.85, 1.85], [5.42, 5.7], [-1.79, 0], wood);
  block(p, [-1.71, 1.71], [5.7, 8.41], [-1.61, 0], plaster);
  block(p, [-1.74, 1.74], [8.41, 8.56], [-1.76, 0], wood);
  for (const x of [-1.58, 0, 1.58]) block(p, centred(0.16, x), [5.7, 8.41], [-1.77, -1.61], dark);
  for (const s of [-1, 1]) {
    const x = 0.81 * s;
    block(p, centred(1.06, x), [6.48, 7.98], [-1.68, -1.61], glass);
    block(p, centred(1.26, x), [6.37, 6.48], [-1.855, -1.61], oak);
    block(p, centred(1.26, x), [7.98, 8.11], [-1.81, -1.61], oak);
    for (const t of [-0.51, 0, 0.51])
      block(p, centred(0.069, x + t), [6.48, 7.98], [-1.75, -1.68], wood);
    for (const t of [-0.255, 0.255]) block(p, centred(0.441, x + t), [7.41, 7.48], [-1.75, -1.68], wood);
  }
  p.add(
    plate(
      [
        [-1.74, 8.56],
        [0, 10.41],
        [1.74, 8.56],
      ],
      [-1.61, 0],
      plaster,
    ),
  );
  block(p, [-0.07, 0.07], [8.56, 10.31], [-1.72, -1.61], dark);
  p.add(
    plate(
      [
        [-1.92, 8.56 - (0.18 * 1.85) / 1.74],
        [0, 10.41],
        [1.92, 8.56 - (0.18 * 1.85) / 1.74],
        [1.92, 8.56 - (0.18 * 1.85) / 1.74 + 0.19],
        [0, 10.6],
        [-1.92, 8.56 - (0.18 * 1.85) / 1.74 + 0.19],
      ],
      [-1.98, 0],
      slate,
    ),
  );
  return p;
}
