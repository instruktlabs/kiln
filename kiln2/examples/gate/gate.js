import { bar, box, centred, part, ring, rod, spread } from 'kiln';
import { iron, wood } from './materials.js';
import { post } from './post.js';

/** A farm gate, modelled shut. x runs along the fence, and x = 0 is the line it turns on. */
export function gate({ width = 3.2, height = 0.95, rails = 2 } = {}) {
  const gate = part();
  const foot = 0.1;

  const hingePost = gate.add(post(), { right: -0.05 });

  // The leaf: two stiles, the rails between them, and a brace on the front of the rails, from low at the hinge to high at the latch.
  const leaf = gate.add(part());
  const upright = { y: centred(height, foot + height / 2), z: centred(0.06) };
  const heel = leaf.add(box({ x: [0.03, 0.13], ...upright }, wood));
  const head = leaf.add(box({ x: [width - 0.1, width], ...upright }, wood));
  const bars = spread(rails, heel.bottom + 0.2, heel.top - 0.15).map((y) =>
    leaf.add(box({ x: [heel.right, head.left], y: centred(0.12, y), z: centred(0.05) }, wood)),
  );
  const [low, high] = [bars[0], bars[bars.length - 1]];
  const inFront = low.front + 0.01;
  leaf.add(
    bar(
      [heel.right + 0.06, low.mid.y, inFront],
      [head.left - 0.06, high.mid.y, inFront],
      { width: 0.02, depth: 0.09 },
      wood,
    ),
    { as: 'brace' },
  );

  // Iron: a pin at the lowest and the highest rail, held by an arm in the post, and an eye on the leaf round each pin.
  const pins = [low, high].map((rail) => {
    const y = rail.mid.y;
    const pin = gate.add(rod([0, y - 0.07, 0], [0, y + 0.05, 0], 0.009, iron));
    const elbow = pin.along({ y: y - 0.05 });
    gate.add(
      bar([hingePost.shaft.right - 0.06, elbow.y, 0], elbow, { width: 0.03, depth: 0.02 }, iron),
      { as: 'arm', into: hingePost },
    );
    leaf.add(ring([0, y - 0.025, 0], [0, y + 0.025, 0], { inner: 0.0095, outer: 0.031 }, iron), {
      as: 'eye',
      into: heel,
    });
    return pin;
  });

  // The other post stands where the leaf ends.
  const latchPost = gate.add(post(), { left: head.right + 0.03 });

  gate.hinge(leaf, { on: pins, toward: '+z', opens: 90 });
  gate.clear(leaf, latchPost, 0.02);
  return gate.offer({ hingePost, latchPost });
}
