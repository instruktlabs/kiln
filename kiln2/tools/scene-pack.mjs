import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { compress } from '../lib/file/pack.js';

export { compress };

import { fitBark } from './bark.mjs';
import { externalize } from './scene-maps.mjs';

export async function packOak(source) {
  const { bytes, maps } = externalize(fitBark(source), 0, 'oak');
  return { bytes: await compress(bytes), maps };
}
export async function packRoadModels(media, knight) {
  const models = new Map();
  for (const [name, file] of [
    ['knight-full.glb', knight],
    ['rookhaven.glb', join(media, 'castle/rookhaven.glb')],
    ['pedals.glb', join(media, 'buggy/pedals.glb')],
  ]) {
    models.set(name, await compress(readFileSync(file)));
  }
  models.set('buggy-web.glb', readFileSync(join(media, 'buggy/buggy-web.glb')));
  for (let kind = 0; kind < 3; kind++)
    for (let level = 0; level < 3; level++) {
      const name = `${kind}-${level}.glb`;
      const { bytes, maps } = await packOak(readFileSync(join(media, 'oaks', name)));
      for (const [key, value] of maps) models.set(key, value);
      models.set(name, bytes);
    }
  return models;
}
