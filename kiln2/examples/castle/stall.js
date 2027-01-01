import { centred, paint, part, plate, rod } from 'kiln';
import { block, dark, gold, oak, rust, wood } from './works.js';
// A fruit seller. Poles outside the table carry a pitched striped canvas.
export function stall() {
  const p = part(),
    pear = paint('#9da640'),
    apple = paint('#aa412c'),
    linen = paint('#edce8c');
  for (const x of [-1.87, 1.87])
    for (const z of [0.1, 1.44]) block(p, centred(0.13, x), [0, 2.44], centred(0.13, z), dark);
  for (const z of [0.1, 1.44])
    block(p, [-2, 2], [2.44, 2.42 + (0.42 * 0.45) / 1.18], centred(0.18, z), wood);
  for (let i = 0; i < 13; i++) {
    /** @type {import('kiln').Span} */
    const x = [-2.08 + i * 0.32, -1.76 + i * 0.32];
    p.add(
      plate(
        [
          [-0.41, 2.42],
          [0.77, 2.87],
          [1.95, 2.42],
          [1.95, 2.49],
          [0.77, 2.94],
          [-0.41, 2.49],
        ],
        x,
        i % 2 ? linen : rust,
        { axis: 'x' },
      ),
    );
    const a = x[0];
    p.add(
      plate(
        [
          [a, 2.42],
          [a + 0.035, 2.25],
          [a + 0.16, 2.18],
          [a + 0.285, 2.25],
          [a + 0.32, 2.42],
        ],
        [-0.41, -0.37],
        i % 2 ? linen : rust,
      ),
    );
  }
  for (const x of [-1.54, 1.54])
    for (const z of [0.15, 0.95]) block(p, centred(0.14, x), [0, 0.85], centred(0.14, z), dark);
  block(p, [-1.76, 1.76], [0.85, 0.99], [0, 1.03], oak);
  block(p, [-1.72, 1.72], [0.36, 0.85], [0, 0.076], wood);
  for (const x of [-1.12, 0, 1.12]) {
    for (const z of [0.17, 0.83]) block(p, centred(1.06, x), [0.99, 1.12], centred(0.05, z), oak);
    for (const s of [-1, 1]) block(p, centred(0.05, x + 0.505 * s), [0.99, 1.12], [0.195, 0.805], wood);
    for (let i = 0; i < 5; i++)
      for (let j = 0; j < 3; j++) {
        const u = x + (i - 2) * 0.18,
          z = 0.5 + (j - 1) * 0.18;
        p.add(
          rod([u, 0.99, z], [u, 1.12, z], [0.052, 0.084], x < 0 ? apple : x > 0 ? pear : gold, {
            sides: 7,
          }),
        );
        p.add(
          rod([u, 1.12, z], [u, 1.16, z], [0.084, 0.041], x < 0 ? apple : x > 0 ? pear : gold, {
            sides: 7,
          }),
        );
      }
  }
  return p;
}
