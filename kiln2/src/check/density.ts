import { type BufferAttribute, type InterleavedBufferAttribute, Vector2, Vector3 } from 'three';

// Accumulate the local map from metres on a triangle to texels on its sheet.
// The singular values are the best and worst directional sampling rates.
export function density(
  uv: BufferAttribute | InterleavedBufferAttribute,
  width: number,
  height: number,
) {
  const a = new Vector2(),
    b = new Vector2(),
    c = new Vector2(),
    size = new Vector2(width, height);
  const x = new Vector3(),
    y = new Vector3(),
    cross = new Vector3();
  const scales: { area: number; rate: number }[] = [];
  const counts = width * height <= 4096 ** 2 ? new Uint8Array(width * height) : undefined;
  let total = 0,
    stretched = 0,
    collapsed = 0,
    covered = 0,
    duplicate = 0,
    repeating = false;
  function add(i: number, j: number, k: number, p: Vector3, q: Vector3, r: Vector3, first: boolean) {
    a.set(uv.getX(i), uv.getY(i)).multiply(size);
    b.set(uv.getX(j), uv.getY(j)).multiply(size);
    c.set(uv.getX(k), uv.getY(k)).multiply(size);
    x.subVectors(q, p);
    y.subVectors(r, p);
    const length = x.length(),
      twice = cross.crossVectors(x, y).length();
    const det = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    if (!twice || !det) {
      collapsed++;
      if (twice) {
        total += twice;
        scales.push({ area: twice, rate: 0 });
      }
      return;
    }
    const u = (b.x - a.x) / length,
      v = (b.y - a.y) / length,
      along = x.dot(y) / length;
    const s = ((c.x - a.x - u * along) * length) / twice,
      t = ((c.y - a.y - v * along) * length) / twice;
    const sum = u * u + v * v + s * s + t * t,
      product = Math.abs(det) / twice;
    const hi = Math.sqrt((sum + Math.sqrt(Math.max(0, sum * sum - 4 * product * product))) / 2);
    const lo = product / hi;
    total += twice;
    scales.push({ area: twice, rate: Math.sqrt(product) });
    if (hi > 2 * lo) stretched += twice;
    if (!first || !counts || repeating) return;
    const minY = Math.min(a.y, b.y, c.y),
      maxY = Math.max(a.y, b.y, c.y);
    if (minY < 0 || maxY > height || Math.min(a.x, b.x, c.x) < 0 || Math.max(a.x, b.x, c.x) > width) {
      repeating = true;
      return;
    }
    // Half-open scan lines assign a shared edge to one triangle.
    for (let row = Math.ceil(minY - 0.5); row < maxY - 0.5; row++) {
      const line = row + 0.5;
      let left = Infinity,
        right = -Infinity;
      function edge(from: Vector2, to: Vector2) {
        if (from.y > line === to.y > line) return;
        if (from.y > to.y) [from, to] = [to, from];
        const u = from.x + ((line - from.y) * (to.x - from.x)) / (to.y - from.y);
        left = Math.min(left, u);
        right = Math.max(right, u);
      }
      edge(a, b);
      edge(b, c);
      edge(c, a);
      for (let col = Math.ceil(left - 0.5); col < right - 0.5; col++) {
        const idx = row * width + col;
        if (counts[idx] === 0) covered++;
        if (counts[idx] === 1) duplicate++;
        counts[idx] = 2 > counts[idx] ? counts[idx] + 1 : 2;
      }
    }
  }
  function result() {
    if (!total) throw Error('No triangle area to measure.');
    scales.sort((a, b) => a.rate - b.rate);
    const quantile = (share: number) => {
      let area = 0;
      for (const e of scales) {
        area += e.area;
        if (area >= share * total) return e.rate;
      }
      throw Error('No coverage for this quantile.');
    };
    return {
      width,
      height,
      tenth: quantile(0.1),
      median: quantile(0.5),
      stretched: stretched / total,
      collapsed,
      repeating,
      covered,
      overlap: counts && !repeating && covered ? duplicate / covered : null,
    };
  }
  return { add, result };
}
export type PaintCost = ReturnType<ReturnType<typeof density>['result']>;
