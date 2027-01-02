import { finishPortrait } from './finish.mjs';
export const clamp = (x) => Math.max(0, Math.min(1, x));
export const map = (x, stops) => {
  let j = 1;
  while (j < stops.length - 1 && x > stops[j][0]) j++;
  const [a, b] = stops[j - 1],
    [c, d] = stops[j];
  return b + clamp((x - a) / (c - a)) * (d - b);
};

// Local V increases from the chin to the forehead. Sample pixels from the top.
export function facePixel(u, v, [a, b, e, n, m, c], sample, swatch, baseColor, grainAt, undead) {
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
  let color = sample(Math.min(220, Math.max(91, x + (a + b) / 2)), y);
  if (color[1] > Math.max(color[0], color[2]) * 1.17) {
    color = swatch;
    fade = 0;
  }
  const eye = Math.hypot((Math.abs(x) - (b - a) / 2) / 10, (y - e) / 5);
  const socket = Math.exp((-eye * eye) / 10);
  if (undead) {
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
  if (grainAt) {
    // Carry cheek detail around the jaw, fading gradually into the temples.
    const side = clamp((edge + 9 - Math.abs(x)) / 59);
    const blend = Math.min(fade, side * clamp((0.85 - v) * 6.5) * clamp((v - 0.032) * 7.5));
    const grain = Math.sqrt(grainAt(u, v));
    const mottling =
      0.032 * Math.sin(73 * u + 3 * Math.sin(29 * v)) * Math.cos(48 * v + 2 * Math.sin(31 * u));
    const base = baseColor.map((c) => c * (grain + mottling));
    // Keep the eyes, nose and lips crisp. Reduce baked-in photographic lighting
    // on the forehead and outer cheeks where it fights the scene's light.
    const focus = Math.max(
      clamp((0.63 - v) * 9) * clamp(v * 6) * clamp((49 - Math.abs(x)) / 26),
      clamp(2.2 - eye),
    );
    return finishPortrait(
      [...color, blend * (0.68 + 0.32 * focus) * 255],
      base,
      undead && eye < 0.49,
      undead,
    );
  }
  return [...color, fade * 255];
}
