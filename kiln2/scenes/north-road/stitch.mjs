// The outer shell is a checkerboard of diagonals. Then come three strips
// around the perimeter and a tapered facing, wound the other way.
export function stitch(indices, vertexCount, nx = 81, ny = 77) {
  const width = indices[1];
  if (
    width >= 2 &&
    vertexCount % width === 0 &&
    indices.length === 6 * (width - 1) * (vertexCount / width - 1)
  ) {
    const height = vertexCount / width;
    let i = 0;
    for (let y = 0; y < height - 1; y++)
      for (let x = 0; x < width - 1; x++) {
        const a = y * width + x,
          b = a + width,
          c = b + 1,
          d = a + 1;
        for (const v of (x + y) % 2 ? [a, b, d, d, b, c] : [a, b, c, a, c, d]) {
          if (indices[i++] !== v) throw Error('Broken cloth seam at ' + i);
        }
      }
    return { nx: width, ny: height, map: Array.from({ length: vertexCount }, (_, i) => i) };
  }
  const map = Array(vertexCount).fill(-1),
    faces = [];
  let cursor = 0;
  function bind(k) {
    const v = indices[cursor++];
    if (v === undefined || (map[v] !== -1 && map[v] !== k))
      throw Error(`Inconsistent seam at ${cursor} ${v} ${map[v]} ${k}`);
    map[v] = k;
  }
  for (let y = 0; y < ny - 1; y++)
    for (let x = 0; x < nx - 1; x++) {
      const a = y * nx + x,
        b = a + nx,
        c = b + 1,
        d = a + 1;
      const q = (x + y) % 2 ? [a, b, d, d, b, c] : [a, b, c, a, c, d];
      for (const id of q) bind(id);
      faces.push(q);
    }
  for (let i = 0; i < 2 * (nx + ny - 2); i++) {
    const a = map[indices[cursor]],
      b = map[indices[cursor + 1]];
    if (a < 0 || b < 0) throw Error('Unbound hem');
    for (let strip = 0; strip < 3; strip++) for (const id of [a, b, b, a, b, a]) bind(id);
  }
  for (const [i, q] of faces.entries()) {
    const x = i % (nx - 1),
      y = Math.floor(i / (nx - 1));
    const inset = y === 0 || y === ny - 2 ? 0 : Math.min(x, nx - 2 - x);
    const width = y <= 4 ? 3 : y <= 32 ? 2 : 1;
    for (const t of [0, 3]) {
      if (inset >= width && !(y === 5 && inset === 2 && (x === 2 ? t === 0 : t === 3))) continue;
      for (const a of [0, 2, 1]) bind(q[t + a]);
    }
  }
  if (cursor !== indices.length || map.includes(-1)) throw Error('Unmapped vertices');
  return { nx, ny, map };
}
