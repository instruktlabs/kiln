// A paint function -> a picture that repeats: colour, normal, and occlusion-roughness-metal.
// The function is asked on a limb exactly `every[0]` metres round, so it closes by itself that way, whatever noise it uses.
// Along the limb the end is laid over the start and the higher of the two wins, so no author has to think about repeating.
import { clamp } from '../forms/curve.js';
import { storePixels } from '../surface/pixels.js';
import { grainTools, rgb, srgb } from './grain.js';
import type { Painter } from './paint.js';
export function tileOf(fn: Painter, every: number[], W: number, H: number) {
  const [w, h] = every,
    R = w / (2 * Math.PI),
    n = W * H;
  const height = new Float32Array(n),
    color = new Uint8Array(n * 3),
    orm = new Uint8Array(n * 3),
    normal = new Uint8Array(n * 3),
    rough = new Float32Array(n),
    metal = new Float32Array(n),
    C = new Float32Array(n * 3);
  const point = {
    x: 0,
    y: 0,
    z: 0,
    up: 0,
    open: 1,
    edge: 1,
    back: 0,
    along: 0,
    across: 0,
    share: 0,
    round: 0,
  };
  const at = Object.assign(point, grainTools(point));
  const ask = (x: number, y: number) => {
    const a = (x / W) * 2 * Math.PI;
    at.x = R * Math.sin(a);
    at.y = y;
    at.z = R * Math.cos(a);
    at.along = y;
    at.across = (x / W) * w;
    at.share = y / h;
    at.round = (x / W) * 360;
    const { color, rough = 0.8, metal = 0, height = 0 } = fn(at);
    if (!(rough >= 0 && rough <= 1 && metal >= 0 && metal <= 1 && Number.isFinite(height)))
      throw Error('Check the surface paint.');
    return { color: rgb(color), rough, metal, height };
  };
  const lap = 0.16;
  for (let y = 0; y < H; y++) {
    const at = ((y + 0.5) / H) * h,
      share = (y + 0.5) / H / lap;
    for (let x = 0; x < W; x++) {
      const o = y * W + x,
        s = ask(x + 0.5, at);
      if (share < 1) {
        const q = ask(x + 0.5, at + h),
          k = clamp(
            (share - 0.5) * 1.6 + 0.5 + ((s.height ?? 0) - (q.height ?? 0)) * (0.35 / 0.02),
            0,
            1,
          ),
          m = k * k * (3 - 2 * k);
        const e = share < 0.06 ? 0 : share > 0.94 ? 1 : m;
        height[o] = (q.height ?? 0) + ((s.height ?? 0) - (q.height ?? 0)) * e;
        rough[o] = q.rough + (s.rough - q.rough) * e;
        metal[o] = q.metal + (s.metal - q.metal) * e;
        for (let c = 0; c < 3; c++) C[o * 3 + c] = q.color[c] + (s.color[c] - q.color[c]) * e;
      } else {
        height[o] = s.height ?? 0;
        rough[o] = s.rough ?? 0.8;
        metal[o] = s.metal ?? 0;
        C.set(s.color, o * 3);
      }
    }
  }

  // how deep a place lies below what is round it, at three widths: the dark of cracks
  const open = new Float32Array(n).fill(1),
    px = w / W;
  for (const metres of [0.006, 0.02, 0.06]) {
    const b = blur(height, W, H, Math.max(1, Math.round(metres / px)));
    for (let o = 0; o < n; o++) open[o] *= 1 - 0.55 * clamp((b[o] - height[o]) / (metres * 0.55), 0, 1);
  }
  const dx = (2 * w) / W,
    dy = (2 * h) / H;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const o = y * W + x,
        du = (height[y * W + ((x + 1) % W)] - height[y * W + ((x + W - 1) % W)]) / dx,
        dv = (height[((y + 1) % H) * W + x] - height[((y + H - 1) % H) * W + x]) / dy,
        m = Math.hypot(du, dv, 1);
      normal.set([127.5 - (127.5 * du) / m, 127.5 + (127.5 * dv) / m, 127.5 + 127.5 / m], o * 3);
      const k = 0.6 + 0.4 * open[o];
      for (let c = 0; c < 3; c++) color[o * 3 + c] = srgb(Math.max(0, C[o * 3 + c] * k));
      orm.set([255 * open[o], 255 * clamp(rough[o], 0.04, 1), 255 * metal[o]], o * 3);
    }
  return {
    rgb: storePixels(color),
    normal: storePixels(normal),
    orm: storePixels(orm),
    size: W,
    height: H,
  };
}
function blur(src: Float32Array, W: number, H: number, r: number) {
  let a = src;
  for (const [n, m, step1, step2] of [
    [H, W, W, 1],
    [W, H, 1, W],
  ]) {
    const out = new Float32Array(src.length);
    for (let i = 0; i < n; i++) {
      const at = (j: number) => i * step1 + (((j % m) + m) % m) * step2;
      let s = 0;
      for (let j = -r; j <= r; j++) s += a[at(j)];
      for (let j = 0; j < m; j++) {
        out[at(j)] = s / (2 * r + 1);
        s += a[at(j + r + 1)] - a[at(j - r)];
      }
    }
    a = out;
  }
  return a;
}
