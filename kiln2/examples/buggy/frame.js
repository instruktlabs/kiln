// The frame: bent tubes, welded where they meet. One side is drawn, the other is its mirror; then what runs across.
import { mirrored, outline, part, plate, tube } from 'kiln';
import { mounts } from './corner.js';
import { steel } from './materials.js';

/** Two tabs for a bolt along z, welded to the tube beside it. */
/** @param {import('kiln').Place} pin @param {import('kiln').Line} rail */
function tabs(pin, rail) {
  const tabs = part(),
    foot = rail.along({ z: pin.z }),
    out = Math.sign(pin.x - foot.x) * 0.015;
  const shape = outline(
    [
      foot.move([0, 0.021, 0]),
      pin.move([out, 0.015, 0]),
      pin.move([out, -0.015, 0]),
      foot.move([0, -0.021, 0]),
    ],
    { from: '+z', bend: 0.012 },
  );
  for (const s of [-1, 1]) tabs.add(plate(shape, [pin.z + s * 0.0235, pin.z + s * 0.0285], steel));
  return tabs;
}
/** @param {{front:import('kiln').Place,rear:import('kiln').Place}} options */
export function frame({ front, rear }) {
  const frame = part(),
    ends = [mounts(front), mounts(rear)];
  const low = ends[0].low[0].move([-0.045, 0, 0]),
    high = ends[0].high[0].move([-0.045, 0, 0]); // the tubes run beside the bolts
  /** @type {(x:number,p:import('kiln').Place,z:number)=>import('kiln').Triple} */
  const at = (x, p, z) => [x, p.y, z];

  // Bottom rails, and the hoop behind the seats from one to the other.
  const rail = frame.add(
    tube(
      [
        at(low.x, low, 1.6),
        at(low.x, low, 0.66),
        at(0.5, low, 0.38),
        at(0.5, low, -0.42),
        at(low.x, low, -0.7),
        at(low.x, low, -1.5),
      ],
      0.02,
      steel,
      { bend: 0.1 },
    ),
  );
  const other = frame.add(mirrored(rail));
  const hoop = frame.add(
    tube(
      [
        rail.along({ z: -0.34 }),
        [0.57, 0.72, -0.37],
        [0.47, 1.43, -0.42],
        [-0.47, 1.43, -0.42],
        [-0.57, 0.72, -0.37],
        other.along({ z: -0.34 }),
      ],
      0.02,
      steel,
      { bend: 0.13 },
    ),
  );

  const side = part();
  const pillar = side.add(
    tube(
      [
        rail.along({ z: 0.32 }),
        [0.55, 0.6, 0.5],
        [0.55, 0.93, 0.55],
        [0.4, 1.42, 0.22],
        hoop.along({ x: 0.33 }),
      ],
      0.02,
      steel,
      { bend: 0.11 },
    ),
  );
  const nose = side.add(
    tube(
      [
        pillar.along({ y: high.y }),
        at(high.x, high, 0.8),
        at(high.x, high, 1.44),
        rail.along({ z: 1.56 }),
      ],
      0.016,
      steel,
      { bend: 0.05 },
    ),
  );
  const tail = side.add(
    tube(
      [
        hoop.along({ y: high.y }),
        at(high.x, high, -0.76),
        at(high.x, high, -1.4),
        rail.along({ z: -1.47 }),
      ],
      0.016,
      steel,
      { bend: 0.05 },
    ),
  );
  for (const y of [0.62, 0.84]) side.add(tube([pillar.along({ y }), hoop.along({ y })], 0.014, steel));
  side.add(tube([hoop.along({ y: 1.2 }), tail.along({ z: -1.34 })], 0.016, steel));
  for (const [z, rod] of /** @type {const} */ ([
    [1.38, nose],
    [0.93, nose],
    [-0.87, tail],
    [-1.4, tail],
  ]))
    side.add(tube([rail.along({ z }), rod.along({ z })], 0.0125, steel));
  ends.forEach((m, i) => {
    for (const p of [...m.low, ...(i ? [m.tie] : [])]) side.add(tabs(p, rail));
    for (const p of m.high) side.add(tabs(p, [nose, tail][i]));
  });
  const left = mirrored(side.offer({ pillar, nose, tail }));
  frame.add(side);
  frame.add(left);

  // Across: the towers for the dampers, the bar under the dash, the cross tubes, and the floor.
  const [tower] = ends.map(({ eye }, i) => {
    const [a, b] = [
        [nose, left.nose],
        [tail, left.tail],
      ][i],
      tower = frame.add(
        tube(
          [a.along({ z: eye.z }), [0.405, 0.765, eye.z], [-0.405, 0.765, eye.z], b.along({ z: eye.z })],
          0.016,
          steel,
          { bend: 0.045 },
        ),
      );
    for (const s of [-1, 1])
      for (const q of [-1, 1])
        frame.add(
          plate(
            outline(
              [
                [s * 0.375, 0.765, 0],
                [s * 0.445, 0.765, 0],
                [s * 0.445, 0.7, 0],
                [s * 0.405, 0.7, 0],
              ],
              { from: '+z', bend: 0.012 },
            ),
            [eye.z + q * 0.0125, eye.z + q * 0.0175],
            steel,
          ),
        );
    return tower;
  });
  for (const z of [1.5, 0.8, -0.82, -1.44])
    frame.add(tube([rail.along({ z }), other.along({ z })], 0.016, steel));
  const dash = frame.add(tube([pillar.along({ y: 0.8 }), left.pillar.along({ y: 0.8 })], 0.014, steel));
  const floor = frame.add(
    plate(
      outline(
        [
          [0.2, 0, 1.5],
          [0.2, 0, 0.66],
          [0.5, 0, 0.38],
          [0.5, 0, -0.42],
          [0.2, 0, -0.7],
          [-0.2, 0, -0.7],
          [-0.5, 0, -0.42],
          [-0.5, 0, 0.38],
          [-0.2, 0, 0.66],
          [-0.2, 0, 1.5],
        ],
        { from: '+y', bend: 0.04 },
      ),
      [rail.bottom, rail.bottom + 0.003],
      steel,
    ),
  );
  return frame.offer({ rail, hoop, tower, dash, floor });
}
