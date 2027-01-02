import { centred, paint, part, plate, rod } from 'kiln';
import { ash, block, chalk, dark, gold, iron, oak, rust, slate, stone, wood } from './works.js';

const steel = paint('#c7d0ce', { metal: 0.58, rough: 0.32 }),
  hot = paint('#ff7735');
// An open-sided forge, marked by a shield above a rack of newly ground blades.
export function armoury() {
  const p = part();
  block(p, [-4.8, 4.8], [0, 4.6], [4.42, 4.8], stone);
  for (const x of [-4.6, -2, 2, 4.6]) {
    block(p, centred(0.29, x), [0, 0.4], [0.12, 0.62], ash);
    block(p, centred(0.24, x), [0.4, 3.75], [0.25, 0.49], wood);
    block(p, centred(0.39, x), [3.75, 4], [0.17, 0.57], oak);
  }
  for (const x of [-4.6, 4.6]) block(p, centred(0.34, x), [0, 3.96], [0.62, 4.42], stone);
  block(p, [-4.9, 4.9], [4, 4.38], [0.08, 0.66], dark);
  block(p, [-4.94, 4.94], [4.38, 4.6], [0, 0.73], wood);
  p.add(
    plate(
      [
        [-0.47, 4.6],
        [2.41, 7.1],
        [5.29, 4.6],
      ],
      [-5.1, 5.1],
      slate,
      { axis: 'x' },
    ),
  );
  // Front heraldry. Fullers, quillons and pointed ends, each blade on a socket.
  block(p, [-0.65, 0.65], [4.16, 4.36], [0, 0.08], wood);
  p.add(
    plate(
      [
        [-1.03, 4.46],
        [1.03, 4.46],
        [0.83, 3.45],
        [0, 2.91],
        [-0.83, 3.45],
      ],
      [-0.07, 0],
      rust,
    ),
  );
  p.add(
    plate(
      [
        [-0.7, 4.32],
        [0.7, 4.32],
        [0.54, 3.64],
        [0, 3.22],
        [-0.54, 3.64],
      ],
      [-0.096, -0.07],
      dark,
    ),
  );
  p.add(
    plate(
      [
        [-0.49, 4.2],
        [0.49, 4.2],
        [0.23, 4],
        [0.13, 4],
        [0.13, 3.78],
        [0.43, 3.6],
        [-0.43, 3.6],
        [-0.13, 3.78],
        [-0.13, 4],
        [-0.4, 4],
      ],
      [-0.128, -0.096],
      gold,
    ),
  );
  block(p, [-4.33, -2.27], [0, 0.38], [0.23, 1.28], dark);
  for (let i = 0; i < 5; i++) {
    const x = -4.08 + i * 0.39;
    block(p, centred(0.076, x), [0.38, 0.79], [0.39, 0.47], oak);
    block(p, centred(0.28, x), [0.79, 0.89], [0.34, 0.52], gold);
    p.add(
      plate(
        [
          [x - 0.088, 0.89],
          [x + 0.088, 0.89],
          [x + 0.052, 2.22],
          [x, 2.51],
          [x - 0.052, 2.22],
        ],
        [0.396, 0.48],
        steel,
      ),
    );
    block(p, centred(0.019, x), [0.89, 2.1], [0.385, 0.396], iron);
  }
  for (const x of [-3.89, -3.18, -2.47, -1.76, -1.05]) {
    p.add(rod([x, 0, 3.86], [x, 2.81, 3.86], 0.049, oak, { sides: 8 }));
    p.add(rod([x, 2.81, 3.86], [x, 3.49, 3.86], [0.146, 0.008], steel, { sides: 5 }));
  }
  for (const x of [-3.52, -2.62, -1.72]) {
    p.add(rod([x, 1.21, 4.42], [x, 1.21, 4.17], 0.416, oak));
    p.add(rod([x, 1.21, 4.17], [x, 1.21, 4.13], 0.34, iron));
    p.add(rod([x, 1.21, 4.13], [x, 1.21, 4.02], [0.15, 0.06], gold));
  }
  // Smith's anvil, tapering horn and upsetting block.
  p.add(rod([0, 0, 1.64], [0, 0.61, 1.64], 0.46, wood, { sides: 10 }));
  p.add(
    plate(
      [
        [-0.4, 0.61],
        [0.4, 0.61],
        [0.22, 0.77],
        [0.22, 0.96],
        [0.54, 1.14],
        [-0.52, 1.14],
        [-0.22, 0.96],
        [-0.22, 0.77],
      ],
      [1.46, 1.82],
      iron,
    ),
  );
  block(p, [-0.54, 0.58], [1.14, 1.22], [1.41, 1.87], steel);
  p.add(rod([0.58, 1.18, 1.64], [1.02, 1.18, 1.64], [0.04, 0.008], steel));
  block(p, [1.27, 4.25], [0, 0.91], [2.81, 4.42], ash);
  block(p, [1.18, 4.34], [0.91, 1.08], [2.77, 4.42], chalk);
  block(p, [1.48, 4.04], [1.08, 1.25], [2.92, 4.36], iron);
  for (let i = 0; i < 10; i++) {
    const x = 1.67 + i * 0.24;
    p.add(
      rod([x, 1.25, 3.45], [x, 1.76 + 0.24 * Math.sin(i * 3.4), 3.45], [0.11, 0.01], hot, { sides: 6 }),
    );
  }
  p.add(
    plate(
      [
        [1.12, 2.32],
        [4.37, 2.32],
        [3.36, 3.5],
        [2.13, 3.5],
      ],
      [2.76, 4.42],
      ash,
    ),
  );
  block(p, [2.13, 3.36], [3.5, 4.6], [3.2, 4.42], stone);
  return p;
}
