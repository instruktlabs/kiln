import { paint, part } from 'kiln';
import { ash, block } from './works.js';
export function moat() {
  const p = part(),
    water = paint('#345653', { rough: 0.26 });
  for (const z of /** @type {import('kiln').Span[]} */ ([
    [26, 36],
    [98, 108],
  ]))
    block(p, [-34, 34], [-1, -0.85], z, water, { ground: true });
  for (const x of /** @type {import('kiln').Span[]} */ ([
    [-34, -24],
    [24, 34],
  ]))
    block(p, x, [-1, -0.85], [36, 98], water, { ground: true });
  block(p, [-24, 24], [-2, 0], [36, 98], ash, { ground: true });
  return p;
}
