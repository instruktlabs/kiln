import { ball, bar, box, gather, layer, mesh, paint, part, ring, rod, turned, wrap } from 'kiln';
import { brass, leather, steel } from 'kiln/looks';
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
  face.add(hair(face.scalp, '#432f21', { long: 0.022, comb: '-z', lift: 0.011 }));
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
      paint('#793f32', { fuzz: 0.23, rough: 0.85 }),
    ),
  );
  const armour = knight.add(
    wrap(
      coat,
      { along: [waist.move([0, 0.052, 0]), chest.end], off: 0.024, thick: 0.002, rim: 0.005 },
      steel,
    ),
    { with: chest },
  );
  for (const arm of [left, right]) {
    knight.add(
      wrap(
        coat,
        { along: [arm.fore.along(0.12), arm.fore.along(0.9)], off: 0.001, thick: 0.004, rim: 0.004 },
        steel,
      ),
      { with: arm.fore },
    );
  }
  for (const leg of [man.leftLeg, man.rightLeg]) {
    knight.add(
      wrap(
        man.flesh,
        { along: [leg.shin.along(0.16), leg.shin.end], off: 0.001, thick: 0.007, rim: 0.007 },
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
  const sheath = knight.add(part(), { at: hook, with: hips, as: 'hook' });
  sheath.add(ring([0, -0.782, 0], [0, 0, 0], { inner: [0.005, 0.026], outer: [0.009, 0.03] }, leather));
  sheath.add(ring([0, -0.032, 0], [0, 0, 0], { inner: 0.03, outer: 0.032 }, brass));
  const tilt = knight.hinge(sheath, { on: hook, toward: '+x', opens: [0, 65] });
  const blade = sheath.add(sword(), { comesOff: true, as: 'held_1' });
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
  kit(knight, man);
  return knight.offer({ man, face, coat, armour, belt, sheath, blade, mantle });
}

/** @param {import("kiln").Part} whole @param {import("kiln/people").Body} man */

// Cross sections in millimetres. Each row gives height, half width, front
// and rear extent. The last value offsets the centre toward the toes.
function kit(whole, man) {
  const silver = paint('#83929e', { metal: 0.91, rough: 0.32 });
  const seam = paint('#aa8140', { metal: 0.91, rough: 0.39 });
  const dark = paint('#34373b', { metal: 0.65, rough: 0.58 });
  const straps = paint('#40271f', { rough: 0.7 });
  const hose = paint('#493832', { rough: 0.87 });
  /** @param {string} name @param {import('kiln').Bone} bone
   * @param {import('kiln').Triple} centre @param {number[][]} rows
   * @param {import('kiln').Ink} ink */
  function form(name, bone, centre, rows, ink) {
    const positions = [],
      triangles = [],
      sides = 36;
    for (let j = 0; j < rows.length; j++) {
      const [y, r, front, back = front, advance = 0] = rows[j];
      for (let k = 0; k < sides; k++) {
        const a = (k * 2 * Math.PI) / sides,
          c = Math.cos(a);
        positions.push(
          centre[0] + r * Math.sin(a) * 0.001,
          centre[1] + y * 0.001,
          centre[2] + (advance + c * (c > 0 ? front : back)) * 0.001,
        );
        if (j) {
          const p = (j - 1) * sides + k,
            q = (j - 1) * sides + ((k + 1) % sides);
          triangles.push(p, q, p + sides, q, q + sides, p + sides);
        }
      }
    }
    return whole.add(mesh({ positions, triangles }, ink, { flat: true }), { with: bone, as: name });
  }
  const head = man.neck.end;
  /** @type {import('kiln').Triple} */
  const centre = [0, head.y + 0.124, 0];
  form(
    'helmet',
    man.neck,
    centre,
    [
      [23, 90, 108, 119],
      [35, 91, 108, 120],
      [61, 87, 103, 113],
      [82, 79, 93, 102],
      [102, 66, 78, 89],
      [118, 49, 58, 69],
      [129, 29, 36, 43],
      [135, 12, 16, 19],
      [136, 0.1, 0.1, 0.1],
    ],
    silver,
  );
  form(
    'brow_band',
    man.neck,
    centre,
    [
      [20, 91, 109, 120],
      [22, 94, 112, 123],
      [28, 94, 112, 123],
      [30, 92, 110, 121],
      [42, 92, 110, 121],
      [44, 90, 107, 119],
    ],
    dark,
  );
  form(
    'rolled_brim',
    man.neck,
    centre,
    [
      [20, 91, 109, 120],
      [22, 95, 113, 124],
      [25, 94, 112, 123],
      [26, 92, 110, 121],
    ],
    seam,
  );
  for (let i = 0; i < 14; i++) {
    const a = (i * Math.PI) / 7;
    whole.add(
      ball(
        [0.092 * Math.sin(a), head.y + 0.158, Math.cos(a) * (Math.cos(a) > 0 ? 0.11 : 0.121)],
        0.0042,
        seam,
      ),
      { with: man.neck, as: 'stud_' + i },
    );
  }
  form(
    'gorget',
    man.chest,
    [0, 1.49, 0],
    [
      [-68, 172, 133, 119],
      [-45, 168, 126, 118],
      [-20, 138, 104, 118],
      [5, 109, 92, 99],
      [31, 79, 72, 83],
      [57, 74, 66, 78],
    ],
    dark,
  );
  form(
    'collar_edge',
    man.chest,
    [0, 1.49, 0],
    [
      [42, 76, 69, 81],
      [47, 79, 72, 83],
      [51, 77, 71, 82],
      [53, 74, 68, 79],
    ],
    silver,
  );
  form(
    'waist_plates',
    man.chest,
    [0, 1.08, 0],
    [
      [-4, 180, 130, 139],
      [3, 184, 133, 142],
      [12, 181, 132, 139],
      [39, 171, 132, 133],
      [61, 162, 126, 126],
    ],
    silver,
  );
  form(
    'waist_roll',
    man.chest,
    [0, 1.08, 0],
    [
      [3, 182, 131, 140],
      [6, 186, 135, 144],
      [11, 182, 132, 139],
    ],
    seam,
  );
  for (const side of [1, -1]) {
    const arm = side > 0 ? man.leftArm : man.rightArm,
      leg = side > 0 ? man.leftLeg : man.rightLeg;
    const name = side > 0 ? 'left_' : 'right_';
    const shoulder = arm.upper.start;
    /** @type {import('kiln').Triple} */
    const shoulderCentre = [shoulder.x, shoulder.y, shoulder.z];
    form(
      name + 'pauldron',
      man.chest,
      shoulderCentre,
      [
        [-30, 104, 115],
        [-14, 112, 118],
        [18, 111, 115],
        [43, 99, 104],
        [68, 78, 81],
        [81, 46, 49],
        [85, 0.1, 0.1],
      ],
      silver,
    );
    form(
      name + 'edge',
      man.chest,
      shoulderCentre,
      [
        [-31, 105, 116],
        [-26, 110, 120],
        [-21, 109, 118],
      ],
      seam,
    );
    for (let j = 0; j < 3; j++) {
      const u = arm.upper.along(0.27 + 0.14 * j),
        v = arm.upper.along(0.45 + 0.14 * j);
      whole.add(rod(u, v, [0.094 - 0.007 * j, 0.097 - 0.007 * j], silver), {
        with: arm.upper,
        as: name + 'lame_' + j,
      });
      whole.add(rod(arm.upper.along(0.43 + 0.14 * j), v, 0.099 - 0.007 * j, dark), {
        with: arm.upper,
        as: name + 'lip_' + j,
      });
    }
    for (const s of [0.19, 0.78]) {
      whole.add(
        wrap(
          man.flesh,
          { along: [arm.fore.along(s), arm.fore.along(s + 0.08)], off: 0.007, thick: 0.014 },
          straps,
        ),
        { with: arm.fore, as: name + 'strap_' + s },
      );
    }
    // Begin inside the coat, below the point where the thighs share a surface.
    const calf = leg.shin.start;
    whole.add(
      wrap(
        man.flesh,
        { along: [leg.thigh.along(0.36), leg.thigh.along(0.98)], off: 0.001, thick: 0.005 },
        hose,
      ),
      { with: leg.thigh, as: name + 'hose' },
    );
    form(
      name + 'knee',
      leg.shin,
      [calf.x, calf.y, calf.z],
      [
        [-91, 68, 69],
        [-74, 74, 79],
        [-19, 79, 92],
        [24, 83, 96],
        [50, 71, 85],
        [55, 64, 78],
      ],
      dark,
    );
    form(
      name + 'knee_edge',
      leg.shin,
      [calf.x, calf.y, calf.z],
      [
        [-78, 70, 74],
        [-73, 76, 83],
        [-68, 74, 80],
      ],
      seam,
    );
    const boot = leg.foot.start;
    /** @type {import('kiln').Triple} */
    const sole = [boot.x + side * 0.016, 0, boot.z];
    form(
      name + 'boot',
      leg.foot,
      sole,
      [
        [8, 74, 175, 115, 49],
        [29, 76, 176, 114, 49],
        [51, 73, 168, 109, 48],
        [66, 61, 137, 100, 41],
        [78, 56, 96, 85, 26],
        [104, 52, 64, 60, 6],
        [133, 50, 51, 49, 0],
      ],
      straps,
    );
    form(
      name + 'sole',
      leg.foot,
      sole,
      [
        [0, 0.1, 0.1, 0.1, 48],
        [0, 70, 176, 111, 48],
        [5, 78, 178, 118, 48],
        [17, 78, 178, 118, 48],
        [21, 74, 175, 113, 48],
      ],
      '#251915',
    );
    form(
      name + 'cuff',
      leg.shin,
      sole,
      [
        [98, 51, 58, 54],
        [101, 56, 61, 56],
        [122, 55, 59, 56],
        [127, 49, 51, 50],
      ],
      leather,
    );
    whole.add(rod([side * 0.098, 1.51, 0.036], [side * 0.098, 1.51, 0.096], 0.023, seam), {
      with: man.chest,
      as: name + 'brooch',
    });
  }
}
