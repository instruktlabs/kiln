import { centred, part } from 'kiln';
import { ash, block, chalk } from './works.js';
// Outer face at -Z. The walk lies at 6 metres, behind the stone teeth.
export function wall({ length = 20 } = {}) {
  const p = part(),
    x = centred(length),
    n = Math.round(length / 1.94);
  block(p, x, [0, 0.74], [-2.06, 1.9], ash);
  block(p, x, [0.74, 0.98], [-1.99, 1.85], chalk);
  block(p, x, [0.98, 5.44], [-1.8, 1.8]);
  block(p, x, [5.44, 5.65], [-2, 1.8], ash);
  block(p, x, [5.65, 6], [-2.16, 1.8], chalk);
  block(p, x, [6, 6.68], [-2.16, -1.44]);
  for (let i = 0; i < n; i++) {
    const k = ((i + 0.5) * length) / n - length * 0.5;
    block(p, centred(0.98, k), [6.68, 7.57], [-2.16, -1.44]);
    block(p, centred(1.1, k), [7.57, 7.71], [-2.22, -1.38], chalk);
    block(p, centred(0.48, k), [4.84, 5.44], [-2.04, -1.8], ash);
  }
  return p;
}
