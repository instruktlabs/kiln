import { bar, box, gather, layer, paint, part, ring, rod, turned, wrap } from 'kiln';
import { brass, leather, linen, steel } from 'kiln/looks';
import { body, hair, head } from 'kiln/people';
import { actions } from './motion.js';

function sword() {
  const sword = part();
  const blade = sword.add(
    bar([0, 0, 0], [0, -0.76, 0], { width: [0.049, 0.0012], depth: [0.009, 0.0008], up: '+z' }, steel),
  );
  sword.add(
    bar([-0.093, 0.004, 0], [0.093, 0.004, 0], { width: 0.011, depth: 0.012, up: '+z' }, steel).round(
      0.002,
    ),
  );
  const hilt = sword.add(
    turned(
      [
        [0, 0.01],
        [0.014, 0.014],
        [0.012, 0.09],
        [0.013, 0.1],
        [0.011, 0.17],
        [0, 0.171],
      ],
      leather,
      { sides: 14 },
    ),
  );
  sword.add(rod([0, 0.19, -0.011], [0, 0.19, 0.011], 0.024, steel).round(0.004));
  return sword.offer({ hilt, blade });
}

export function knight({ age = 39 } = {}) {
  const knight = part();
  const man = knight.add(body({ age }));
  const { leftArm: left, rightArm: right, chest, neck, hips } = man;
  const face = knight.add(
    head({
      age,
      weather: 0.6,
      iris: '#6d775b',
      nose: { bridge: 0.014, tip: 0.021, wing: 0.011, up: 12 },
    }),
    { at: neck.end, with: neck },
  );
  face.add(hair(face.scalp, '#432f21', { long: 0.072, comb: '-z', lift: 0.011 }));
  face.add(hair(face.brows, '#38261b', { long: 0.007, comb: '+x' }));
  face.add(hair(face.beard, '#513827', { long: 0.014, curl: 0.15 }));
  knight.shows({ stern: face.looks.stern, blink: face.looks.blink });
  const waist = hips.start.move([0, 0.08, 0]);
  const coat = knight.add(
    layer(
      man.form,
      {
        open: [neck.start, left.fore.end, right.fore.end, hips.start.move([0, -0.24, 0])],
        off: 0.006,
        thick: 0.003,
        hem: 0.015,
        slit: hips.start,
        lap: 0.042,
        belt: [waist, waist.move([0, 0.04, 0])],
        pose: 35,
      },
      linen,
    ),
  );
  const armour = knight.add(
    wrap(
      coat,
      { along: [waist.move([0, 0.052, 0]), chest.end], off: 0.018, thick: 0.002, rim: 0.005 },
      steel,
    ),
    { with: chest },
  );
  for (const arm of [left, right]) {
    knight.add(
      wrap(
        coat,
        { along: [arm.fore.along(0.12), arm.fore.along(0.9)], off: 0.006, thick: 0.002, rim: 0.004 },
        steel,
      ),
      { with: arm.fore },
    );
  }
  for (const leg of [man.leftLeg, man.rightLeg]) {
    knight.add(
      wrap(
        man.flesh,
        { along: [leg.shin.along(0.16), leg.shin.end], off: 0.006, thick: 0.005, rim: 0.007 },
        leather,
      ),
      { with: leg.shin },
    );
  }
  const belt = knight.add(
    wrap(coat, { along: [waist, waist.move([0, 0.04, 0])], off: 0.002, thick: 0.004 }, leather),
    { with: hips },
  );
  const latch = belt.surface([0, waist.y + 0.02, 0.4], '-z');
  knight.add(box([0.056, 0.045, 0.006], brass).round(0.002), { at: latch, with: hips });
  const hook = belt.surface([0.4, waist.y + 0.02, 0], '-x').move([0.034, 0, 0]);
  const sheath = knight.add(part(), { at: hook, with: hips });
  sheath.add(ring([0, -0.782, 0], [0, 0, 0], { inner: [0.005, 0.026], outer: [0.009, 0.03] }, leather));
  sheath.add(ring([0, -0.032, 0], [0, 0, 0], { inner: 0.03, outer: 0.032 }, brass));
  const tilt = knight.hinge(sheath, { on: hook, toward: '+x', opens: [0, 65] });
  const blade = sheath.add(sword(), { comesOff: true });
  const line = /** @type {import('kiln').Triple[]} */ ([
    [0.105, 1.485, 0.055],
    [0.115, 1.515, 0],
    [0.105, 1.52, -0.05],
    [0.065, 1.515, -0.1],
    [0, 1.51, -0.12],
    [-0.065, 1.515, -0.1],
    [-0.105, 1.52, -0.05],
    [-0.115, 1.515, 0],
    [-0.105, 1.485, 0.055],
  ]);
  const mantle = knight.add(
    gather(
      line,
      {
        wide: 0.74,
        long: 1.26,
        flare: 1.55,
        pleats: 7,
        over: [armour, coat],
        by: chest,
        cord: { radius: 0.0036, sag: 0.03 },
      },
      paint('#582330', { fuzz: 0.35 }),
    ),
  );
  actions(knight, man, blade, tilt);
  return knight.offer({ man, face, coat, armour, belt, sheath, blade, mantle });
}
