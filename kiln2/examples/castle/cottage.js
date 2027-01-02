import { centred, paint, part, plate, rod } from 'kiln';
import { ash, block, chalk, dark, gold, iron, oak, shade, slate, stone, wood } from './works.js';
// Closed bakehouse. One timber frame on a stone sill, jettied upper storey.
export function cottage({ open = false } = {}) {
  const p = part(),
    plaster = paint('#c6a777');
  if (open) {
    for (const s of [-1, 1]) {
      block(p, centred(1.7, 1.9 * s), [0, 2.7], [0, 0.27], plaster);
      block(p, centred(0.25, 2.625 * s), [0, 2.7], [0.27, 3.32], ash);
    }
    block(p, [-2.75, 2.75], [0, 2.7], [3.32, 3.6], stone);
  } else {
    block(p, [-2.75, 2.75], [0, 0.42], [0, 3.6], ash);
    block(p, [-2.75, 2.75], [0.42, 2.7], [0, 3.6], plaster);
  }
  block(p, [-2.81, 2.81], [2.7, 2.96], [-0.46, 3.63], dark);
  block(p, [-2.75, 2.75], [2.96, 5.57], [-0.32, 3.6], chalk);
  p.add(
    plate(
      [
        [-2.75, 5.57],
        [0, 8.04],
        [2.75, 5.57],
      ],
      [-0.32, 3.6],
      plaster,
    ),
  );
  p.add(
    plate(
      [
        [-3.05, 5.3],
        [0, 8.04],
        [3.05, 5.3],
        [3.05, 5.53],
        [0, 8.27],
        [-3.05, 5.53],
      ],
      [-0.69, 3.95],
      slate,
    ),
  );
  for (const x of [-2.62, -0.76, 0.76, 2.62]) {
    block(
      p,
      centred(0.18, open && Math.abs(x) < 1 ? Math.sign(x) * 0.875 : x),
      [0, 2.7],
      [-0.17, 0],
      dark,
    );
    block(p, centred(0.18, x), [2.96, 5.57], [-0.5, -0.32], dark);
  }
  block(p, [-2.54, 2.54], [5.57, 5.73], [-0.54, -0.32], dark);
  block(p, [-0.09, 0.09], [5.73, 7.93], [-0.51, -0.32], wood);
  for (const s of [-1, 1]) {
    const x = s * 1.66;
    for (const [y, z] of [
      [1.37, 0],
      [3.66, -0.32],
    ]) {
      block(p, centred(1.16, x), [y, y + 0.93], [z - 0.045, z], shade);
      block(p, centred(1.39, x), [y - 0.14, y], [z - 0.24, z], wood);
      block(p, centred(1.39, x), [y + 0.93, y + 1.04], [z - 0.15, z], wood);
      for (const d of [-0.58, 0, 0.58])
        block(p, centred(0.08, x + d), [y, y + 0.93], [z - 0.112, z - 0.045], oak);
      for (const d of [-0.29, 0.29])
        block(p, centred(0.5, x + d), [y + 0.52, y + 0.58], [z - 0.084, z - 0.045], oak);
    }
    const a = 0.86 * s,
      b = 2.52 * s;
    p.add(
      plate(
        [
          [a, 3],
          [b, 3.32],
          [b, 3.46],
          [a, 3.14],
        ],
        [-0.44, -0.32],
        wood,
      ),
    );
    p.add(
      plate(
        [
          [0.14 * s, 5.74],
          [1.3 * s, 6.68],
          [1.17 * s, 6.79],
          [0.14 * s, 5.96],
        ],
        [-0.44, -0.32],
        wood,
      ),
    );
  }
  if (!open) {
    for (let i = 0; i < 8; i++)
      block(p, [-0.64 + i * 0.16, -0.482 + i * 0.16], [0, 2.22], [-0.105, 0], i % 2 ? wood : oak);
    for (const y of [0.37, 1.87]) block(p, [-0.61, 0.55], [y, y + 0.12], [-0.155, -0.105], iron);
    p.add(rod([0.39, 1.04, -0.105], [0.39, 1.04, -0.19], 0.074, gold));
    block(p, [-0.67, 0.67], [2.22, 2.48], [-0.17, 0], dark);
  } else block(p, [-0.785, 0.785], [2.52, 2.7], [-0.17, 0], dark);
  // The stack is on the far slope, its foot cut to that angle.
  p.add(
    plate(
      [
        [1.21, 8.27 - (1.21 * 2.74) / 3.05],
        [1.91, 8.27 - (1.91 * 2.74) / 3.05],
        [1.91, 8.62],
        [1.21, 8.62],
      ],
      [2.4, 3.07],
      ash,
    ),
  );
  block(p, [1.13, 1.99], [8.62, 8.81], [2.31, 3.15], chalk);
  return p;
}
