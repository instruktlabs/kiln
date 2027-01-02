import { centred, part } from 'kiln';
import { ash, block, chalk, stone } from './works.js';
// Pale cartway runs north. Narrower paths lead through the stalls to each doorway.
export function paths() {
  const p = part();
  block(p, [-2.64, 2.64], [0, 0.014], [36.11, 82], stone);
  for (const s of [-1, 1]) {
    block(p, centred(0.21, 2.745 * s), [0, 0.017], [36.11, 82], chalk);
    block(p, centred(0.11, 2.905 * s), [0, 0.017], [36.11, 82], ash);
    block(p, centred(2.96, 5.83 * s), [0, 0.012], [48.11, 79.89], stone);
    for (const x of [4.26, 7.4]) block(p, centred(0.18, x * s), [0, 0.014], [48, 80], chalk);
    for (const z of [51, 57, 63, 69, 75, 78.9])
      block(p, centred(1.21, 3.565 * s), [0, 0.011], centred(1.54, z), stone);
    for (const z of [51, 57, 63])
      block(p, centred(1.31, 8.145 * s), [0, 0.009], centred(1.89, z), stone);
  }
  for (const z of [69, 75]) block(p, [-11.77, -7.49], [0, 0.013], centred(1.64, z), stone);
  block(p, [7.49, 11.09], [0, 0.013], [71.2, 74.8], stone);
  return p;
}
