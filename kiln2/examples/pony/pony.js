import { ball, blend, egg, limb, part, soft } from 'kiln';

// Round shapes that overlap become one continuous hide. The pony faces +z.
export function pony({ coat = '#ba693c' } = {}) {
  const model = part(),
    dark = '#382225';
  const forms = [
    egg([0, 0.76, 0], [0.245, 0.295, 0.505]),
    limb([0, 0.77, 0.28], [0, 1.17, 0.49], 0.211, 0.137),
    egg([0, 1.19, 0.52], [0.153, 0.192, 0.191]),
    limb([0, 1.17, 0.56], [0, 1.065, 0.776], 0.135, 0.097),
  ];
  for (const side of [-1, 1]) {
    forms.push(limb([0.082 * side, 1.3, 0.47], [0.112 * side, 1.463, 0.465], 0.052, 0.013));
    for (const end of [-1, 1]) {
      const x = 0.137 * side,
        z = 0.302 * end;
      const knee = [x, 0.355, z - 0.045];
      forms.push(limb([x, 0.744, z], knee, 0.114, 0.056), limb(knee, [x, 0.068, z], 0.056, 0.046));
    }
  }
  const body = model.add(soft(blend(0.044, forms), coat, { detail: 0.016 }));
  for (const side of [-1, 1]) {
    model.add(ball([0.136 * side, 1.222, 0.58], 0.026, '#211817'), { into: body });
    model.add(ball([0.054 * side, 1.085, 0.851], 0.013, dark), { into: body });
    for (const end of [-1, 1]) {
      model.add(
        soft(egg([0.137 * side, 0.06, 0.302 * end + 0.012], [0.063, 0.06, 0.083]), dark, {
          detail: 0.01,
        }),
        { into: body },
      );
    }
  }
  const mane = blend(
    0.031,
    limb([0, 1.345, 0.5], [0, 1.175, 0.305], 0.074, 0.07),
    limb([0, 1.175, 0.305], [0, 0.98, 0.177], 0.07, 0.042),
  );
  model.add(soft(egg([0.026, 1.345, 0.605], [0.068, 0.052, 0.074]), dark, { detail: 0.01 }), {
    into: body,
  });
  model.add(soft(mane, dark, { detail: 0.012 }), { into: body });
  const tail = blend(
    0.038,
    limb([0, 0.855, -0.418], [0, 0.726, -0.589], 0.052, 0.072),
    limb([0, 0.726, -0.589], [0.045, 0.265, -0.682], 0.072, 0.036),
  );
  model.add(soft(tail, dark, { detail: 0.013 }), { into: body });
  return model;
}
