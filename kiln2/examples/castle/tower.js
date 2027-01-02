import { around, part, plate, rod } from 'kiln';
import { ash, block, chalk, gold, rust, shade, sky, slate, stone, wood } from './works.js';
export function tower({ h = 12, r = 3.1 } = {}) {
  const p = part();
  /** @param {number} a @param {number} b @param {number} ra @param {number} rb @param {import('kiln').Ink} m */
  function drum(a, b, ra, rb, m, sides = 24) {
    return p.add(rod([0, a, 0], [0, b, 0], [ra, rb], m, { sides }));
  }
  drum(0, 2, r + 0.5, r + 0.1, ash);
  drum(2, 2.25, r + 0.15, r + 0.15, chalk);
  drum(2.25, h - 2.6, r, r, stone);
  drum(h - 2.6, h - 2.32, r, r + 0.42, ash);
  drum(h - 2.32, h - 2.09, r + 0.42, r + 0.42, chalk);
  drum(h - 2.09, h, r + 0.25, r + 0.25, stone);
  const bay = part();
  block(bay, [-0.25, 0.25], [h - 3.23, h - 2.6], [r, r + 0.35], ash);
  block(bay, [-0.24, 0.24], [h - 1.84, h - 0.46], [r + 0.25, r + 0.31], shade);
  block(bay, [-0.42, 0.42], [h - 1.97, h - 1.84], [r + 0.25, r + 0.42], chalk);
  p.add(around(12, bay, { about: 'y' }));
  drum(h, h + 0.24, r + 0.62, r + 0.62, wood);
  drum(h + 0.24, h + 1.54, r + 0.94, r - 0.12, slate);
  drum(h + 1.54, h + 6.3, r, 0.07, sky);
  drum(h + 6.3, h + 6.56, 0.16, 0.16, gold);
  drum(h + 6.56, h + 7.94, 0.065, 0.065, wood);
  p.add(
    plate(
      [
        [0.065, h + 7.87],
        [2, h + 7.65],
        [1.35, h + 7.38],
        [2.24, h + 7.2],
        [0.065, h + 7.06],
      ],
      [-0.025, 0.025],
      rust,
    ),
  );
  return p;
}
