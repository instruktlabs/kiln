# Moving parts

Place the pivot on the fixed assembly and hang the moving group on it. Keep all pieces that travel together under that group. Multiple pins need a common axis. Use the direction of the opening edge to choose the swing.

```js vane.js
import { part, box, rod } from 'kiln';
export function vane() {
  const vane = part();
  const mast = vane.add(rod([0, 0, 0], [0, 0.8, 0], 0.018, '#515659'));
  const flag = vane.add(box([0.35, 0.16, 0.012], '#ae3c25'), {
    left: 0,
    bottom: 0.58,
    into: mast,
  });
  vane.hinge(flag, { on: mast, toward: '+z', opens: 95 });
  return vane;
}
```

`into` records an intended overlap. List only targets the piece actually reaches. Use `clear` for a minimum gap between separate pieces. Inspect the closest reported pose. A wide corner can sweep into a neighbour between clear endpoints.

For a mirrored mechanism, check the axis, the side that opens and any references exposed to other parts. For a joint under cloth, compare the original cut to the deformed mesh before changing collision distances. A badly displaced elbow ring can pinch into a point when pressed under armour. Turn a gripping hand around its contact and check the layers above the elbow follow the corrected arm.
