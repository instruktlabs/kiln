// One corner, drawn where it stands on the right side: wheel, upright, two wishbones, tie rod, spring and damper.
import { ball, blend, coil, limb, outline, part, plate, rod, soft, tube, turned } from 'kiln';
import { bare, cast, chrome, steel, yellow, zinc } from './materials.js';

/** Where a corner holds on to the frame, from the middle of its wheel. The frame asks the same. */
/** @param {import('kiln').Place} hub */
export const mounts = (hub) => ({
  low: [0.16, -0.21].map((z) => hub.move([-0.515, -0.135, z])),
  high: [0.13, -0.13].map((z) => hub.move([-0.425, 0.09, z])),
  eye: hub.move([-0.33, 0.355, -0.012]),
  tie: hub.move([-0.465, -0.06, -0.128]),
});
/** A bolt along z through a place, with a head and a nut. */
/** @param {import('kiln').Place} at @param {number} half @param {number} r */
function bolt(at, half, r) {
  const bolt = part();
  const pin = bolt.add(rod(at.move([0, 0, -half]), at.move([0, 0, half]), r, zinc));
  for (const s of [-1, 1])
    bolt.add(
      rod(at.move([0, 0, s * half]), at.move([0, 0, s * (half + r * 1.3)]), r * 1.75, zinc, {
        sides: 6,
      }),
    );
  return bolt.offer({ pin });
}
/** A cup round the ball, a bush on each pin, and two legs between them. */
/** @param {{at:import('kiln').Place,pins:import('kiln').Place[],knee:(p:import('kiln').Place)=>import('kiln').Place,r:number}} opts */
function wishbone({ at, pins, knee, r }) {
  const arm = part();
  const cup = arm.add(tube([at.move([0, -0.019, 0]), at.move([0, 0.017, 0])], 0.023, steel));
  const legs = pins.map((p) => {
    const bush = arm.add(tube([p.move([0, 0, -0.022]), p.move([0, 0, 0.022])], 0.019, steel));
    return arm.add(
      tube([bush.along({ z: p.z }), knee(p), cup.along({ y: at.y })], r, steel, { bend: 0.07 }),
    );
  });
  return arm.offer({ legs });
}
/** @param {{hub:import('kiln').Place,rack:import('kiln').Thing,frame:import('kiln').Thing,wheel:import('kiln').Thing,travel?:import('kiln').Span}} options */
export function corner({ hub, rack, frame, wheel, travel = [-0.1, 0.11] }) {
  const corner = part(),
    { low, high, eye: top, tie: end } = mounts(hub);

  // The upright, with its balls placed from the middle of the wheel.
  const knuckle = corner.add(part());
  const lowBall = knuckle.add(ball(hub.move([-0.085, -0.118, 0]), 0.016, chrome));
  const highBall = knuckle.add(ball(hub.move([-0.115, 0.122, -0.012]), 0.014, chrome));
  const steerBall = knuckle.add(ball(hub.move([-0.098, -0.042, -0.128]), 0.011, chrome));
  const bearing = hub.move([-0.088, 0, 0]);
  /** @type {[import('kiln').Thing,number,number][]} */
  const studs = [
    [lowBall, 0.034, 0.015],
    [highBall, -0.032, 0.014],
    [steerBall, 0.026, 0.011],
  ];
  const lugs = [
    [0.066, 0.098],
    [-0.04, 0.112],
  ].map(([y, z]) => hub.move([-0.075, y, z]));
  knuckle.add(
    soft(
      blend(
        0.02,
        limb(bearing, hub.move([-0.048, 0, 0]), 0.04),
        ...studs.map(([b, up, r]) => limb(b.mid.move([0, up, 0]), bearing, r, 0.029)),
        ...lugs.map((l) => limb(l, bearing, 0.014, 0.026)),
      ),
      cast,
      { detail: 0.006 },
    ),
  );
  for (const [b, up] of studs) knuckle.add(rod(b.mid, b.mid.move([0, up, 0]), 0.0075, zinc));

  // The caliper holds on to the brake disc, in front of the axle.
  const caliper = knuckle.add(part());
  /** @type {(ys:import('kiln').Span,zs:import('kiln').Span,x:import('kiln').Span,r:number)=>import('kiln').Thing} */
  const claw = (ys, zs, x, r) =>
    caliper.add(
      plate(
        outline(
          [
            [0, -ys[0], zs[0]],
            [0, -ys[1], zs[1]],
            [0, ys[1], zs[1]],
            [0, ys[0], zs[0]],
          ],
          { from: '+x', bend: 0.008 },
        ),
        x,
        steel,
        { rounding: r },
      ),
      { at: hub.move([0, 0.014, 0.11]) },
    );
  for (const x of /** @type {const} */ ([
    [-0.075, -0.052],
    [-0.038, -0.021],
  ]))
    claw([0.058, 0.04], [-0.03, 0.022], x, 0.004);
  claw([0.044, 0.034], [0.014, 0.034], [-0.071, -0.025], 0.003);

  // Wishbones, on bolts that go through the tabs of the frame.
  const [lowPin, , highPin] = [...low, ...high].map((p) => corner.add(bolt(p, 0.036, 0.006)).pin);
  const lower = corner.add(
    wishbone({
      at: lowBall.mid,
      pins: low,
      r: 0.0145,
      knee: (p) => hub.move([-0.235, -0.122, (p.z - hub.z) * 0.5]),
    }),
  );
  const upper = corner.add(
    wishbone({
      at: highBall.mid,
      pins: high,
      r: 0.0115,
      knee: (p) => hub.move([-0.24, 0.1, (p.z - hub.z) * 0.72]),
    }),
  );

  // Spring and damper, between a cross tube of the lower arm and the top of the frame. Both halves are drawn along y from their eye.
  const cross = lower.add(
    tube(
      lower.legs.map((l) => l.along({ x: 0.5 })),
      0.011,
      steel,
    ),
  );
  const foot = lower.add(ball(cross.mid, 0.0135, chrome)),
    eye = corner.add(ball(top, 0.0135, chrome));
  const long = foot.mid.to(eye.mid);
  const shaft = part(),
    damper = part();
  const bar = shaft.add(rod([0, 0, 0], [0, 0.3, 0], 0.0075, chrome));
  const seat = shaft.add(
    turned(
      [
        [0.016, 0.02],
        [0.022, 0.046],
        [0.049, 0.046],
        [0.049, 0.054],
      ],
      bare,
    ),
  );
  damper.add(
    turned(
      [
        [0.016, 0.018],
        [0.026, 0.03],
        [0.026, long - 0.19],
        [0.022, long - 0.18],
      ],
      bare,
      { rounding: 0.003 },
    ),
  );
  const cap = damper.add(
    turned(
      [
        [0.049, 0.058],
        [0.049, 0.066],
        [0.026, 0.066],
        [0.026, 0.058],
        [0.049, 0.058],
      ],
      bare,
    ),
  );
  for (const half of [shaft, damper])
    half.add(rod([0, 0, -0.011], [0, 0, 0.011], 0.019, bare, { sides: 24 }));
  corner.add(shaft, { at: foot.mid, toward: eye.mid });
  corner.add(damper, { at: eye.mid, toward: foot.mid });
  const spring = corner.add(coil(cap, seat, { outer: 0.046, wire: 0.0062, windings: 9 }, yellow));

  // Tie rod from the rack to the upright.
  const tie = corner.add(part());
  const inner = tie.add(ball(end, 0.011, chrome));
  tie.add(tube([inner.mid, steerBall.mid], 0.0085, steel));
  for (const b of [inner, steerBall]) tie.add(ball(b.mid, 0.0165, bare));

  // The wheel turns on its axle.
  const axle = knuckle.add(rod(hub.move([-0.1, 0, 0]), hub.move([0.02, 0, 0]), 0.016, bare));
  knuckle.add(wheel, { at: hub, toward: '+x' });
  knuckle.spin(wheel, { on: axle });

  // What hangs on what. Where everything goes follows from it.
  corner.join(lower, frame, { on: lowPin }).join(upper, frame, { on: highPin });
  corner.join(knuckle, lower, { on: lowBall }).join(knuckle, upper, { on: highBall });
  corner.join(tie, rack, { on: inner }).join(tie, knuckle, { on: steerBall });
  corner
    .join(damper, frame, { on: eye })
    .join(shaft, lower, { on: foot })
    .join(shaft, damper, { slides: bar });
  const bump = corner.drive(wheel, { toward: '+y', by: travel });
  return corner.offer({ wheel, knuckle, lower, upper, tie, damper, shaft, spring, bump });
}
