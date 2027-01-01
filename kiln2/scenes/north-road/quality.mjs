// Keep movement, crowd size, vehicle mechanics and asset geometry identical.
// Apply pixel budgets to the drawing buffer only. Text remains at native resolution.
const presets = {
  full: { pixels: 1920 * 1080, shadow: 1536 },
  balanced: { pixels: 1280 * 720, shadow: 1024 },
  light: { pixels: 960 * 540, shadow: 768 },
};
export function choose(request, adapter = {}) {
  const auto =
    adapter.vendor === 'nvidia' || adapter.architecture?.startsWith('rdna') ? 'full' : 'balanced';
  const mode = Object.hasOwn(presets, request) ? request : auto;
  const { pixels, shadow } = presets[mode];
  return {
    mode,
    shadow,
    scale: (w, h, dpr) => Math.min(dpr, 1.5, Math.sqrt(pixels / Math.max(1, w * h))),
  };
}
