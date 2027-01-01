// A wheel, drawn lying on its back: y is its axle, and the side that is seen looks up.
import {
  around,
  circle,
  emboss,
  loft,
  outline,
  panel,
  part,
  plate,
  rod,
  turned,
  within,
  without,
} from 'kiln';
import { bare, grey, rubber, silver, zinc } from './materials.js';

// One pitch of the tread, rolled out flat: [round, across]. The other half is the same, half a pitch on.
const PITCH = 0.1204;
/** @type {import('kiln').Span[][]} */
const lugs = [
  [
    [0.004, 0.005],
    [0.05, 0.005],
    [0.05, 0.03],
    [0.032, 0.044],
    [0.004, 0.034],
  ],
  [
    [0.064, 0.007],
    [0.106, 0.018],
    [0.108, 0.05],
    [0.078, 0.05],
    [0.064, 0.036],
  ],
  [
    [0.002, 0.052],
    [0.042, 0.06],
    [0.046, 0.152],
    [0.01, 0.152],
  ],
  [
    [0.06, 0.066],
    [0.104, 0.066],
    [0.1, 0.13],
    [0.066, 0.13],
  ],
];
export function wheel({ radius = 0.36, tread = 0.015 } = {}) {
  const wheel = part();
  const r = radius - tread;
  /** @type {import('kiln').Span[]} */
  const half = [
    [0.18, 0.086],
    [0.18, 0.086],
    [0.197, 0.098],
    [0.225, 0.114],
    [0.262, 0.121],
    [0.3, 0.116],
    [r - 0.017, 0.098],
    [r - 0.004, 0.058],
  ];
  /** @type {(list:import('kiln').Span[])=>import('kiln').Span[]} */
  const other = (list) => list.map(([a, y]) => [a, -y]);
  const tyre = wheel.add(
    turned([...other(half), [r, 0], ...half.toReversed(), other(half)[0]], rubber, { sides: 96 }),
  );
  /** @type {import('kiln').Span[][]} */
  const pitch = [
    ...lugs,
    ...lugs.map((l) => l.map(/** @returns {import("kiln").Span} */ ([x, y]) => [x + PITCH / 2, -y])),
  ];
  const treads = wheel.add(around(18, emboss(tyre, pitch, { high: tread, rounding: 0.0025, slope: 7 })));

  // Barrel, pressed disc with eight windows, and the ring that clamps the tyre.
  const barrel = wheel.add(
    turned(
      [
        [0.172, -0.092],
        [0.191, -0.092],
        [0.191, -0.086],
        [0.179, -0.083],
        [0.176, -0.05],
        [0.16, -0.04],
        [0.16, 0.03],
        [0.176, 0.05],
        [0.179, 0.083],
        [0.191, 0.086],
        [0.191, 0.092],
        [0.172, 0.092],
        [0.169, 0.054],
        [0.154, 0.034],
        [0.154, -0.042],
        [0.169, -0.052],
        [0.172, -0.092],
      ],
      grey,
      { rounding: 0.002 },
    ),
  );
  const dish = loft(
    [
      [0, 0.034],
      [0.05, 0.034],
      [0.072, 0.039],
      [0.095, 0.056],
      [0.125, 0.062],
      [0.172, 0.052],
    ],
    { turned: true },
  );
  const windows = Array.from({ length: 8 }, (_, i) =>
    outline(
      [
        [-13, 0.09],
        [13, 0.09],
        [14, 0.122],
        [0, 0.127],
        [-14, 0.122],
      ].map(([a, q]) => {
        const w = ((a + i * 45) * Math.PI) / 180;
        return [q * Math.sin(w), 0, q * Math.cos(w)];
      }),
      { from: '+y', bend: 0.008 },
    ),
  );
  wheel.add(
    panel(
      without(
        within(dish, circle([0, 0, 0], 0.163, { from: '+y' })),
        windows,
        circle([0, 0, 0], 0.034, { from: '+y' }),
      ),
      silver,
      { thick: 0.0035, edge: 0.005, lip: 0.018, reflect: 0.3 },
    ),
  );
  const ring = wheel.add(
    turned(
      [
        [0.166, 0.093],
        [0.199, 0.093],
        [0.199, 0.098],
        [0.194, 0.104],
        [0.171, 0.104],
        [0.166, 0.099],
        [0.166, 0.093],
      ],
      bare,
      { rounding: 0.0015 },
    ),
  );
  wheel.add(
    around(
      20,
      rod([0, ring.top - 0.001, 0.1825], [0, ring.top + 0.006, 0.1825], 0.0062, zinc, { sides: 6 }),
    ),
  );

  const hub = wheel.add(
    turned(
      [
        [0.033, -0.06],
        // The hub flange bears against the inner edge of the pressed disc.
        [0.033, 0.022],
        [0.048, 0.022],
        [0.048, 0.0345],
        [0.033, 0.0345],
        [0.033, 0.056],
        [0.028, 0.064],
        [0, 0.065],
      ],
      bare,
      { rounding: 0.003 },
    ),
  );
  wheel.add(around(5, rod([0, 0.033, 0.055], [0, 0.053, 0.055], 0.0105, zinc, { sides: 6 })));
  wheel.add(
    turned(
      [
        [0.033, -0.004],
        [0.078, -0.004],
        [0.084, -0.01],
        [0.084, -0.04],
        [0.09, -0.043],
        [0.09, -0.049],
        [0.076, -0.049],
        [0.076, -0.012],
        [0.033, -0.012],
        [0.033, -0.004],
      ],
      bare,
      { rounding: 0.0015 },
    ),
  );
  const drilled = Array.from({ length: 24 }, (_, i) => {
    const a = (i * Math.PI) / 12,
      q = 0.098 + (i % 3) * 0.0105;
    return circle([q * Math.sin(a), 0, q * Math.cos(a)], 0.004, { from: '+y' });
  });
  const brake = wheel.add(
    plate(circle([0, 0, 0], 0.128, { from: '+y' }), [-0.05, -0.04], bare, {
      holes: [circle([0, 0, 0], 0.083, { from: '+y' }), ...drilled],
      rounding: 0.0006,
    }),
  );
  return wheel.offer({ tyre, treads, brake, rim: barrel, hub });
}
