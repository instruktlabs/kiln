// An air-cooled flat four, drawn round the middle of its crankshaft, which runs along z. Its pulley looks back.
import { another, around, blend, box, limb, part, rod, soft, tube, turned } from 'kiln';
import { bare, cast, grey, rubber, rust, steel, zinc } from './materials.js';

function cylinder() {
  // drawn upright: y runs away from the crankshaft
  const cylinder = part();
  /** @type {import('kiln').Span[]} */
  const fins = Array.from({ length: 9 }, (_, i) => 0.075 + i * 0.0095).flatMap((y) => [
    [0.046, y],
    [0.06, y],
    [0.06, y + 0.003],
    [0.046, y + 0.003],
  ]);
  cylinder.add(turned([[0.046, 0.05], ...fins, [0.046, 0.165]], cast, { rounding: 0, sides: 32 }));
  const head = cylinder.add(box({ x: [-0.062, 0.062], y: [0.16, 0.205], z: [-0.062, 0.062] }, cast));
  const cover = cylinder.add(
    box({ x: [-0.045, 0.045], y: [head.top, head.top + 0.028], z: [-0.056, 0.056] }, grey),
  );
  for (const x of [-0.028, 0.028])
    cylinder.add(rod([x, cover.top - 0.001, 0], [x, cover.top + 0.006, 0], 0.006, zinc, { sides: 6 }));
  return cylinder;
}
export function engine() {
  const engine = part();
  const block = engine.add(
    soft(
      blend(
        0.03,
        limb([0, 0, -0.15], [0, 0, 0.17], 0.082),
        limb([0, -0.07, -0.12], [0, -0.07, 0.13], 0.06),
      ),
      cast,
      { detail: 0.012 },
    ),
  );
  engine.add(
    turned(
      [
        [0.075, 0.14],
        [0.14, 0.185],
        [0.15, 0.187],
        [0.15, 0.203],
        [0.128, 0.205],
        [0.092, 0.3],
        [0.045, 0.335],
        [0, 0.335],
      ],
      cast,
      { rounding: 0.006 },
    ),
    { at: [0, 0, 0], toward: '+z' },
  ); // bell housing
  engine.add(around(10, rod([0, 0.176, 0.14], [0, 0.209, 0.14], 0.006, zinc, { sides: 6 })), {
    at: [0, 0, 0],
    toward: '+z',
  });
  const one = cylinder();
  for (const s of [-1, 1])
    for (const z of [-0.078, 0.078]) {
      engine.add(another(one), { at: [s * 0.018, 0, z], toward: s < 0 ? '-x' : '+x' });
      // each pipe leaves the head below and bends back to the silencer
      engine.add(
        tube(
          [
            [s * 0.205, -0.045, z],
            [s * 0.205, -0.125, z],
            [s * (0.13 + z * 0.4), -0.125, -0.25],
            [s * (0.13 + z * 0.4), -0.03, -0.3],
          ],
          0.0165,
          rust,
          { bend: 0.045 },
        ),
      );
    }
  engine.add(
    turned(
      [
        [0.045, -0.235],
        [0.062, -0.205],
        [0.062, 0.205],
        [0.045, 0.235],
      ],
      rust,
      { rounding: 0.008 },
    ),
    { at: [0, -0.02, -0.31], toward: '+x' },
  );
  engine.add(
    tube(
      [
        [0.1, 0.01, -0.31],
        [0.1, 0.09, -0.33],
        [0.1, 0.12, -0.44],
      ],
      0.022,
      rust,
      { bend: 0.05 },
    ),
  );
  // Pulley, belt and fan
  engine.add(
    turned(
      [
        [0.024, 0.13],
        [0.024, 0.155],
        [0.07, 0.155],
        [0.06, 0.163],
        [0.07, 0.171],
        [0, 0.171],
      ],
      bare,
    ),
    { at: [0, 0, 0], toward: '-z' },
  );
  const fan = engine.add(
    turned(
      [
        [0.085, -0.05],
        [0.105, -0.03],
        [0.105, 0.05],
        [0.085, 0.06],
        [0.06, 0.02],
        [0, 0.02],
      ],
      grey,
      { rounding: 0.005 },
    ),
    { at: [0, 0.185, -0.05], toward: '-z' },
  );
  engine.add(around(8, rod([0.02, 0.022, 0], [0.072, 0.03, 0.02], 0.006, bare)), {
    at: [0, 0.185, -0.05],
    toward: '-z',
  });
  for (const s of [-1, 1])
    engine.add(
      tube(
        [
          [s * 0.063, 0.015, -0.163],
          [s * 0.055, 0.19, -0.163],
        ],
        0.0045,
        rubber,
      ),
    );
  // Two carburettors with their filters
  for (const s of [-1, 1]) {
    engine.add(
      tube(
        [
          [s * 0.174, 0.038, 0],
          [s * 0.16, 0.143, 0],
        ],
        0.022,
        bare,
      ),
    );
    engine.add(
      turned(
        [
          [0.034, 0.14],
          [0.04, 0.145],
          ...Array.from(
            { length: 11 },
            /** @returns {import('kiln').Span} */ (_, i) => [i % 2 ? 0.046 : 0.04, 0.15 + i * 0.006],
          ),
          [0.046, 0.215],
          [0.04, 0.224],
        ],
        steel,
        { rounding: 0, sides: 32 },
      ),
      { at: [s * 0.16, 0, 0] },
    );
  }
  return engine.offer({ block, fan });
}
