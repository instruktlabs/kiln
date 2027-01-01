import { BufferGeometry, Float32BufferAttribute } from 'three';
import { clamp, rad, random } from './curve.js';
export function sheetMesh(
  edge: number[][],
  { mirrored = true, fold = 0, curl = 0, ripple = 0, across = 8, seed = 1 } = {},
) {
  const rows = edge.length,
    y0 = edge[0][1],
    y1 = edge[rows - 1][1],
    long = y1 - y0,
    some = random(seed),
    turnOf = some(0, 6.28);
  const g: Record<'positions' | 'rest' | 'across' | 'along' | 'rim' | 'indices', number[]> = {
      positions: [],
      rest: [],
      across: [],
      along: [],
      rim: [],
      indices: [],
    },
    f = rad(fold),
    wide = Math.max(...edge.map((e) => e[0]));
  let y = 0,
    z = 0;
  for (let j = 0; j < rows; j++) {
    const t = j / (rows - 1),
      bend = rad(curl) * t * t,
      [half, tip] = edge[j],
      mid = y0 + long * t,
      sweep = tip - mid;
    if (j) {
      y += (Math.cos(bend) * long) / (rows - 1);
      z -= (Math.sin(bend) * long) / (rows - 1);
    }
    for (let i = 0; i <= across; i++) {
      const u = mirrored ? (2 * i) / across - 1 : i / across,
        a = Math.abs(u),
        x = half * u,
        out = a * sweep,
        up = Math.abs(x) * Math.sin(f) + ripple * wide * a * a * Math.sin(t * 15 + u * 2 + turnOf);
      g.positions.push(
        x * Math.cos(f),
        y0 + y + out * Math.cos(bend) + up * Math.sin(bend),
        z - out * Math.sin(bend) + up * Math.cos(bend),
      );
      g.rest.push(x, mid + out, 0);
      g.across.push(x);
      g.along.push(mid);
      let rim = Infinity;
      const px = Math.abs(x),
        py = mid + out;
      for (let k = Math.max(1, j - 9); k < Math.min(rows, j + 10); k++) {
        const [ax, ay] = edge[k - 1],
          [bx, by] = edge[k],
          dx = bx - ax,
          dy = by - ay,
          q = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
        rim = Math.min(rim, Math.hypot(px - ax - dx * q, py - ay - dy * q));
      }
      g.rim.push(rim);
      if (i && j) {
        const d = j * (across + 1) + i,
          c = d - 1,
          b = d - across - 1,
          e = b - 1;
        g.indices.push(e, b, d, e, d, c);
      }
    }
  }

  const geom = new BufferGeometry();
  geom.setAttribute('position', new Float32BufferAttribute(g.positions, 3));
  geom.setAttribute('rest', new Float32BufferAttribute(g.rest, 3));
  geom.setAttribute('rim', new Float32BufferAttribute(g.rim, 1));
  geom.setAttribute('along', new Float32BufferAttribute(g.along, 1));
  geom.setIndex(g.indices);
  geom.computeVertexNormals();
  return geom;
}
