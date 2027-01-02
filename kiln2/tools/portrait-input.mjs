// Retain only the first fictional face for the offline SDK example.
// The unmodified source PNG and its provenance stay with North Road.
import { readFileSync } from 'node:fs';
import { decodeRGB, encodePortable } from '../scenes/north-road/pictures/png.mjs';
export function firstPortrait() {
  const file = new URL('../scenes/north-road/pictures/inputs/faces-green.png', import.meta.url);
  const { data, channels } = decodeRGB(readFileSync(file), 1254, 1254);
  const crop = Buffer.alloc(314 * 314 * 4, 255);
  for (let y = 0; y < 314; y++)
    for (let x = 0; x < 314; x++) {
      const i = channels * (y * 1254 + x);
      data.copy(crop, 4 * (y * 314 + x), i, i + 3);
    }
  return encodePortable(314, 314, crop);
}
