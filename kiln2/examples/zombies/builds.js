// Shape deltas from the same sections at each distance. Never shrink a hand by
// scaling its offset from the origin. Work in the rest frame of its own wrist.
/** @param {ReturnType<typeof import('./body.js').shape>} g */
export function cut(g) {
  const { positions, weights } = g;
  const build = [],
    cut = [];
  for (let j = 0, i = 0; j < positions.length; j += 3, i += 4) {
    const [x, y, z] = positions.slice(j, j + 3);
    const [a, b, f, m] = weights.slice(i, i + 4);
    const s = Math.sign(x);
    let dx = 0,
      dy = 0,
      dz = 0,
      u = 0,
      v = 0,
      w = 0;
    if (a >= 10 && g.ink[i + 3] !== 1) {
      dx = -(x - s * 0.104) * (y < 0.2 ? 0.16 : 0.105);
      dz = -0.1 * z;
      if (g.ink[i + 3] === 2) {
        // Fit the hose to the longest cut without folding the back of the
        // knee. Reserve 114 mm for the shin-to-thigh rotation and 31 mm
        // for the remaining courses above the 360 mm gaiter.
        const t = Math.max(0, (y - 0.36) / 0.425);
        const h = a === 10 || a === 13;
        const lift = h ? 1 - f : b === 10 || b === 13 ? f : 0;
        const slack = Math.max(0, y - (0.36 + 0.031 * t + 0.114 * lift));
        dy = -0.7 * slack;
        v = -0.3 * slack;
      }
    } else if (a >= 4 && a < 10) {
      dx = -(x - s * 0.207) * 0.26;
      if (y > 1.29) dx -= s * 0.031 * Math.min(1, (y - 1.29) / 0.11);
      if (y < 0.836) dy = (0.836 - y) * 0.089;
      dz = -0.21 * z;
      if (y > 1.04 && y < 1.32) v = 0.037;
    } else if (a === 3) {
      dx = -x * (y < 1.618 ? 0.142 : 0.077);
      dz = -0.065 * (z - 0.035);
      if (m === 2) {
        v = -Math.max(0, 1.728 - y) * 1.07;
        u = 0.09 * x;
        w = -0.006;
      }
      if (m === 2) {
        const px = Math.fround(x),
          py = Math.fround(y),
          pz = Math.fround(z);
        const bottom = Math.min(1, Math.max(0, (1.72 - py) / 0.075));
        const taper = 1 - bottom * 0.129;
        positions[j] = px * taper;
        positions[j + 1] = py + bottom * (0.005 + 0.005 * Math.sin(px * 65));
        positions[j + 2] = pz * taper;
        v = Math.fround(v) + bottom * (0.019 * Math.cos(91 * px + 8 * pz) + 0.008);
        w = Math.fround(w) + bottom * 0.004;
      }
    } else if (a === 2) {
      dx = -0.1 * x;
      dz = -0.1 * z;
    } else {
      const waist = Math.exp(-(((y - 1.101) / 0.137) ** 2));
      dx = x * (y > 1.21 ? -0.184 : y < 0.98 ? 0.034 : -0.17 * waist);
      dz = z * (-0.137 * waist + (z > 0 ? 0.21 : -0.12) * Math.exp(-(((y - 1.319) / 0.078) ** 2)));
      if (y < 0.91) {
        const k = Math.min(1, (0.91 - y) / 0.12);
        v = -0.095 * k;
        w = z * 0.08 * k;
        u = x * 0.018 * k;
        // Raise the back edge gradually where the calf swings through.
        dy = (-0.216 + 0.026 * Math.max(0, 1 - z / 0.16)) * k;
        dx += x * 0.078 * k;
        dz += z * 0.22 * k;
      }
    }
    build.push(dx, dy, dz);
    cut.push(u, v, w);
  }
  return { ...g, build, cut };
}
