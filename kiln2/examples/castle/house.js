import { centred, paint, rod } from 'kiln';
import { cottage } from './cottage.js';
import { ash, block, chalk, dark, gold, iron, oak, rust, stone, wood } from './works.js';
// The door is an opening between two individual piers. A linen bed and a warming hearth flank it.
export function house() {
  const p = cottage({ open: true });
  const quilt = paint('#476869'),
    linen = paint('#e4d7c1');
  for (const x of [-2.25, -1.25])
    for (const z of [0.81, 2.84]) block(p, centred(0.119, x), [0, 0.46], centred(0.119, z), dark);
  block(p, [-2.38, -1.12], [0.46, 0.64], [0.72, 2.94], wood);
  block(p, [-2.31, -1.19], [0.64, 0.82], [0.79, 2.87], linen);
  block(p, [-2.31, -1.19], [0.82, 0.95], [0.79, 2.15], quilt);
  block(p, [-2.16, -1.34], [0.82, 1.05], [2.35, 2.75], linen);
  block(p, [-2.38, -1.12], [0.46, 1.36], [2.94, 3.08], dark);
  block(p, [-0.81, 0.81], [0, 0.33], [2.69, 3.32], wood);
  block(p, [-0.845, 0.845], [0.33, 0.42], [2.66, 3.32], oak);
  for (const x of [-0.55, 0.55]) block(p, centred(0.081, x), [0.42, 0.45], [2.66, 3.32], iron);
  block(p, [1.12, 2.39], [0, 0.34], [2.39, 3.32], ash);
  for (const x of [1.22, 2.29]) block(p, centred(0.2, x), [0.34, 1.53], [2.47, 3.32], stone);
  block(p, [1.32, 2.19], [0.34, 1.53], [3.21, 3.32], dark);
  block(p, [1.05, 2.46], [1.53, 1.67], [2.31, 3.32], chalk);
  block(p, [1.35, 2.15], [1.67, 2.7], [2.66, 3.32], ash);
  for (const x of [1.55, 1.77, 1.99])
    p.add(rod([x, 0.34, 2.84], [x, 0.86, 2.84], [0.101, 0.008], gold, { sides: 7 }));
  for (const x of [1.29, 2.32])
    for (const z of [0.57, 1.23]) block(p, centred(0.08, x), [0, 0.8], centred(0.08, z), dark);
  block(p, [1.12, 2.46], [0.8, 0.93], [0.44, 1.39], oak);
  p.add(rod([1.75, 0.93, 0.95], [1.75, 1.19, 0.95], [0.128, 0.24], rust));
  p.add(rod([2.22, 0.93, 0.85], [2.22, 1.26, 0.85], [0.104, 0.074], linen));
  return p;
}
