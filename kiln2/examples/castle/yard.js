import { part } from 'kiln';
import { beam, block, chalk, dark, stone, wood } from './works.js';
export function yard() {
  const p = part();
  // The east stair. Its last three metres turn onto the walk.
  for (let i = 0; i < 34; i++)
    block(
      p,
      [13, 16.2],
      [0, ((i + 1) * 6) / 34],
      [47 + (i * 10) / 34, 47 + ((i + 1) * 10) / 34],
      i % 3 ? stone : chalk,
    );
  block(p, [13, 16.2], [0, 6], [57, 60]);
  for (let i = 0; i <= 5; i++) {
    const z = 47.15 + 2 * i,
      y = ((Math.min(33, Math.floor((z - 47) * 3.4)) + 1) * 6) / 34;
    block(
      p,
      [13, 13.18],
      [y, 0.968 + i * 1.2 - 0.06 * Math.sqrt(1.36) - 0.012],
      [z - 0.02, z + 0.02],
      wood,
    );
  }
  beam(p, [13.09, 0.968, 47.15], [13.09, 6.968, 57.15], 0.2, 0.12, dark);
  return p;
}
