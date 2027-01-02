import * as T from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { solids } from './solids.js';
export function buildCollision(open) {
  const { boxes, obstacles } = solids(),
    pos = [],
    ix = [];
  for (const b of boxes) {
    const { minX: x, maxX: X, minZ: z, maxZ: Z, low: y, high: Y } = b,
      k = pos.length / 3;
    pos.push(x, y, z, X, y, z, X, y, Z, x, y, Z, x, Y, z, X, Y, z, X, Y, Z, x, Y, Z);
    for (const [a, b, c, d] of [
      [0, 1, 2, 3],
      [4, 7, 6, 5],
      [0, 4, 5, 1],
      [1, 5, 6, 2],
      [2, 6, 7, 3],
      [3, 7, 4, 0],
    ])
      ix.push(k + a, k + b, k + c, k + a, k + c, k + d);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geo.setIndex(ix);
  const bvh = new MeshBVH(geo, { indirect: true });
  const inside = (x, z, b) => x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ;
  const steps = boxes.filter((b) => b.kind === 'walk');
  const closed = { minX: -3, maxX: 3, minZ: 26, maxZ: 36, low: -2, high: 16, kind: 'block' };
  function ground(x, z) {
    if (z >= 36 && z <= 98 && Math.abs(x) <= 24) {
      if (z >= 44 && z <= 90 && Math.abs(x) >= 13)
        for (const step of steps) if (inside(x, z, step)) return step.high;
      return 0;
    }
    return open() && inside(x, z, closed) ? 0 : null;
  }
  const test = new T.Box3(),
    near = new Set();
  function resolve(from, to, r = 0.34, h = 1.86) {
    if (
      (Math.abs(to.x) > 38 && Math.abs(from.x) > 38 && Math.sign(from.x) === Math.sign(to.x)) ||
      Math.max(from.z, to.z) < 22 ||
      Math.min(from.z, to.z) > 112
    )
      return to.clone();
    const p = from.clone(),
      n = Math.max(1, Math.ceil(Math.hypot(to.x - p.x, to.z - p.z) / Math.min(0.25, r * 0.65)));
    const dx = (to.x - p.x) / n,
      dz = (to.z - p.z) / n;
    function block(b) {
      if (p.y + h <= b.low || p.y >= b.high - 0.0001) return;
      // A foot lands under the centre. Its swept radius can overlap the next
      // two risers, even when only one step separates the old and new centres.
      if (b.kind === 'walk' && r < 0.65 && b.minX === 13) {
        const y = ground(p.x, p.z);
        if (
          y !== null &&
          Math.abs(y - p.y) <= 0.22 &&
          (b.high <= p.y + 0.22 || (p.x >= 13 && p.x <= 16.2 && p.z >= 46 && p.z <= 60))
        )
          return;
      }
      const a = p.x - T.MathUtils.clamp(p.x, b.minX, b.maxX),
        c = p.z - T.MathUtils.clamp(p.z, b.minZ, b.maxZ);
      const d = Math.hypot(a, c);
      if (d < r && d > 1e-7) {
        p.x += a * (r / d - 1);
        p.z += c * (r / d - 1);
      }
    }
    for (let j = 0; j < n; j++) {
      p.x += dx;
      p.z += dz;
      test.min.set(p.x - r, p.y, p.z - r);
      test.max.set(p.x + r, p.y + h, p.z + r);
      near.clear();
      bvh.shapecast({
        intersectsBounds: (b) => b.intersectsBox(test),
        intersectsTriangle: (_, i) => {
          near.add(Math.floor(i / 12));
          return false;
        },
      });
      if (!open()) block(closed);
      near.forEach((i) => {
        block(boxes[i]);
      });
      p.y = ground(p.x, p.z) ?? to.y;
    }
    return p;
  }
  return { obstacles, ground, resolve, bvh };
}
