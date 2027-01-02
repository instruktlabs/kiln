import { clamp, facePixel, map } from '../../../examples/portraits/face.mjs';
import { skinDetail, skinRGB, strands } from '../../../examples/portraits/finish.mjs';

// These pixel coordinates come from the 1254-square faces.png. Relative to each crop.
// Left and right pupil x, average eye y, base of nose y, lip y, chin y, hair sRGB.
const faces = [
  [130, 193, 129, 172, 198, 249, '36251f'],
  [131, 193, 123, 163, 185, 246, '783f23'],
  [126, 190, 122, 171, 194, 249, '69564d'],
  [131, 195, 125, 171, 193, 251, '241f22'],
  [131, 192, 117, 161, 186, 242, '342e2a'],
  [129, 195, 113, 151, 177, 236, '221d1b'],
  [129, 193, 116, 163, 187, 250, 'ad9d8b'],
  [129, 195, 114, 154, 177, 231, '3f2b24'],
  [131, 193, 121, 162, 189, 232, '412c25'],
  [128, 190, 115, 154, 182, 228, 'a98961'],
  [131, 193, 118, 162, 186, 229, '42322b'],
  [133, 192, 119, 164, 189, 232, '281f1b'],
  [130, 191, 130, 177, 199, 239, 'a09585'],
  [131, 194, 119, 162, 187, 234, '201c1c'],
  [130, 192, 121, 162, 186, 233, '6b381f'],
  [130, 194, 122, 170, 193, 239, '383332'],
];
export async function portraitsAndTunics(load, png, fitted = false) {
  const shades = [];
  async function atlas(name, cells, w, h, fn) {
    const width = w * 4,
      height = (h * cells) / 4;
    const data = Buffer.alloc(4 * width * height);
    for (let i = 0; i < cells; i++)
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const rgba = fn(i, x / (w - 1), 1 - y / (h - 1));
          const j = ((y + (cells / 4 - 1 - Math.floor(i / 4)) * h) * width + (i % 4) * w + x) * 4;
          for (let k = 0; k < 4; k++) data[j + k] = Math.round(clamp(rgba[k] / 255) * 255);
        }
    await png(name, width, height, data);
  }
  const sample = await load('faces-green.png', 1254, 1254);
  const rgb = (i, x, y) => sample(((i % 4) + x / 313.5) * 0.25, (Math.floor(i / 4) + y / 313.5) * 0.25);
  for (const [i, [a, _b, e, _n, _m, _c, hair]] of faces.entries()) {
    const skin = rgb(i, a, e + 24);
    shades.push({ skin, hair });
  }
  const skin = fitted
    ? faces.map(([a, , e], i) => skinDetail((x, y) => rgb(i, a - 8 + x, e + 16 + y)))
    : [];
  const palette = Array.from({ length: 32 }, (_, i) => skinRGB(shades[i % 16].skin, i >= 16));
  await atlas('portraits', 32, 224, 240, (id, u, v) => {
    const i = id % 16;
    return facePixel(
      u,
      v,
      faces[i],
      (x, y) => rgb(i, x, y),
      shades[i].skin,
      palette[id],
      skin[i],
      id < 16,
    );
  });
  const clothes = await load('clothes.png', 1536, 1024),
    town = await load('villagers.png', 1536, 1024);
  const waist = [0.225, 0.236, 0.216, 0.219, 0.231, 0.244, 0.23, 0.2];
  await atlas('tunics', 16, 224, 352, (id, u, v) => {
    const w = map(v, [
      [0, 0.265],
      [0.45, waist[id % 8]],
      [0.82, 0.275],
      [1, 0.105],
    ]);
    const [r, g, b] = (id < 8 ? clothes : town)(
      ((id % 4) + 0.5 + (u - 0.5) * w * 2) * 0.25,
      (Math.floor((id % 8) / 4) + 0.9 - v * 0.825) * 0.5,
    );
    const grey = g > r * 1.3 ? 124 : (r + b) / 2;
    // The shader already fetches this texture. Red holds cloth and green
    // in the first tile carries the strand pattern without another sample.
    return [
      grey,
      fitted && id === 0 ? strands(u, v) * 127.5 : grey,
      fitted ? skin[id](u, v) * 127.5 : grey,
      255,
    ];
  });
  return shades;
}
