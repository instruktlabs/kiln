// An off-road buggy. Front is +z, metres. A few places come first, and every part asks for them.
import { another, mirrored, part, place, rod } from 'kiln';
import { body } from './body.js';
import { corner, mounts } from './corner.js';
import { engine } from './engine.js';
import { frame } from './frame.js';
import { lamp } from './lamp.js';
import { steel } from './materials.js';
import { seat } from './seat.js';
import { steering } from './steering.js';
import { wheel } from './wheel.js';

export function buggy({ track = 1.51, base = 2.3, high = 0.36 } = {}) {
  const buggy = part();
  const front = place([track / 2, high, base / 2]),
    rear = place([track / 2, high, -base / 2]),
    hands = place([0.26, 0.83, 0.37]);

  const chassis = buggy.add(frame({ front, rear }));
  const steer = buggy.add(steering({ frame: chassis, tie: mounts(front).tie, hands }));

  // Four corners of one design. At the back the tie rod holds on to the frame.
  const one = wheel(),
    otherWheel = another(one);
  const fore = buggy.add(corner({ hub: front, rack: steer.rack, frame: chassis, wheel: one }));
  const aft = buggy.add(corner({ hub: rear, rack: chassis, frame: chassis, wheel: otherWheel }));
  for (const c of [fore, aft]) buggy.add(mirrored(c));

  const shell = buggy.add(body({ axle: front.move([0, 0.07, 0]) }));
  const eye = lamp(),
    chair = seat();
  const lamps = shell.lamps.map((at) =>
    buggy.add(another(eye), { at: at.move([0, 0, -0.084]), toward: '+z', into: shell }),
  );
  for (const s of [-1, 1]) {
    buggy.add(another(chair), { at: [s * 0.255, chassis.floor.top, -0.06] });
    buggy.add(
      rod(
        chassis.tower.along({ x: s * 0.25 }),
        shell.nose.surface([s * 0.25, 0.5, 1.138], '+y').out(-0.0006),
        0.008,
        steel,
      ),
    ); // the bonnet rests on these
  }
  // Forward and rear engine stays rise off the transverse frame tubes.
  for (const s of [-1, 1]) {
    buggy.add(rod([s * 0.115, 0.225, -0.82], [s * 0.045, 0.389, -0.967], 0.012, steel));
    buggy.add(rod([s * 0.125, 0.225, -1.44], [s * 0.045, 0.393, -1.164], 0.012, steel));
  }
  buggy.add(engine(), { at: [0, 0.45, -1.06] });

  // What has to stay apart, whatever moves.
  for (const c of [fore, aft]) buggy.clear(c.wheel, [chassis, shell, ...lamps], 0.02);
  return buggy.offer({ fore, aft, shell, steer });
}
