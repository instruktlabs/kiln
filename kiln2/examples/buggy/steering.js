// Rack, column and steering wheel.
import { around, ball, outline, part, plate, rod, tube, turned } from 'kiln';
import { cast, chrome, rubber, steel, vinyl } from './materials.js';

/** The steering wheel, drawn lying: y is the line it turns on. */
function handwheel(r = 0.165) {
  const wheel = part();
  /** @type {import('kiln').Span[]} */
  const grip = Array.from({ length: 12 }, (_, i) => [
    r + 0.0145 * Math.cos((i * Math.PI) / 6),
    0.0145 * Math.sin((i * Math.PI) / 6),
  ]);
  wheel.add(turned([...grip, grip[0]], vinyl, { sides: 96 }));
  wheel.add(
    turned(
      [
        [0.03, -0.03],
        [0.03, -0.018],
        [0.022, -0.01],
        [0, -0.01],
      ],
      steel,
      { rounding: 0.002 },
    ),
  );
  wheel.add(
    around(
      3,
      plate(
        outline(
          [
            [-0.016, 0, 0],
            [0.016, 0, 0],
            [0.011, 0, r - 0.006],
            [-0.011, 0, r - 0.006],
          ],
          { from: '+y', bend: 0.006 },
        ),
        [-0.0215, -0.018],
        cast,
      ),
    ),
  );
  return wheel;
}
/** @param {{frame:import('kiln').Thing,tie:import('kiln').Place,hands:import('kiln').Place,by?:number}} options */
export function steering({ frame, tie, hands, by = 0.055 }) {
  const steering = part();
  const rack = steering.add(part());
  const bar = rack.add(rod(tie.move([-2 * tie.x, 0, 0]), tie, 0.011, chrome));
  steering.add(tube([bar.along({ x: -0.16 }), bar.along({ x: 0.16 })], 0.022, cast));
  /** @type {import('kiln').Span[]} */
  const folds = Array.from({ length: 9 }, (_, i) => [i % 2 ? 0.027 : 0.02, i * 0.009]);
  for (const s of [-1, 1])
    steering.add(turned([...folds, [0, 0.072]], rubber, { rounding: 0.002 }), {
      at: bar.along({ x: s * 0.155 }),
      toward: s > 0 ? '+x' : '-x',
    });

  // The column goes round the driver's feet: two rods with a joint between them.
  const pinion = bar.along({ x: 0.1 }).move([0, 0.005, -0.012]),
    joint = steering.add(ball([hands.x, 0.56, 0.74], 0.019, steel));
  steering.add(rod(pinion, joint.mid, 0.009, steel));
  const column = steering.add(rod(joint.mid, hands, 0.011, steel));
  const wheel = steering.add(handwheel(), {
    at: hands,
    toward: hands.move([hands.x - joint.mid.x, hands.y - joint.mid.y, hands.z - joint.mid.z]),
  });

  steering.join(rack, frame, { slides: bar });
  const steer = steering
    .drive(rack, { toward: '-x', by: [-by, by] })
    .also(wheel, { on: column, turns: [-270, 270] });
  return steering.offer({ rack, wheel, column, steer });
}
