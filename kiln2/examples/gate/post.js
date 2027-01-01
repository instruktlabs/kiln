import { box, centred, part } from 'kiln';
import { wood } from './materials.js';

/** A post with a cap, standing on its own zero. */
export function post({ height = 1.1, thick = 0.15 } = {}) {
  const post = part();
  const shaft = post.add(box({ x: centred(thick), y: [0, height], z: centred(thick) }, wood));
  post.add(
    box({ x: centred(thick + 0.03), y: [shaft.top, height + 0.04], z: centred(thick + 0.03) }, wood),
    { as: 'cap' },
  );
  return post.offer({ shaft });
}
