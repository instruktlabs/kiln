// A round lamp, drawn looking up: y is the way it shines, and its rim lies at 0.
import { ball, part, rod, turned } from 'kiln';
import { chrome, glass, light } from './materials.js';

export function lamp({ r = 0.066 } = {}) {
  const lamp = part();
  lamp.add(
    turned(
      [
        [0, -0.058],
        [0.03, -0.053],
        [0.05, -0.034],
        [r - 0.003, -0.004],
        [r, 0],
        [r, 0],
        [r, -0.01],
        [r, -0.01],
        [0.054, -0.038],
        [0.033, -0.058],
        [0, -0.063],
      ],
      chrome,
      { sides: 96 },
    ),
  );
  // The bulb is held in a socket through the back of the reflector.
  lamp.add(rod([0, -0.064, 0], [0, -0.032, 0], 0.006, chrome, { sides: 12 }));
  lamp.add(ball([0, -0.029, 0], 0.011, light));
  lamp.add(
    turned(
      [
        [0, 0.014],
        [0.03, 0.012],
        [0.05, 0.006],
        [r - 0.002, -0.002],
        [r - 0.002, -0.002],
        [r - 0.002, -0.005],
        [r - 0.002, -0.005],
        [0.05, 0.003],
        [0.03, 0.009],
        [0, 0.011],
      ],
      glass,
      { sides: 96 },
    ),
  );
  lamp.add(
    turned(
      [
        [r - 0.003, -0.004],
        [r + 0.002, -0.004],
        [r + 0.002, 0.003],
        [r - 0.003, 0.003],
        [r - 0.003, -0.004],
      ],
      chrome,
      { rounding: 0.0015 },
    ),
  );
  return lamp;
}
