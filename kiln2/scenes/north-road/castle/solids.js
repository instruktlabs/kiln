// Hidden solids generated beside each architectural module, in metres.
// The walk's ridgeline is the reference for the stair and the safe parapets.
export function solids() {
  const boxes = [],
    obstacles = [];
  const add = (x, X, y, Y, z, Z, kind = 'block') => {
    const b = { minX: x, maxX: X, minZ: z, maxZ: Z, low: y, high: Y, kind };
    boxes.push(b);
    if (kind === 'block' && y <= 0.2) obstacles.push(b);
  };
  const wall = (x, X, z, Z, h = 16) => add(x, X, -2, h, z, Z);
  for (const [a, b] of [
    [-34, -3],
    [3, 34],
  ])
    wall(a, b, 26, 36);
  for (const [a, b] of [
    [-34, -24],
    [24, 34],
  ])
    wall(a, b, 36, 98);
  wall(-34, 34, 98, 108);
  for (const s of [-1, 1]) {
    const span = (a, b) => (s > 0 ? [a, b] : [-b, -a]);
    wall(...span(2.8, 7.8), 36.15, 43.85);
    wall(...span(7.8, 15.1), 38.84, 42.8);
    for (const z of [41, 93]) wall(...span(14.5, 21.5), z - 3.5, z + 3.5);
    add(...span(16.2, 19.8), 0, 6, 44, 90, 'walk');
    add(...span(19.44, 20.22), 0, 8, 44, 90);
    add(...span(16.14, 16.27), 6, 7.2, 44, s > 0 ? 57 : 90);
    if (s > 0) add(...span(16.14, 16.27), 6, 7.2, 60, 90);
    wall(...span(2, 10), 82, 82.6);
    wall(...span(9.4, 10), 82.6, 91);
    for (const z of [85.59, 87, 88.41]) {
      const half = z === 87 ? 0.74 : 0.215;
      wall(...span(2.75, 6.45), z - half, z + half, 1);
    }
  }
  wall(-15, 15, 91.2, 95.16);
  wall(-10, 10, 91, 91.6);
  wall(-2.03, 2.03, 90.08, 91, 3);
  for (const x of [-7.3, 7.3]) wall(x - 1.73, x + 1.73, 90.16, 91, 5.2);
  wall(-15.56, -11.65, 78.25, 83.75);
  for (const z of [69, 75]) {
    wall(-15.55, -15.27, z - 2.75, z + 2.75);
    wall(-15.27, -12.22, z - 2.75, z - 2.5);
    wall(-15.27, -12.22, z + 2.5, z + 2.75);
    wall(-12.22, -11.78, z - 2.75, z - 0.785);
    wall(-12.22, -11.78, z + 0.785, z + 2.75);
    wall(-15.03, -12.65, z - 2.38, z - 1.12, 1.35);
    wall(-15.27, -14.61, z - 0.845, z + 0.845, 0.45);
    wall(-15.27, -14.26, z + 1.05, z + 2.46, 2.7);
    wall(-13.34, -12.39, z + 1.12, z + 2.46, 1.25);
    add(-15.55, -11.49, 2.52, 8.4, z - 2.75, z + 2.75, 'lintel');
  }
  // Open smithy. Local X points south, local Z east.
  wall(15.53, 15.91, 68.2, 77.8, 4.6);
  for (const z of [68.4, 77.6]) wall(11.23, 15.53, z - 0.17, z + 0.17, 4);
  for (const z of [71, 75]) wall(11.23, 11.73, z - 0.18, z + 0.18, 4);
  wall(11.34, 12.39, 75.27, 77.33, 2.51);
  wall(14.77, 15.54, 73.88, 77.31, 3.5);
  wall(12.31, 13.21, 72.1, 73.58, 1.22);
  wall(13.86, 15.53, 68.63, 71.88, 3.5);
  add(10.64, 16.4, 3.96, 7.1, 67.9, 78.1, 'lintel');
  for (const z of [51, 57, 63]) for (const x of [-9.68, 9.68]) wall(x - 0.8, x + 0.8, z - 2, z + 2, 3);
  for (let i = 0; i < 34; i++)
    add(13, 16.2, 0, (6 * (i + 1)) / 34, 47 + (i * 10) / 34, 47 + ((i + 1) * 10) / 34, 'walk');
  add(13, 16.2, 0, 6, 57, 60, 'walk');
  add(13, 13.18, 0, 7, 47, 60);
  add(13, 16.2, 0, 7, 60, 60.12);
  add(-2.8, 2.8, 4.4, 12, 36, 44, 'lintel');
  add(-2, 2, 4, 6, 82, 82.6, 'lintel');
  return { boxes, obstacles };
}
