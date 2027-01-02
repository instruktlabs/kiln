// The forearm is already an island. Duplicate the common knee ring in the
// runtime skin so both sides deform together until their constraint breaks.
export const BODY_VECTORS = 50;
export function prepareLimbs(source) {
  const g = Object.fromEntries(Object.entries(source).map(([k, v]) => [k, Array.from(v)]));
  const { positions: p, weights: w, triangles: t } = g;
  for (const side of [-1, 1]) {
    const k = side < 0 ? 11 : 14,
      ring = [];
    for (let i = 0; i < w.length / 4; i++) {
      if (w[i * 4] !== k || w[i * 4 + 1] !== k - 1 || w[i * 4 + 2] < 0.5 || w[i * 4 + 2] > 0.65)
        continue;
      ring.push(i);
    }
    if (ring.length < 4) throw Error('Missing knee course');
    const mid = (axis) => ring.reduce((s, i) => s + p[3 * i + axis], 0) / ring.length;
    const x = mid(0),
      z = mid(2),
      angle = (i) => Math.atan2(p[3 * i] - x, p[3 * i + 2] - z);
    ring.sort((a, b) => angle(a) - angle(b));
    const y = p[3 * ring[0] + 1];
    const copy = new Map();
    for (const i of ring) {
      copy.set(i, p.length / 3);
      for (const [name, a] of Object.entries(g)) {
        if (name === 'triangles') continue;
        const n = name === 'weights' || name === 'ink' ? 4 : 3;
        a.push(...a.slice(n * i, n * i + n));
      }
    }
    for (let i = 0; i < t.length; i += 3) {
      if (!t.slice(i, i + 3).some((v) => p[3 * v + 1] < y)) continue;
      for (let j = i; j < i + 3; j++) t[j] = copy.get(t[j]) ?? t[j];
    }
    for (let i = 1; i + 1 < ring.length; i++) {
      t.push(ring[0], ring[i + 1], ring[i], copy.get(ring[0]), copy.get(ring[i]), copy.get(ring[i + 1]));
    }
    for (let i = 0; i < w.length / 4; i++) {
      if ((w[i * 4] === k || w[i * 4] === k + 1) && p[3 * i + 1] <= y && !copy.has(i))
        w[i * 4 + 3] = 4 * side;
    }
  }
  return g;
}

// Keep cap vertices separate so a closed knee contributes no interior
// faces until the impact. They share positions and blend weights at the rim.
export function drawableLimbs(source) {
  const g = prepareLimbs(source);
  const ends = new Map();
  for (let i = source.triangles.length; i < g.triangles.length; i++) {
    const id = g.triangles[i];
    if (!ends.has(id)) {
      const copy = g.positions.length / 3;
      ends.set(id, copy);
      for (const [name, a] of Object.entries(g)) {
        if (name === 'triangles') continue;
        const n = name === 'weights' || name === 'ink' ? 4 : 3;
        a.push(...a.slice(n * id, n * id + n));
      }
      const lower = Math.abs(g.weights[4 * id + 3]) === 4;
      g.weights[4 * copy + 3] = lower ? 6 : 5;
      g.normals.splice(3 * copy, 3, 0, lower ? 1 : -1, 0);
    }
    g.triangles[i] = ends.get(id);
  }
  return g;
}
