import { centred, part, plate, rod } from 'kiln';
import { ash, block, chalk, iron, shade, standard, stone } from './works.js';
export function gatehouse() {
  const p = part(),
    w = 2.8,
    spring = 3.35,
    rise = 2.5;
  /** @param {number} i @returns {import('kiln').Span} */
  function curve(i, d = 0) {
    const t = (Math.PI * i) / 15;
    return [(w + d) * Math.cos(t), spring + (rise + d) * Math.sin(t)];
  }
  const edge = Array.from({ length: 16 }, (_, i) => curve(i));
  p.add(plate([[-w, 9.6], [w, 9.6], ...edge], [0.52, 7.48], stone));
  for (const s of [-1, 1]) {
    /** @type {import('kiln').Span} */
    const x = s < 0 ? [-7.8, -w] : [w, 7.8];
    block(p, x, [0, 9.6], [0.52, 7.48]);
    // Quoins with alternate long and short returns, battered at the foot.
    for (let i = 0; i < 18; i++) {
      const w = i % 2 ? 0.61 : 0.91;
      block(
        p,
        centred(w, (7.86 - w / 2) * s),
        [i * 0.48, i * 0.48 + 0.477],
        [0.24 + i * 0.005, 0.52],
        i % 4 ? stone : chalk,
      );
    }

    for (const z of /** @type {import('kiln').Span[]} */ ([
      [0.15, 0.52],
      [7.48, 7.85],
    ]))
      for (let i = 0; i < 7; i++)
        block(
          p,
          centred(0.56, s * (w + 0.28)),
          [(i * spring) / 7, ((i + 1) * spring) / 7],
          z,
          i % 2 ? stone : chalk,
        );
    p.add(standard(1.55, 4.3), { x: 4.86 * s, y: 8.63, z: 0.425 });
    block(p, centred(0.53, s * 1.93), [7.55, 8.62], [0.45, 0.52], shade);
    for (let i = 0; i < 4; i++)
      block(p, centred(0.54, s * (3.58 + i * 1.12)), [8.91, 9.6], [0.12, 0.52], ash);
  }
  for (const z of /** @type {import('kiln').Span[]} */ ([
    [0.14, 0.52],
    [7.48, 7.86],
  ]))
    for (let i = 0; i < 15; i++) {
      const d = i === 7 ? 0.84 : 0.56;
      p.add(plate([curve(i), curve(i + 1), curve(i + 1, d), curve(i, d)], z, i % 2 ? stone : chalk));
    }
  for (const x of [-2.5, 2.5]) p.add(rod([x, 8.42, -0.03], [x, 8.42, 0.52], 0.24, iron));
  block(p, [-8, 8], [9.6, 9.9], [0, 8], chalk);
  // A clear, level watch platform. The end walls meet both long runs at the inside faces.
  for (const z of /** @type {import('kiln').Span[]} */ ([
    [0.1, 0.79],
    [7.21, 7.9],
  ])) {
    block(p, [-7.84, 7.84], [9.9, 10.37], z);
    for (let i = -5; i <= 5; i++) block(p, centred(0.88, i * 1.46), [10.37, 11.31], z);
  }
  for (const x of /** @type {import('kiln').Span[]} */ ([
    [-7.84, -7.15],
    [7.15, 7.84],
  ])) {
    block(p, x, [9.9, 10.37], [0.79, 7.21]);
    for (const z of [1.78, 3.26, 4.74, 6.22]) block(p, x, [10.37, 11.31], centred(0.88, z));
  }
  return p;
}
