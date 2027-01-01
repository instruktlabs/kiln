# Solid pieces

Build the supporting pieces first. Use spans when the ends are known and a triple of lengths for a centred box. Here the seat width changes with the legs and its underside follows their tops.

```js bench.js
import { box, centred, mirrored, part } from 'kiln';
export function bench({ width = 1.2, high = 0.45 } = {}) {
  const bench = part();
  const leg = bench.add(
    box(
      {
        x: [0.36 * width, 0.36 * width + 0.055],
        y: [0, high - 0.04],
        z: centred(0.32),
      },
      '#774529',
    ),
  );
  bench.add(mirrored(leg), { as: 'other leg' });
  const seat = bench.add(
    box(
      {
        x: centred(width),
        y: [leg.top, high],
        z: centred(0.38),
      },
      '#c2874a',
    ),
  );
  return bench.offer({ seat });
}
```

`add` returns the placed child. Keep that reference when a later piece needs a face or a point. Use `offer` to expose selected references to a parent assembly. Name repeated pieces with the placement option `as` when their jobs differ.

Use `bar` for a rectangular section between two endpoints and `rod` for a round one. A `ring` has an inner and outer radius. A `turned` profile takes radius and height in that order.

Give `cut` a separate, unplaced solid. Extend the cutter through both faces of a through hole. Inspect any joints affected by later cuts. A rail can still appear supported after a cut removes the face it was fitted to. Round the exposed edges at a radius small enough to leave the intended flat faces.

For `mesh`, supply a Three.js BufferGeometry or positions and triangle indices in triples. List each triangle counterclockwise from outside. Shared indices smooth the generated normals. Split a vertex where a hard edge changes the normal. Use `flat: true` for deliberately thin, two-sided sheets.
