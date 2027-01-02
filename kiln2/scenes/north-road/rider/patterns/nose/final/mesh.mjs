// A skin from a field: wide triangles everywhere, and fine ones inside boxes round the places that are thin or deep (lids, mouth,
// nostrils, ears). Each box is meshed alone and joined to the rest exactly; the evening step then takes the joins away.
import Module from 'manifold-rider';

const wasm = await Module();
wasm.setup();
const grow = ({ min, max }, by) => ({ min: min.map((v) => v - by), max: max.map((v) => v + by) });
/** boxes: [{ min, max, edge }] */
export function skin(field, whole, edge, boxes = [], log = () => {}) {
  let asked = 0,
    t = performance.now();
  const one = ({ min, max }, edge) => {
    const B = 8 * edge,
      clear = 1.3 * ((B * Math.sqrt(3)) / 2 + 2 * edge),
      o = min.map((n) => n - B),
      N = max.map((m, i) => Math.ceil((m - min[i]) / B) + 3),
      seen = new Float64Array(N[0] * N[1] * N[2]).fill(NaN);
    const at = (q) => {
      const c =
        Math.floor((q[0] - o[0]) / B) +
        N[0] * (Math.floor((q[1] - o[1]) / B) + N[1] * Math.floor((q[2] - o[2]) / B));
      let v = seen[c];
      if (Number.isNaN(v)) {
        const i = c % N[0],
          j = Math.floor(c / N[0]) % N[1],
          k = Math.floor(c / N[0] / N[1]),
          d = field(o[0] + (i + 0.5) * B, o[1] + (j + 0.5) * B, o[2] + (k + 0.5) * B);
        asked++;
        v = seen[c] = Math.abs(d) > clear ? d : 0;
      }
      if (v) return -v;
      asked++;
      return -field(q[0], q[1], q[2]);
    };
    return wasm.Manifold.levelSet(at, { min, max }, edge);
  };
  let made = one(whole, edge);
  for (const b of boxes) {
    const size = b.max.map((v, i) => v - b.min[i]),
      hole = wasm.Manifold.cube(size).translate(b.min),
      next = made.subtract(hole).add(one(grow(b, 0.12), b.edge));
    hole.delete();
    made.delete();
    made = next;
  }
  const parts = made.decompose(),
    big = parts.reduce((a, b) => (a.numTri() > b.numTri() ? a : b)),
    mesh = big.getMesh(),
    n = mesh.numVert,
    k = mesh.numProp,
    pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++)
    for (let c = 0; c < 3; c++) pos[i * 3 + c] = mesh.vertProperties[i * k + c];
  const out = {
    positions: pos,
    indices: Uint32Array.from(mesh.triVerts),
    shells: parts.length,
    asked,
    holes: big.genus(),
  };
  log(
    `skin: ${mesh.numTri} triangles, ${parts.length} shell(s) (the largest kept), ${out.holes} tunnels, asked ${asked} times, ${Math.round(performance.now() - t)} ms`,
  );
  for (const p of parts) p.delete();
  made.delete();
  return out;
}
