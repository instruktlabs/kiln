// node engine/run.mjs <stage ...>, in this order: FIRST=1 cut stand lay (dresses him as he stands); SHEET=2048 lay sheet (in one call); move press cloak bake; file. Then node engine/unseen.mjs knight-full.glb knight.glb, and tools/same.mjs as its test.

import { stages as cloth } from './clothe.mjs';
import { stages as steel } from './dress.mjs';

for (const s of process.argv.slice(2)) {
  const t = performance.now(),
    f = cloth[s] ?? steel[s];
  if (!f) throw new Error(`no stage ${s}: ${[...Object.keys(steel), ...Object.keys(cloth)].join(' ')}`);
  await f();
  console.log(`-- ${s} ${((performance.now() - t) / 1000).toFixed(1)} s`);
}
process.exit(0);
