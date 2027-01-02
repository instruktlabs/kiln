// Run with Node in a project that has @instruktlabs/kiln installed.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildRig } from '@instruktlabs/kiln';
import { bind, shape } from '../zombies/body.js';
import { cut } from '../zombies/builds.js';
import { decodeRGB } from './decode.mjs';
import { facePixel } from './face.mjs';
import { figure } from './figure.mjs';
import { comb, skinDetail, skinRGB, strands } from './finish.mjs';

// Pupil X positions, eye line, nose, lips and chin in the supplied 314 px crop.
const marks = [130, 193, 129, 172, 198, 249];
const width = 224,
  height = 240;
const encode = (n) => Math.round(255 * (1.055 * n ** (1 / 2.4) - 0.055));
const linear = (rgb) => rgb.map((c) => (c <= 10 ? c / 3294.6 : ((c / 255 + 0.055) / 1.055) ** 2.4));
function paintPair() {
  const { data, channels } = decodeRGB(readFileSync(new URL('./face.png', import.meta.url)), 314, 314);
  const sample = (x, y) => {
    const i = (Math.floor(y) * 314 + Math.floor(x)) * channels;
    return Array.from(data.subarray(i, i + 3));
  };
  const [x, , y] = marks;
  const cheek = sample(x, y + 24);
  const grain = skinDetail((u, v) => sample(x - 8 + u, y + 16 + v));
  const skin = [skinRGB(cheek, true), skinRGB(cheek, false)];
  // Two faces, hair, skin detail and a white tile for flat cloth tints.
  const pixels = Buffer.alloc(5 * width * height * 3, 255);
  for (let row = 0; row < 4; row++)
    for (let j = 0; j < height; j++)
      for (let i = 0; i < width; i++) {
        const u = i / (width - 1),
          v = 1 - j / (height - 1);
        const color =
          row < 2
            ? facePixel(u, v, marks, sample, cheek, skin[row], grain, row === 1)
            : Array(3).fill(encode((row === 2 ? strands(u, v) : grain(u, v)) * 0.5));
        const p = ((row * height + j) * width + i) * 3;
        for (let k = 0; k < 3; k++) pixels[p + k] = Math.max(0, Math.min(255, color[k]));
      }
  return { skin, sheet: { size: width, height: 5 * height, rgb: pixels.toString('base64') } };
}
const translate = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
export function pair() {
  const { skin, sheet } = paintPair();
  const g = comb(cut(shape(0)));
  const things = [],
    shapes = [],
    tracks = [];
  const source = { file: 'pair.mjs', line: 1 };
  const times = [0, 1, 2, 3, 4];
  for (const [index, name] of ['resident', 'zombie'].entries()) {
    const dx = index === 0 ? -0.4 : 0.4;
    const parent =
      things.push({ source, name: name + '_root', parent: -1, matrix: translate(0, 0, 0) }) - 1;
    const bones = bind.map(([x, y, z], b) => {
      const id = things.length;
      const position = [dx + x, y, z];
      things.push({ source, name: name + '_joint_' + b, parent, matrix: translate(...position) });
      if (b === 3) {
        const angles = [0, 0.6, 0, -0.6, 0];
        tracks.push({
          id,
          translations: times.flatMap(() => position),
          rotations: angles.flatMap((a) => [0, Math.sin(a / 2), 0, Math.cos(a / 2)]),
        });
      }
      return id;
    });
    const palette = [
      skin[index],
      index === 0 ? [48, 92, 120] : [132, 66, 51],
      [66, 58, 52],
      [51, 36, 32],
      [54, 37, 31],
      [153, 100, 44],
    ].map(linear);
    const tiles = { columns: 1, rows: 5, face: index, hair: 2, skin: 3 };
    shapes.push(figure(g, bones, palette, false, tiles));
    things.push({ source, name, parent: -1, matrix: translate(dx, 0, 0), shape: index, surface: 0 });
  }
  return {
    things,
    shapes,
    draft: false,
    intos: [],
    clears: [],
    joins: [],
    unused: [],
    stated: [],
    moves: [],
    surfaces: [{ color: '#ffffff', rough: 0.86, sheet }],
    clips: [{ name: 'Look', times, tracks, options: { repeats: true } }],
  };
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { glb } = await buildRig(pair(), 'pair.mjs');
  writeFileSync('pair.glb', glb, { flag: 'wx' });
  console.log('Saved pair.glb');
}
