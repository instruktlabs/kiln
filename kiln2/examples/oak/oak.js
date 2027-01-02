import { blend, branch, card, egg, mix, part, scatter, soft } from 'kiln';
import { sprig } from './sprig.js';
import { bark } from './surfaces.js';
import { bough, roots, stub, trunk } from './wood.js';

/** An old oak, alone in a field. The ground is y = 0. It leans towards +x, away from the wind. */
export function oak({ age = 180, lean = 6, broken = true, seed = 3 } = {}) {
  const oak = part();
  const size = (age / 180) ** 0.5;

  // What carries everything: the trunk, and the few limbs that give this oak its character.
  const stem = trunk({ age, lean });
  const boughs = [
    // where on the trunk, towards, rises, reaches, thick
    [1, 75, 62, 5.2, 0.25],
    [1, 250, 48, 5, 0.21],
    [0.8, 155, 32, 5.4, 0.17],
    [0.8, 15, 30, 5.2, 0.17],
    [0.62, 290, 25, 5.3, 0.16],
    [0.6, 85, 16, 6, 0.17],
  ].map(([at, way, rise, long, thick]) =>
    bough(stem.along(at), { way, rise, long: long * size, thick: thick * size }),
  );

  // The crown is where the boughs carry it: a billow on each end, a smaller one on the way there.
  /** @type {(at:import('kiln').Point,wide:number)=>import('kiln').Form} */
  const billow = (at, wide) => egg(at, [wide * size, 0.8 * wide * size, wide * size]);
  const crown = blend(
    0.5,
    ...boughs.map((b) => billow(b.end, 2.4)),
    ...boughs.map((b) => billow(b.along(0.62).move([0, 1.1 * size, 0]), 1.75)),
  );

  // Branches find their own way into the crown. The roots and the broken limb carry none.
  const wood = branch([stem, ...boughs], { fill: crown, apart: 0.5 * size, seed });
  const dead = broken
    ? [stub(stem.along(0.62), { way: 215, rise: 32, long: 1.1, thick: 0.13 * size })]
    : [];
  const skin = oak.add(soft(blend(0.25, wood, ...roots(stem), ...dead), bark));

  // Leaves: a few shoots made in full, kept as cut-out cards, and set on the ends of all the twigs.
  const shoots = [1, 2, 3, 4, 5].map((n) => card(sprig({ seed: n })));
  /** @type {(at:import('kiln').Sample)=>string} */
  const green = (at) => mix(mix('#c4d0c0', '#fff0b8', at.seed), '#a3ad8c', at.deep);
  const leaves = oak.add(
    scatter(shoots, wood.tips, { size: [0.8 * size, 1.3 * size], tilt: 35, tint: green }),
  );

  oak.sway({ top: 0.35, boughs: 0.3, leaves: 0.03 }); // metres, in a gale
  return oak.offer({ skin, leaves });
}
