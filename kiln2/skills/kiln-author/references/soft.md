# Soft forms

A field describes a volume. Combine the fields before calling `soft` to make a surface. For a continuous transition between two lobes, make the lobes overlap before increasing the blend radius. Inspect the crease in profile.

```js roll.js
import { limb, part, soft, wrap } from 'kiln';
export function roll() {
  const roll = part();
  const core = roll.add(
    soft(limb([0, 0.12, -0.21], [0, 0.12, 0.21], 0.12), '#647759', { detail: 0.012 }),
  );
  const band = roll.add(
    wrap(
      core,
      {
        along: [
          [0, 0.12, -0.02],
          [0, 0.12, 0.02],
        ],
        off: -0.001,
        thick: 0.007,
      },
      '#60412b',
    ),
  );
  return roll.offer({ band });
}
```

Keep the sampling path inside the object. The band follows rays from that path. If a ray misses, inspect where the path exits the volume. For a fastener over several layers, query `outermost` on the layers and use the returned place with `against`. A positive outward offset may leave a gap. Measure the closest surfaces as well as the offset along the ray.

A smaller detail value gives finer sampling. Halving it can multiply the volume to sample by eight. Work coarse until the silhouette reads, then spend detail on features visible at the intended distance.
