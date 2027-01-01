import { part, turned } from 'kiln';
import { cup, nut } from './surfaces.js';

/** An acorn in its cup, hanging along -y from the end of its stalk at zero. */
export function acorn({ long = 0.028 } = {}) {
  const acorn = part();
  const wide = long * 0.3;
  /** @type {(rows:import('kiln').Span[])=>import('kiln').Span[]} */
  const down = (rows) => rows.map(([r, share]) => [Math.max(0.0005, r * wide), -share * long]);
  const bowl = acorn.add(
    turned(
      down([
        [0, 0],
        [1.15, 0.12],
        [1.3, 0.36],
        [1, 0.38],
        [0, 0.1],
      ]),
      cup,
    ),
  );
  acorn.add(
    turned(
      down([
        [0, 0.1],
        [1, 0.3],
        [1.02, 0.7],
        [0.5, 0.95],
        [0, 1],
      ]),
      nut,
    ),
    { into: bowl },
  );
  return acorn;
}
