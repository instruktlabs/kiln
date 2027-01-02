// Where things are on a face, said once: the brow line, the hairline, the beard, the lips, the eye. Hair, paint and helmet all ask here.
import { bell, clamp, graph, line, mix, step } from './field.mjs';
import { noise } from './sheet.mjs';
export function regions(head, { receding = 1, browWide = 1, browUp = 0 } = {}) {
  const browLine = line([
      [9, 13 + browUp * 0.3],
      [18, 16.2 + browUp * 0.7],
      [30, 19.8 + browUp],
      [41, 19.8 + browUp],
      [52, 14 + browUp * 0.6],
    ]),
    browHalf = graph([
      [0, 2.4],
      [0.12, 3.3],
      [0.4, 3],
      [0.7, 2],
      [1, 0.5],
    ]);
  const q = receding - 1,
    hairFront = graph([
      [0, 67 + 3 * q],
      [14, 69 + 4 * q],
      [28, 75 + 12 * q],
      [40, 77 + 22 * q],
      [49, 66 + 14 * q],
      [55, 50],
      [59, 38],
      [64, 30],
    ]),
    sideFront = graph([
      [-20, 10],
      [-8, 14],
      [5, 20],
      [18, 27],
      [30, 38],
      [45, 54],
      [60, 70],
      [78, 88],
    ]);
  const beardTop = graph([
    [0, -50],
    [11, -50.5],
    [18, -52],
    [26, -57],
    [33, -57],
    [41, -50],
    [50, -42],
    [58, -31],
    [65, -18],
    [70, -9],
  ]);
  /** All take the face's own straight axes, x already without its sign, and give 0 to 1. */
  const brow = (x, y, z) => {
    if (z < 50 || !browLine.near(x, y, 6)) return 0;
    const { d, t } = browLine(x, y),
      torn = d + 1.5 * (noise(x * 0.75, y * 0.75, 2) - 0.5) + 1.1 * (noise(x * 0.3, y * 0.3, 6) - 0.5),
      w = d / browHalf(t) / browWide;
    return (
      Math.max(step(1.35, 0.5, torn / browHalf(t) / browWide), 0.1 * step(2.3, 1.5, w)) *
      step(-0.01, 0.05, t)
    );
  };
  const scalp = (x, y, z) => {
    const rough =
        3 * (noise(x * 0.35, y * 0.35, z * 0.35) - 0.5) +
        7 * (noise(x * 0.11, y * 0.11, z * 0.11) - 0.5),
      front = z > 30 ? step(-7, 10, y - hairFront(x) + rough) : 1,
      side = step(-7, 9, sideFront(y) - z + rough),
      nape = step(-10, 16, y + 78 + rough * 2 + 0.5 * Math.max(0, z + 40)),
      low = y < -18 ? step(0, 9, -24 + (y + 18) * 0.3 - z + rough) : 1,
      ear =
        x > 52
          ? step(0, 7, Math.hypot((y + 16) * 0.85, (z + 5) * 1.1) - 27 + rough) *
            Math.max(step(-26, -33, z), step(12, 20, y + 1.5 * Math.max(0, z - 8)))
          : 1,
      front2 = z > 5 ? step(-14, -4, y) : 1,
      fold = x > 63 && z > -3 && z < 13 && y < 15 ? step(8, 13, y) : 1;
    return Math.min(front, side, nape, Math.max(ear, z > 4 ? 1 : 0), front2, fold, low);
  };
  const beard = (x, y, z) => {
    if (z < -2 || y > 0) return 0;
    const rough =
        3 * (noise(x * 0.4, y * 0.4, z * 0.4) - 0.5) + 5 * (noise(x * 0.13, y * 0.13, z * 0.13) - 0.5),
      near = step(30, 20, x),
      top = mix(
        step(-6, 12, beardTop(x) - y + 1.4 * rough) * mix(0.64, 1, step(-66, -90, y)),
        step(-0.5, 4.5, beardTop(x) - y + 0.25 * rough) * (1 - 0.4 * bell(x, 2)),
        near,
      ),
      low = step(-150, -112, y - rough * 1.6 - 0.25 * (z - 40)),
      side = step(5, 15, z + rough);
    let lips = 1;
    if (x < 29 && y > -84 && y < -58)
      lips = Math.max(
        step(-0.2, 0.8, y - head.lipTop(x)),
        step(-0.1, 1.2, head.lipLow(x) - y),
        step(25.5, 28, x),
      );
    const bare = 1 - 0.4 * step(10, 5, Math.hypot((x - 14) * 0.8, (y + 86) * 1.3));
    return Math.min(top, low, side, lips) * bare;
  };
  /** 0 on the skin, 1 on the red of the lips, with an edge about 1 mm wide. */
  const lip = (x, y, z) => {
    if (x > 28 || y > -58 || y < -84 || z < 70) return 0;
    return Math.min(
      step(0.6, -0.45, y - head.lipTop(x)),
      step(0.9 + 0.045 * x, -0.7 - 0.045 * x, head.lipLow(x) - y),
      step(27, 23.8, x),
    );
  };
  return { brow, scalp, beard, lip, browLine, hairFront, beardTop };
}
