// A bucket seat on its runners, drawn round the place on the floor under it; it looks along +z.
import { blend, limb, loft, panel, part, rod, soft } from 'kiln';
import { grey, steel, vinyl } from './materials.js';

export function seat() {
  const seat = part();
  // From the front of the cushion, along the floor and up the back. Each curve starts in the middle.
  const shape = loft(
    [
      [
        [0, 0.185, 0.27],
        [0.1, 0.185, 0.27],
        [0.18, 0.2, 0.265],
        [0.225, 0.255, 0.25],
      ],
      [
        [0, 0.115, 0.1],
        [0.1, 0.115, 0.1],
        [0.19, 0.14, 0.1],
        [0.235, 0.24, 0.1],
      ],
      [
        [0, 0.095, -0.08],
        [0.1, 0.097, -0.08],
        [0.19, 0.135, -0.07],
        [0.24, 0.265, -0.03],
      ],
      [
        [0, 0.26, -0.2],
        [0.1, 0.262, -0.195],
        [0.2, 0.3, -0.15],
        [0.245, 0.37, -0.06],
      ],
      [
        [0, 0.52, -0.27],
        [0.1, 0.52, -0.265],
        [0.2, 0.53, -0.215],
        [0.24, 0.545, -0.13],
      ],
      [
        [0, 0.76, -0.33],
        [0.08, 0.758, -0.325],
        [0.14, 0.75, -0.295],
        [0.17, 0.74, -0.25],
      ],
    ],
    { mirrored: true },
  );
  const shell = seat.add(panel(shape, grey, { thick: 0.004, edge: 0.007, lip: 0.014, corner: 0.05 }));
  // The cover: fat rolls side by side, along the seat and up the back.
  /** @type {(x:number,r:number)=>import('kiln').Strand[]} */
  const roll = (x, r) => [
    limb([x, 0.175, 0.215], [x, 0.15, -0.06], r),
    limb([x, 0.235, -0.135], [x * 0.9, 0.62, -0.235], r),
  ];
  seat.add(
    soft(
      blend(
        0.012,
        ...[-0.135, -0.045, 0.045, 0.135].flatMap((x) => roll(x, Math.abs(x) > 0.1 ? 0.052 : 0.046)),
      ),
      vinyl,
      { detail: 0.014 },
    ),
  );
  for (const s of [-1, 1]) {
    seat.add(rod([s * 0.13, 0.012, -0.17], [s * 0.13, 0.012, 0.22], 0.012, steel));
    for (const z of [-0.06, 0.12])
      seat.add(rod([s * 0.13, 0.012, z], [s * 0.13, 0.125, z], 0.009, steel));
  }
  return seat.offer({ shell });
}
