// Boxes have six disjoint charts. Keep a common scale in metres and fit
// the largest faces first. Split every free rectangle touched by a placement.
type Rect = { left: number; right: number; top: number; bottom: number };
export function boxLayout(p: number[], size: number) {
  const faces = Array.from({ length: 6 }, (_, i) => {
    const length = (stride: number) =>
      Math.hypot(...[0, 1, 2].map((k) => p[12 * i + k + stride] - p[12 * i + k]));
    return { i, w: length(3), h: length(6) };
  }).sort((a, b) => b.w * b.h - a.w * a.h);
  if (faces.some((f) => !(f.w > 0 && f.h > 0))) throw Error('A chart needs a nonzero area.');
  function pack(scale: number) {
    let free: Rect[] = [{ left: 0, right: size, top: 0, bottom: size }];
    const result: Rect[] = [];
    for (const f of faces) {
      const w = Math.max(1, Math.round(scale * f.w)) + 5,
        h = Math.max(1, Math.round(scale * f.h)) + 5;
      const space = free
        .filter((s) => s.right - s.left >= w && s.bottom - s.top >= h)
        .sort((a, b) => a.top - b.top || a.left - b.left)[0];
      if (!space) return;
      const { left, top } = space,
        right = left + w,
        bottom = top + h;
      result[f.i] = { left, top, right, bottom };
      const next: Rect[] = [];
      for (const s of free) {
        if (s.left >= right || s.right <= left || s.top >= bottom || s.bottom <= top) {
          next.push(s);
          continue;
        }
        if (s.left < left) next.push({ ...s, right: left });
        if (s.right > right) next.push({ ...s, left: right });
        if (s.top < top) next.push({ ...s, bottom: top });
        if (s.bottom > bottom) next.push({ ...s, top: bottom });
      }
      free = next;
    }
    return result;
  }
  let lo = 0,
    hi = size / Math.max(...faces.flatMap((f) => [f.w, f.h])),
    best = pack(0);
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) / 2,
      trial = pack(mid);
    if (trial) {
      best = trial;
      lo = mid;
    } else hi = mid;
  }
  if (!best) throw Error('Sheet too small for six faces.');
  return best;
}
