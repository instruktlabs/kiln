import { bind, shape } from '../../examples/zombies/body.js';
import { cut } from '../../examples/zombies/builds.js';
import { bake, frames, travels } from '../../examples/zombies/walk.js';

// Offsets are float counts. Movement follows all three sets of geometry.
export function makeRig() {
  const { table } = bake();
  const lod = [],
    data = [];
  for (let level = 0; level < 3; level++) {
    const row = {};
    for (const [key, items] of Object.entries(cut(shape(level)))) {
      row[key] = [data.length, items.length];
      data.push(...items);
    }
    lod.push(row);
  }
  return {
    metadata: { bind, travels, frames, lod, offset: data.length },
    values: new Float32Array([...data, ...table]),
  };
}
