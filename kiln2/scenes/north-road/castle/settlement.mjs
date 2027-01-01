// Metres on the road, before applying architectural material batches.
// The moving deck is stored relative to its axle.
export function settlement() {
  const pieces = [];
  function add(name, x = 0, z = 0, turn = 0, sx = 1, sy = 1, sz = 1) {
    pieces.push({
      name,
      x,
      z,
      turn,
      scale: [sx, sy, sz],
      pivotHeight: name === 'drawbridge' ? 0.46 : 0,
    });
  }
  for (const s of [-1, 1]) {
    for (const z of [54.5, 79.5]) add('wall', 18 * s, z, (-s * Math.PI) / 2, 1.25);
    add('wall', s * 12.5, 40.9, 0, 0.47);
    add('tower', 18 * s, 41);
    add('tower', 18 * s, 93, 0, 1, 1.22, 1);
  }
  add('wall', 0, 93.1, Math.PI, 1.72);
  add('oriel', 0, 94.85, Math.PI, 1.28, 1.12, 1);
  add('gatehouse', 0, 36);
  for (const z of [69, 75, 81])
    add(
      z === 81 ? 'cottage' : 'house',
      -11.95,
      z,
      -Math.PI / 2,
      1,
      z === 75 ? 1.11 : z === 81 ? 0.94 : 1,
    );
  for (const z of [51, 57, 63]) for (const s of [-1, 1]) add('stall', s * 8.9, z, (s * Math.PI) / 2);
  add('armoury', 11.11, 73, Math.PI / 2);
  add('paths');
  add('hall', 0, 24);
  for (const name of ['yard', 'moat']) add(name);
  add('drawbridge', 0, 36);
  return pieces;
}
