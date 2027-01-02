import { finishPortrait, skinDetail, skinRGB, strands } from './finish.mjs';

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
  const clamp = (x) => Math.max(0, Math.min(1, x));
  const map = (x, stops) => {
    let j = 1;
    while (j < stops.length - 1 && x > stops[j][0]) j++;
    const [a, b] = stops[j - 1],
      [c, d] = stops[j];
    return b + clamp((x - a) / (c - a)) * (d - b);
  };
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
    const i = id % 16,
      [a, b, e, n, m, c] = faces[i];
    const y = map(v, [
      [0, c + 8],
      [0.045, c],
      [0.25, m],
      [0.344, n],
      [0.515, e],
      [1, 17],
    ]);
    const x = ((u - 0.5) * (b - a)) / 0.184;
    const edge = map(v, [
      [0, 47],
      [0.11, 64],
      [0.22, 72],
      [0.4, 78],
      [0.6, 76],
      [0.73, 65],
      [0.94, 45],
      [1, 0],
    ]);
    let fade = clamp((edge - Math.abs(x)) / 27) * clamp((0.85 - v) * 10) * clamp(v * 16);
    let color = rgb(i, Math.min(220, Math.max(91, x + (a + b) / 2)), y);
    if (color[1] > Math.max(color[0], color[2]) * 1.17) {
      color = shades[i].skin;
      fade = 0;
    }
    const eye = Math.hypot((Math.abs(x) - (b - a) / 2) / 10, (y - e) / 5);
    const socket = Math.exp((-eye * eye) / 10);
    if (id < 16) {
      const grey = color[0] * 0.34 + color[1] * 0.53 + color[2] * 0.13;
      const mold =
        0.9 +
        0.1 * Math.sin(x * 0.11 + 7 * Math.sin(y * 0.13)) * 0.43 +
        0.034 * Math.cos(x * 0.215 + Math.sin(y * 0.27));
      const white = clamp((0.74 - eye) * 4);
      color = color.map(
        (c, k) =>
          (c * 0.22 + grey * [0.72, 0.81, 0.69][k]) * (1 - socket * 0.74) * mold * (1 - white) +
          [213, 216, 185][k] * white,
      );
    }
    if (fitted) {
      // Carry cheek detail around the jaw, fading gradually into the temples.
      const side = clamp((edge + 9 - Math.abs(x)) / 59);
      const blend = Math.min(fade, side * clamp((0.85 - v) * 6.5) * clamp((v - 0.032) * 7.5));
      const grain = Math.sqrt(skin[i](u, v));
      const mottling =
        0.032 * Math.sin(73 * u + 3 * Math.sin(29 * v)) * Math.cos(48 * v + 2 * Math.sin(31 * u));
      const base = palette[id].map((c) => c * (grain + mottling));
      // Keep the eyes, nose and lips crisp. Reduce baked-in photographic lighting
      // on the forehead and outer cheeks where it fights the scene's light.
      const focus = Math.max(
        clamp((0.63 - v) * 9) * clamp(v * 6) * clamp((49 - Math.abs(x)) / 26),
        clamp(2.2 - eye),
      );
      return finishPortrait(
        [...color, blend * (0.68 + 0.32 * focus) * 255],
        base,
        id < 16 && eye < 0.49,
        id < 16,
      );
    }
    return [...color, fade * 255];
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
