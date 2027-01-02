import { centred, paint, part, plate, ring, rod } from 'kiln';
import {
  ash,
  block,
  chalk,
  dark,
  gold,
  iron,
  oak,
  rust,
  shade,
  standard,
  stone,
  wood,
} from './works.js';
export function hearth() {
  const p = part(),
    flame = paint('#f99e3a'),
    wax = paint('#ffd17d');
  // A pair of tall wing panels and the patron's seat on a stepped dais.
  block(p, [-2.03, 2.03], [0, 0.18], [66.08, 67], wood);
  for (const s of [-1, 1]) {
    const x = s * 0.71;
    block(p, centred(0.16, x), [0.18, 2.48], [66.77, 66.97], dark);
    block(p, centred(0.15, x), [0.18, 1.03], [66.13, 66.3], wood);
    block(p, centred(0.16, x), [1.03, 1.16], [66.09, 66.77], oak);
    p.add(rod([x, 2.48, 66.87], [x, 2.73, 66.87], [0.108, 0.02], gold, { sides: 6 }));
    p.add(standard(1.31, 3.57), { x: s * 2.46, y: 4.72, z: 66.905 });
    p.add(standard(0.94, 2.67), { x: s * 4.18, y: 4.72, z: 66.905 });
  }
  block(p, [-0.63, 0.63], [0.18, 2.39], [66.77, 66.95], wood);
  block(p, [-0.63, 0.63], [0.54, 0.76], [66.14, 66.77], rust);
  p.add(
    plate(
      [
        [-0.63, 2.39],
        [0.63, 2.39],
        [0, 2.96],
      ],
      [66.77, 66.95],
      oak,
    ),
  );
  p.add(
    plate(
      [
        [-0.31, 2],
        [0, 2.62],
        [0.31, 2],
        [0, 1.55],
      ],
      [66.73, 66.77],
      gold,
    ),
  );
  for (const s of [-1, 1]) {
    const x = s * 7.3;
    block(p, centred(3.32, x), [0, 0.23], [66.16, 67], ash);
    block(p, centred(2.4, x), [0.23, 1.85], [66.91, 67], shade);
    for (const d of [-1.39, 1.39]) block(p, centred(0.38, x + d), [0.23, 1.85], [66.33, 67], stone);
    block(p, centred(3.46, x), [1.85, 2.12], [66.23, 67], chalk);
    p.add(
      plate(
        [
          [x - 1.56, 2.12],
          [x + 1.56, 2.12],
          [x + 0.58, 3.56],
          [x - 0.58, 3.56],
        ],
        [66.37, 67],
        ash,
      ),
    );
    block(p, centred(1.16, x), [3.56, 5.2], [66.37, 67], stone);
    for (let i = -4; i <= 4; i++) {
      const u = x + i * 0.236;
      block(p, centred(0.215, u), [0.23, 0.41], [66.43, 66.86], dark);
      const h = 0.5 + 0.43 * Math.sin(i * 79 + 2) ** 2;
      p.add(rod([u, 0.41, 66.65], [u, h, 66.65], [0.097, 0.018], i % 2 ? flame : wax, { sides: 5 }));
    }
  }
  // Ring of candles suspended clear of the path.
  p.add(rod([0, 3.67, 63], [0, 5.7, 63], 0.034, iron));
  block(p, [-0.13, 0.13], [3.59, 3.67], [62.87, 63.13], gold);
  block(p, [-1.15, 1.15], [3.56, 3.59], [62.97, 63.03], iron);
  for (const a of [0, 1, 2, 3, 4, 5, 6, 7]) {
    const x = 1.16 * Math.cos(((a + 0.5) * Math.PI) / 4),
      z = 63 + 1.16 * Math.sin(((a + 0.5) * Math.PI) / 4);
    p.add(rod([x, 3.56, z], [x, 3.8, z], 0.057, wax, { sides: 8 }));
    p.add(rod([x, 3.8, z], [x, 3.97, z], [0.044, 0.007], flame, { sides: 6 }));
  }
  p.add(ring([0, 3.4, 63], [0, 3.56, 63], { inner: 1.04, outer: 1.28 }, iron));
  return p;
}
