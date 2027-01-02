// Far silhouettes from posed full geometry. RGB stores light, dye index and no
// other figure's appearance. The frame and angle come from the same simulation.
import { Vector3 } from 'three';
import { cut } from './builds.mjs';
import { bind, shape } from './silhouette.mjs';
import { walk } from './walk.mjs';
export async function renderCards(png) {
  const g = cut(shape(0)),
    v = (...a) => new Vector3(...a),
    rest = bind.map((p) => v(...p));
  const W = 80,
    H = 116,
    angles = 8,
    steps = 8,
    width = W * angles * 2,
    height = H * steps * 4,
    buf = Buffer.alloc(width * height * 4);
  for (let k = 0; k < 8; k++)
    for (let j = 0; j < steps; j++) {
      const pose = walk(j / steps, k % 4),
        female = k >= 4;
      const at = (p, a) => p.clone().sub(rest[a]).applyQuaternion(pose[a].rotation).add(pose[a].p);
      const points = [];
      for (let i = 0; i < g.positions.length / 3; i++) {
        const p = v()
          .fromArray(g.positions, i * 3)
          .addScaledVector(v().fromArray(g.build, i * 3), +female);
        const a = g.weights[i * 4],
          b = g.weights[i * 4 + 1];
        const f = at(p, a),
          out = f.clone().lerp(at(p, b), g.weights[i * 4 + 2]);
        if (a === 0 && b > 9) out.y = f.y;
        const n = v()
          .fromArray(g.normals, i * 3)
          .applyQuaternion(pose[a].rotation);
        points.push({
          out,
          light: Math.max(0.34, 0.7 + 0.25 * n.y + 0.08 * n.x),
          dye: g.ink[i * 4 + 3],
        });
      }
      for (let d = 0; d < angles; d++) {
        const t = (d / angles) * 2 * Math.PI,
          c = Math.cos(t),
          s = Math.sin(t);
        const ps = points.map(({ out: p }) => [
          W * 0.5 + (p.x * c - p.z * s) * 57,
          H - 3 - p.y * 57,
          p.z * c + p.x * s,
        ]);
        const z = new Float32Array(W * H).fill(-5);
        for (let i = 0; i < g.triangles.length; i += 3) {
          const [a, b, c] = g.triangles.slice(i, i + 3),
            [x0, y0, z0] = ps[a],
            [x1, y1, z1] = ps[b],
            [x2, y2, z2] = ps[c];
          const det = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
          if (Math.abs(det) < 1e-7) continue;
          const matter = Math.floor(points[a].dye);
          for (
            let y = Math.max(0, Math.floor(Math.min(y0, y1, y2)));
            y < Math.min(H, Math.ceil(Math.max(y0, y1, y2)));
            y++
          )
            for (
              let x = Math.max(0, Math.floor(Math.min(x0, x1, x2)));
              x < Math.min(W, Math.ceil(Math.max(x0, x1, x2)));
              x++
            ) {
              const u = ((y1 - y2) * (x + 0.5 - x2) + (x2 - x1) * (y + 0.5 - y2)) / det;
              const v = ((y2 - y0) * (x + 0.5 - x2) + (x0 - x2) * (y + 0.5 - y2)) / det;
              if (u < 0 || v < 0 || u + v > 1) continue;
              const depth = z0 * u + z1 * v + z2 * (1 - u - v);
              if (depth <= z[y * W + x]) continue;
              z[y * W + x] = depth;
              const index =
                ((y + ((k % 4) * steps + j) * H) * width + x + (d + angles * Number(female)) * W) * 4;
              buf[index] = Math.floor(242 * points[a].light);
              buf[index + 1] = matter * 45;
              buf[index + 3] = 255;
            }
        }
      }
    }
  await png('cards', width, height, buf);
}
