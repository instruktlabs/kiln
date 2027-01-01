import { blend, part, random, soft, spread, strand } from 'kiln';
import { acorn } from './acorn.js';
import { leaf } from './leaf.js';
import { twig } from './surfaces.js';

/** The end of an oak shoot. It grows along y, and z is the side the light comes from. */
export function sprig({ long = 0.6, seed = 1, acorns = 2 } = {}) {
  const sprig = part();
  const some = random(seed);

  /** @type {import('kiln').Triple} */
  const mid = [some(-0.05, 0.05), long * 0.5, 0.01];
  /** @type {import('kiln').Triple} */
  const tip = [some(-0.04, 0.04), long * 0.86, 0.02];
  const stem = strand(
    [
      [[0, 0, 0], 0.0045],
      [mid, 0.0035],
      [tip, 0.002],
    ],
    { waver: 0.06 },
  );
  const first = some(0, 1) < 0.5 ? 1 : -1;
  const twigs = spread(10, 0.08, 0.88).map((t, i) => {
    const from = stem.along(t);
    const side = first * (i % 2 ? 1 : -1);
    const end = from.go(
      [side, some(0.4, 1.2), some(-0.15, 0.3)],
      long * some(0.3, 0.5) * (1 - 0.55 * t),
    );
    return strand(
      [
        [from, 0.0028],
        [end, 0.0016],
      ],
      { waver: 0.1 },
    );
  });
  const wood = sprig.add(soft(blend(0.004, stem, ...twigs), twig));

  // Oak leaves crowd at the end of every shoot, each a good third of a turn on from the last.
  for (const shoot of [stem, ...twigs])
    for (const [i, t] of spread(7, 0.35, 1).entries()) {
      const lobes = some(0, 1) < 0.5 ? 4 : 5;
      const one = leaf({
        long: some(0.07, 0.135),
        lobes,
        fold: some(10, 30),
        curl: some(10, 55),
        hue: some(0, 1),
      });
      const on = shoot.along(t, { round: i * 137.5 + some(-20, 20), lean: 55 - 35 * t });
      sprig.add(one, { on, face: '+z', into: wood });
    }

  for (const shoot of twigs.slice(0, acorns))
    sprig.add(acorn(), { on: shoot.along(0.6, { round: 180 }), into: wood });
  return sprig;
}
