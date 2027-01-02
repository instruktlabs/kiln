import { part, rivet, strap, tube } from '../engine/words.mjs';
import { brass, leather } from './looks.js';

/** A frame with its tongue for a strap `wide` metres wide. The strap runs along y and comes out of the front. */
export function buckle(wide, r = 0.0017) {
  const buckle = part(),
    x = wide / 2 + 1.6 * r,
    y = 0.36 * wide + 0.002;
  buckle.add(
    tube(
      [
        [-x, -y, r],
        [x, -y, r],
        [x, y, r],
        [-x, y, r],
      ],
      r,
      brass,
      { closed: true, bend: 0.3 * wide, sides: 7 },
    ),
    { as: 'buckle' },
  );
  buckle.add(
    tube(
      [
        [0, -y, r],
        [0, -0.3 * y, 2.6 * r],
        [0, y + r, 2.2 * r],
      ],
      0.72 * r,
      brass,
      { bend: 0.005, sides: 6 },
    ),
    { as: 'buckle' },
  );
  return buckle;
}
/** A loop of leather that holds the free end down. */
export const keeper = (wide, thick = 0.003) => {
  const x = wide / 2 + 0.0014,
    z = 2 * thick + 0.0012;
  return tube(
    [
      [-x, 0, -0.001],
      [-x, 0, z],
      [x, 0, z],
      [x, 0, -0.001],
    ],
    [0.0009, 0.0042],
    leather,
    { bend: 0.002, sides: 8 },
  );
};
/** A strap from one plate to another: riveted to the first, through a buckle on the second, and on through a keeper to its free end. */
export function fastened(from, places, { wide = 0.021, at = 0.55, over }) {
  const all = part();
  const own = all.add(strap([...from, ...places], { wide, thick: 0.0028, over, tip: true }, leather), {
    as: 'strap',
  });
  all.add(buckle(wide), { against: own.at(at) });
  all.add(keeper(wide), { against: own.at(at + 0.17), as: 'strap', off: -0.0028 });
  for (const s of [0.045, 0.12]) all.add(rivet(0.0036, brass), { against: own.at(s), as: 'rivet' });
  return all.offer({ strap: own });
}
