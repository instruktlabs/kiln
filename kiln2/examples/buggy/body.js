// Bonnet and front wings: one smooth surface from seven curves, cut into panels afterwards.
import { circle, loft, outline, panel, part, rod, tube, turned, within, without } from 'kiln';
import { body as colour, glass, steel } from './materials.js';

// From under the nose back to the dash. Every curve starts in the middle and goes out over the wing:
// middle, mid bonnet, crest, valley, rise of the wing, top of the wing, shoulder, lower edge.
/** @type {import('kiln').Triple[][]} */
export const curves = [
  [
    [0, 0.52, 1.79],
    [0.19, 0.52, 1.785],
    [0.35, 0.515, 1.77],
    [0.46, 0.505, 1.755],
    [0.58, 0.515, 1.73],
    [0.73, 0.53, 1.7],
    [0.86, 0.53, 1.65],
    [0.915, 0.515, 1.62],
  ],
  [
    [0, 0.63, 1.8],
    [0.2, 0.63, 1.79],
    [0.36, 0.62, 1.77],
    [0.47, 0.605, 1.745],
    [0.59, 0.635, 1.715],
    [0.74, 0.66, 1.68],
    [0.885, 0.63, 1.62],
    [0.935, 0.565, 1.585],
  ],
  [
    [0, 0.715, 1.66],
    [0.2, 0.715, 1.65],
    [0.365, 0.7, 1.635],
    [0.475, 0.685, 1.615],
    [0.6, 0.755, 1.59],
    [0.745, 0.8, 1.565],
    [0.9, 0.75, 1.53],
    [0.95, 0.64, 1.51],
  ],
  [
    [0, 0.775, 1.42],
    [0.2, 0.776, 1.415],
    [0.375, 0.76, 1.41],
    [0.485, 0.745, 1.4],
    [0.61, 0.84, 1.385],
    [0.75, 0.9, 1.37],
    [0.91, 0.845, 1.35],
    [0.96, 0.72, 1.34],
  ],
  [
    [0, 0.825, 1.14],
    [0.205, 0.827, 1.14],
    [0.39, 0.81, 1.14],
    [0.5, 0.795, 1.14],
    [0.62, 0.88, 1.14],
    [0.755, 0.94, 1.14],
    [0.91, 0.885, 1.14],
    [0.96, 0.755, 1.14],
  ],
  [
    [0, 0.87, 0.87],
    [0.21, 0.872, 0.87],
    [0.405, 0.855, 0.87],
    [0.515, 0.84, 0.87],
    [0.63, 0.88, 0.87],
    [0.76, 0.915, 0.87],
    [0.905, 0.855, 0.87],
    [0.95, 0.725, 0.87],
  ],
  [
    [0, 0.91, 0.62],
    [0.215, 0.912, 0.62],
    [0.42, 0.895, 0.62],
    [0.53, 0.88, 0.62],
    [0.64, 0.875, 0.62],
    [0.76, 0.865, 0.62],
    [0.89, 0.79, 0.62],
    [0.93, 0.66, 0.62],
  ],
];
/** @param {{gap?:number,axle?:import("kiln").Point,arch?:number}} options */
export function body({ gap = 0.004, axle = [0, 0.43, 1.15], arch = 0.44 } = {}) {
  const body = part();
  const nose = loft(curves, { mirrored: true, fair: 0.004 });

  // The shut line, seen from above: down the valley on both sides and across in front of the dash.
  const shut = outline(
    [
      [-0.43, 0, 2],
      [-0.47, 0, 1.45],
      [-0.505, 0, 0.72],
      [0.505, 0, 0.72],
      [0.47, 0, 1.45],
      [0.43, 0, 2],
    ],
    { from: '+y', bend: 0.06, gap },
  );
  const wheels = [circle(axle, arch, { from: '+x' }), circle(axle, arch, { from: '-x' })];
  const lamps = [-0.745, 0.745].map((x) => nose.surface([x, 0.735, 0], '+z')); // where the lamps look out of it

  const eyes = lamps.map((at) => circle(at, 0.082, { from: '+z', gap: 0.003 }));
  const bonnet = body.add(panel(within(nose, shut), colour));
  const wings = body.add(panel(without(nose, shut, wheels, eyes), colour));
  for (const eye of eyes)
    body.add(panel(within(nose, eye), glass, { thick: 0.002, edge: 0.003, lip: 0.007 })); // the same loft, in glass
  for (const at of lamps)
    body.add(
      turned(
        [
          [0.101, 0],
          [0.097, -0.07],
          [0.05, -0.098],
          [0, -0.103],
          [0, -0.106],
          [0.052, -0.101],
          [0.1, -0.072],
          [0.104, 0],
          [0.101, 0],
        ],
        steel,
        { rounding: 0 },
      ),
      { at: at.out(-0.034), toward: at },
    ); // and a bucket behind it
  // Two ties at the shut line hold the wings just underneath the bonnet.
  for (const s of [-1, 1]) {
    const a = nose.surface([s * 0.45, 0.55, 1.14], '+y');
    const b = nose.surface([s * 0.544, 0.55, 1.14], '+y');
    body.add(
      tube([a.out(-0.0006), [a.x, 0.766, a.z], [b.x, 0.766, b.z], b.out(-0.0006)], 0.005, steel, {
        bend: 0.01,
      }),
      { as: 'wingStay' },
    );
  }
  // Paired clips across each lens rim. Seat them into the actual curved skin.
  for (const lamp of lamps)
    for (const s of [-1, 1]) {
      const a = nose.surface([lamp.x + s * 0.063, lamp.y, 0], '+z');
      const b = nose.surface([lamp.x + s * 0.104, lamp.y, 0], '+z');
      body.add(rod(a.out(-0.002), b.out(-0.002), 0.004, steel, { sides: 12 }));
      // A return leg hooks behind the reflector rim.
      body.add(rod(a.out(-0.002), lamp.move([s * 0.065, 0, -0.084]), 0.0025, steel, { sides: 12 }));
    }
  return body.offer({ bonnet, wings, nose, lamps });
}
