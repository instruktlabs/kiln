import { change, faceSamples } from '../check/layers.js';
import { loadModel } from './cpu.js';
import { render } from './inspect.js';
import { readSheet } from './png.js';

// A hardware failure is missing evidence here. Never compare two CPU fallbacks.
export async function layerReport(
  bytes: Uint8Array,
  keep?: (id: number, kind: string, png: Uint8Array) => void,
) {
  const model = await loadModel(bytes, 0);
  return faceSamples(model).map(({ name, piece, id, maps, area, center, normal }) => {
    const entry = { name, piece, id, maps, area, center: center.toArray(), normal: normal.toArray() };
    function draw(without?: 'height' | 'roughness') {
      const png = render(bytes, {
        width: 256,
        height: 256,
        seconds: 0,
        view: { light: 'side', from: entry.normal },
        detail: { center: entry.center, id, ...(without ? { without } : {}) },
      });
      const image = readSheet(png.buffer);
      if (image.width !== 256 || image.height !== 256) throw Error('Incomplete detail view.');
      keep?.(id, without ?? 'full', png);
      return image.data;
    }
    const baseline = maps.length ? draw() : undefined;
    return {
      ...entry,
      height: baseline && maps.includes('height') ? change(baseline, draw('height')) : undefined,
      roughness:
        baseline && maps.includes('roughness') ? change(baseline, draw('roughness')) : undefined,
    };
  });
}
