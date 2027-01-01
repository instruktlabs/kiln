import { centred, part, ring } from 'kiln';
import { block, dark, iron, oak, wood } from './works.js';
// Axle on the threshold at the deck surface. The leaf points down the road.
export function drawbridge() {
  const p = part();
  for (const x of [-2.78, -1.35, 0, 1.35, 2.78]) block(p, centred(0.32, x), [0, 0.3], [-10, 0], dark);
  for (let i = 0; i < 40; i++)
    block(p, [-3, 3], [0.3, 0.46], [-10 + i / 4, -9.755 + i / 4], i % 3 ? wood : oak);
  for (const x of [-2.82, 2.82]) {
    block(p, centred(0.32, x), [0.46, 0.69], [-10, -0.12], dark);
    for (let i = 0; i < 9; i++)
      block(p, centred(0.32, x), [0.69, 0.72], centred(0.16, -0.41 - i * 1.16), iron);
  }
  for (const x of [-2.5, 2.5]) {
    block(p, centred(0.29, x), [0.46, 0.51], [-8.18, -7.82], iron);
    p.add(ring([x - 0.045, 0.645, -8], [x + 0.045, 0.645, -8], { inner: 0.083, outer: 0.135 }, iron));
  }
  return p;
}
