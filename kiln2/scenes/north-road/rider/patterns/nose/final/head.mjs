// A man's head as a field. Millimetres; x across, y up from the pupils, z forward from the ear canals. Written for one half and mirrored.
import {
  bell,
  clamp,
  egg,
  graph,
  line,
  mix,
  pinned,
  roof,
  smax,
  smin,
  step,
  through,
  tube,
  turn,
} from './field.mjs';

/** Places the skin goes through, without the nose and the lips, which lie on top. From measured mean sizes of men's heads. */
const PLACES = [
  // the middle line: crown, forehead, under the nose, lip, chin, throat; then up the back
  [0, 117, -8],
  [0, 112, 25],
  [0, 100, 52],
  [0, 84, 74],
  [0, 66, 87],
  [0, 48, 93],
  [0, 34, 95.8],
  [0, 20, 99.6],
  [0, 10, 95.6],
  [0, 3, 90],
  [0, -12, 88],
  [0, -28, 91],
  [0, -46, 99.5],
  [0, -54, 102],
  [0, -61, 103],
  [0, -70, 101.5],
  [0, -80, 100],
  [0, -87, 97.5],
  [0, -95, 99.5],
  [0, -104, 101],
  [0, -112, 98],
  [0, -118, 88],
  [0, -119.5, 78],
  [0, -117.5, 60],
  [0, -117.5, 47],
  [0, -124, 40],
  [0, -134, 37.6],
  [0, -146, 39.5],
  [0, -158, 35],
  [0, -175, 28],
  [0, -195, 20],
  [0, 112, -38],
  [0, 95, -68],
  [0, 72, -88],
  [0, 48, -97.5],
  [0, 22, -100],
  [0, -2, -97],
  [0, -22, -90],
  [0, -42, -82],
  [0, -62, -77],
  [0, -85, -76.5],
  [0, -110, -80],
  [0, -140, -87],
  [0, -170, -95],
  [0, -195, -102],
  // the skull, from the crown down
  [28, 112, -8],
  [47, 100, -10],
  [36, 100, 28],
  [38, 100, -45],
  [63, 80, -12],
  [55, 80, 25],
  [36, 80, 58],
  [55, 80, -50],
  [30, 80, -78],
  [73, 60, -14],
  [66, 60, 20],
  [52, 60, 53],
  [30, 60, 79],
  [68, 60, -45],
  [48, 60, -74],
  [24, 60, -90],
  [76, 42, -16],
  [71, 42, 12],
  [61, 42, 42],
  [50, 42, 66],
  [32, 42, 86],
  [16, 42, 92.5],
  [71, 42, -48],
  [50, 42, -78],
  [25, 42, -94],
  [75.5, 28, -16],
  [68, 28, 14],
  [60.5, 28, 42],
  [54, 28, 62],
  [44, 28, 78],
  [30, 28, 89.5],
  [15, 28, 95],
  [70, 28, -50],
  [48, 28, -82],
  [24, 28, -96],
  // brow, temple, socket
  [11, 18, 99.6],
  [22, 17.5, 99.8],
  [34, 17, 96.6],
  [44, 16, 88.8],
  [51.5, 15, 76.5],
  [57, 16, 62],
  [62, 18, 42],
  [68, 18, 16],
  [74.5, 18, -15],
  [69, 18, -50],
  [47, 18, -82],
  [23, 18, -96.5],
  [13, 8, 87],
  [50.5, 7, 72.5],
  [57, 7, 58],
  [62.5, 7, 40],
  [68, 7, 15],
  [73, 7, -15],
  [16, -1, 79.5],
  [24, 1, 81.5],
  [32, 2, 83.5],
  [40, 1, 81],
  [47, 0, 74.5],
  [53, -1, 68.5],
  [59, -1, 55],
  [66, -1, 36],
  [69.5, -1, 15],
  // cheek
  [18, -10, 82.5],
  [32, -11, 83.5],
  [44, -10, 80],
  [53, -10, 71.5],
  [61, -10, 56],
  [68, -10, 36],
  [70.5, -10, 14],
  [19, -20, 84.5],
  [30, -20, 85.5],
  [42, -20, 82.5],
  [52, -20, 74.5],
  [61, -20, 59],
  [68, -20, 38],
  [70.5, -20, 16],
  [22, -32, 88.5],
  [34, -32, 86.5],
  [45, -32, 80.5],
  [54, -32, 69.5],
  [62, -32, 53],
  [67, -32, 34],
  [69, -32, 14],
  [14, -46, 98],
  [22, -46, 94],
  [34, -46, 86.5],
  [44.5, -46, 75],
  [53, -46, 60.5],
  [60.5, -46, 44],
  [64, -46, 26],
  [65, -46, 8],
  [10, -58, 100.4],
  [20, -58, 94.6],
  [30, -58, 89.8],
  [40.5, -58, 77],
  [49, -58, 62],
  [57, -58, 45],
  [61, -58, 26],
  [62, -58, 8],
  // mouth and jaw
  [12, -70, 99.3],
  [22, -70, 92],
  [32, -70, 87.3],
  [42, -70, 71.5],
  [50, -70, 55],
  [56, -70, 38],
  [59, -70, 22],
  [59, -70, 6],
  [12, -82, 97.8],
  [23, -82, 89.8],
  [34, -82, 83],
  [44, -82, 62],
  [51, -82, 44],
  [57, -82, 27],
  [57.5, -82, 12],
  [12, -94, 97.2],
  [22, -94, 90.6],
  [33.5, -94, 80.5],
  [43, -94, 59],
  [50, -94, 41],
  [11, -105, 99.5],
  [20, -105, 92.5],
  [30, -105, 78.5],
  [38.5, -104, 62],
  [10, -114, 94],
  [20, -114, 84.5],
  [28, -113, 71],
  [15, -118, 66],
  [32, -111, 57],
  [20, -114.5, 45],
  [43, -98, 38],
  [53, -88, 18],
  // neck, and behind the ear
  [45, -110, 18],
  [56.5, -110, -15],
  [56, -110, -40],
  [35, -110, -70],
  [30, -140, 26],
  [50, -140, 4],
  [59, -140, -25],
  [52, -140, -60],
  [28, -140, -82],
  [32, -170, 17],
  [52, -170, -5],
  [62, -170, -33],
  [56, -170, -68],
  [30, -170, -91],
  [34, -195, 10],
  [56, -195, -12],
  [68, -195, -40],
  [62, -195, -75],
  [32, -195, -99],
  [66, -20, -22],
  [60, -45, -25],
  [55, -70, -28],
  [68, 0, -45],
  [58, -25, -55],
  [50, -50, -55],
  [38, -20, -80],
  [36, -60, -66],
  [70.5, -16, 0],
  [69, -40, 0],
];
export const EYE = { at: [31.5, 0, 73], r: 12, iris: 5.9 };
/** The clear window in front of the iris: a smaller ball whose middle lies this far in front of the eye's middle. */
export const PANE = { r: 7.8, out: 5.3 };

export function sculpt() {
  // ------------------------------------------------ the large masses, pulled onto the measured places
  const cranium = egg([0, 32, -3], [75, 86, 97]),
    faceEgg = egg([0, -45, 42], [58, 78, 56]),
    neck = tube([
      [0, -60, -20, 55],
      [0, -130, -27, 57],
      [0, -215, -42, 64],
    ]);
  const jaw = tube(
      [
        [-18, -100, 76, 14],
        [0, -101, 84, 16],
        [18, -100, 76, 14],
        [36, -92, 53, 13],
        [47, -80, 26, 12],
        [54, -58, 4, 12],
      ],
      { bent: true },
    ),
    cheek = egg([30, -22, 48], [36, 30, 36]);
  const rough = (x, y, z) =>
    smin(
      smin(smin(smin(cranium(x, y, z), faceEgg(x, y, z), 30), cheek(x, y, z), 24), jaw(x, y, z), 26),
      neck(x, y, z),
      24,
    );
  // the long muscle from behind the ear to the breastbone is a low wide band on the skin, not a cord in it; the throat is a narrow keel
  const strap = tube(
      [
        [66, -38, -20, 0],
        [57, -88, -8, 0],
        [40, -142, 14, 0],
        [16, -200, 25, 0],
      ],
      { bent: true },
    ),
    larynx = egg([0, -145, 31.4], [5.5, 8.5, 8.8]);
  const main = pinned(rough, PLACES, {
    box: [
      [-6, -216, -120],
      [92, 130, 132],
    ],
  });

  // ------------------------------------------------ nose, from the inside out: bone and gristle, each piece joined as softly as the skin lies there (thin on the bone, thick at the tip). Places and widths lean on the measured heads [ruler]
  const ridge = roof([
    [14, 88.1, 7.1, 0.96],
    [6, 93.5, 7.5, 0.7],
    [0, 96.6, 8, 0.55],
    [-5, 99.7, 7.5, 0.55],
    [-10, 103.4, 7.6, 0.55],
    [-15.75, 107.7, 7.9, 0.54],
    [-21, 110.9, 8, 0.54],
    [-26.5, 113.4, 7.6, 0.52],
    [-32, 114.8, 7.2, 0.55],
    [-37.5, 113.3, 7, 0.6],
    [-43, 112, 6.5, 0.65],
  ]); // the bones above, the side cartilages below: [height, ridge, roundness, how the sides lean]
  const edge = tube(
    [
      [7.8, 1, 73.9, 3.7],
      [10.2, -11, 78, 4.5],
      [14.9, -19, 79.6, 4.6],
      [17.6, -28, 82.4, 4.6],
      [19.5, -36, 85.4, 4.2],
    ],
    { n: 8 },
  ); // the edge of the cheek bone that the nose stands on
  const under = (x, y, z) => -40.5 - y; // the ridge and its sides end here; the tip, the strip and the wings hang below
  const dome = egg([2.6, -37.7, 108.9], [4.6, 7.4, 8.6], [0, 0, 20]); // one of the two domes of the tip; a shallow dip stays between them
  const wingTop = tube(
      [
        [6.8, -37.2, 106, 4.2],
        [10.2, -37.8, 102.6, 4.2],
        [12.1, -40, 98.4, 4.3],
        [13.6, -42.4, 94.4, 4.2],
      ],
      { bent: true },
    ),
    rim = tube(
      [
        [7.4, -37, 107.2, 2.6],
        [11, -37.5, 103.9, 2.85],
        [12.9, -42.2, 99.2, 3.15],
        [13.1, -45.2, 95.8, 3.1],
      ],
      { bent: true },
    ); // a wing: the leaf on top, and the rim that it rolls in to
  const columella = tube([
      [0.4, -42.6, 110, 2.9],
      [0.4, -43.9, 107, 2.9],
      [0.6, -44.8, 104, 3.2],
      [0.8, -45.3, 101, 3.5],
    ]),
    sill = tube([
      [2.6, -46, 103, 1.8],
      [5.6, -47.5, 100, 1.9],
      [8.8, -47.4, 97.4, 2],
      [11.6, -45.8, 96.2, 2.3],
    ]); // the strip with its two feet, and the sill behind a nostril
  const crease = tube([
    [13, -32.5, 101, 0],
    [17.6, -34.5, 95.4, 0],
    [19.4, -39.5, 92.8, 0],
    [18.6, -45.5, 92.8, 0],
  ]); // the fold up behind a wing; it fades out before it comes over the top
  const seat = tube([
    [22.5, -37, 91, 0],
    [21, -45, 92.5, 0],
    [13.5, -50, 97, 0],
  ]); // where cheek and lip run in behind a wing and round under it: the skin lies deeper there, so that the wing stands out of the face [ruler]
  const wing = (x, y, z) => smin(wingTop(x, y, z), rim(x, y, z), 5);
  const hollow = egg([5.4, -41, 103.8], [3.7, 7.6, 9.1], [33, 41, -34]),
    nostril = (x, y, z) => smax(hollow(x, y, z), 2.6 - x, 3); // 2.6 mm to each side of the middle stay wall

  // ------------------------------------------------ lips: a relief between three drawn lines, which the paint uses again
  const lipTop = graph([
    [0, -63.2],
    [2.5, -62.4],
    [5.6, -61.6],
    [9, -62.3],
    [16, -65],
    [20, -67],
    [24, -69.6],
    [27, -71.3],
  ]);
  const lipLine = graph([
    [0, -70.1],
    [3, -69.6],
    [8, -69.3],
    [14, -69.8],
    [20, -70.9],
    [26, -72],
  ]);
  const lipLow = graph([
    [0, -79.4],
    [6, -79.3],
    [11, -78.6],
    [16, -77],
    [20, -75.3],
    [24, -73.7],
    [27, -72.5],
  ]);
  const upperRelief = graph([
    [-0.2, -1],
    [0, -1],
    [0.07, -0.6],
    [0.15, 0.1],
    [0.3, 1.1],
    [0.45, 1.8],
    [0.72, 2.2],
    [1, 1.5],
    [1.25, 0.7],
    [1.6, 0.1],
    [2, 0],
  ]);
  const lowerRelief = graph([
    [-0.2, -1],
    [0, -1],
    [0.05, -0.6],
    [0.105, -0.2],
    [0.21, 0.7],
    [0.32, 1.4],
    [0.5, 2.1],
    [0.7, 2],
    [1, 0.9],
    [1.3, 0.15],
    [1.7, 0],
    [2, 0],
  ]);
  const lips = (x, y) => {
    if (x > 30) return 0;
    const s = lipLine(x),
      thin = step(28, 20, x),
      seam = -mix(1, 0.2, step(8, 22, x));
    return y > s
      ? Math.max(seam, upperRelief((y - s) / Math.max(2.2, lipTop(x) - s))) * thin
      : Math.max(seam, lowerRelief((s - y) / Math.max(2.2, s - lipLow(x)))) * thin;
  };

  // ------------------------------------------------ eyes: a ball, lids that lie on it, and an almond cut through them
  const [ex, ey, ez] = EYE.at;
  const upperLid = graph([
      [-15, -1.8],
      [-13, 0.1],
      [-10.5, 1.6],
      [-6, 2.7],
      [-1, 3.1],
      [5, 2.85],
      [10, 1.85],
      [13, 0.8],
      [14.6, 0.2],
    ]),
    lowerLid = graph([
      [-15, -1.8],
      [-12.5, -2.9],
      [-9, -3.65],
      [-3, -4.8],
      [3, -5.25],
      [8.5, -4.4],
      [12, -2.5],
      [14.6, 0.3],
    ]);
  const floor = graph([
    [-16, 78.3],
    [-12, 77],
    [-9, 70],
    [9, 70],
    [12, 73.2],
    [15, 73],
  ]);
  const fold = tube([
    [18, 7, 80.5, 3.5],
    [25, 11.5, 81.5, 4.6],
    [34, 12.6, 81.5, 5],
    [43, 9.4, 76.5, 4.4],
    [51, 2, 66.5, 3],
  ]);
  /** How deep the crease above the lid is, and how far the skin hangs over it; then the soft rolls under the eye. Above 0 is carved in. */
  const lidRelief = (gx, v) => {
    const wide = step(-17, -9, gx) * (1 - step(12, 20, gx));
    if (wide <= 0) return 0;
    const over = v - upperLid(gx) - 1.3 - 1.6 * step(-15, -3, gx) * (1 - 0.5 * step(4, 15, gx)),
      under = lowerLid(gx) - v;
    return (
      wide *
      (1.05 * bell(over, 0.95) -
        1.6 * bell(over - 3.7, 2.7) * step(0, 2.6, over) * (0.55 + 0.6 * step(-6, 10, gx)) -
        0.5 * bell(under - 2, 1.5) +
        0.4 * bell(under - 4.8, 1.1) -
        0.6 * bell(under - 8.5, 2.9))
    );
  };
  const caruncle = egg([ex - 13.1, -1.5, 78.3], [1.9, 1.6, 1.6]);

  // ------------------------------------------------ drawn on the front: folds and hollows
  const nasolabial = line([
    [18.8, -35],
    [22, -43],
    [27, -53],
    [32.5, -63],
    [36.5, -73],
    [37.5, -83],
  ]);
  const tear = line([
    [17.5, -7],
    [23, -14],
    [31, -19.5],
    [40, -20.5],
  ]);
  const corner = (x, y) =>
    -2.2 * Math.exp(-(((x - 24.5) / 6) ** 2) - ((y + 71.6) / (y > -71.6 ? 4 : 6)) ** 2) +
    0.5 * Math.exp(-(((x - 35) / 7) ** 2) - ((y + 68) / 9) ** 2);
  const philtrum = line([
    [0, -50],
    [0, -60],
  ]);
  const drawn = (x, y) => {
    let s = 0;
    if (nasolabial.near(x, y, 24)) {
      const { d, t, off: o } = nasolabial(x, y),
        w = step(0, 0.25, t) * (1 - step(0.45, 1, t));
      s +=
        w *
        step(23, 13, d) *
        (-0.6 * bell(o + 0.5, 3) + 2.1 * step(-3, 6, o) * bell(Math.max(0, o - 6), 8));
    }
    if (tear.near(x, y, 10)) {
      const { d, t, off: o } = tear(x, y),
        w = step(0, 0.2, t) * (1 - step(0.6, 1, t));
      s += 0.6 * w * step(9.5, 6, d) * (-1.15 * bell(d, 2.8) + 1 * bell(o - 5, 3) * step(-1, 5, o));
    }
    if (philtrum.near(x, y, 9)) {
      const { t } = philtrum(x, y),
        w = step(-0.1, 0.25, t) * (1 - step(0.9, 1.1, t)) * step(-62, -58, y) * step(-49.5, -54, y);
      const half = mix(3.4, 5.4, t);
      s += w * (-1 * bell(x, half * 0.55) + 0.45 * bell(x - half, 2));
    }
    return s;
  };

  // ------------------------------------------------ ear, in axes of its own: b to the back, u up, n out
  const tilt = (17 * Math.PI) / 180,
    flare = (19 * Math.PI) / 180,
    U = [0, Math.cos(tilt), -Math.sin(tilt)],
    B0 = [0, -Math.sin(tilt), -Math.cos(tilt)],
    B = [Math.sin(flare), B0[1] * Math.cos(flare), B0[2] * Math.cos(flare)],
    Nn = [Math.cos(flare), -B0[1] * Math.sin(flare), -B0[2] * Math.sin(flare)],
    earAt = [70.5, -16, -2];
  const helix = tube([
    [5, 1, 0.5, 1.8],
    [-1.5, 7, 2.5, 2.2],
    [-3, 17, 3.4, 2.6],
    [2, 28, 4, 2.8],
    [11, 32.5, 4.6, 2.9],
    [20, 29.5, 5, 2.9],
    [26, 20, 5, 2.8],
    [27.5, 8, 4.6, 2.6],
    [25, -4, 4, 2.3],
    [20, -14, 3, 2.3],
    [13, -22, 1.5, 2.8],
  ]);
  const anti = tube([
      [11, -12, 3.4, 2.5],
      [17, -5, 4.2, 2.6],
      [18.5, 5, 4.4, 2.8],
      [15, 15, 3.4, 2.5],
      [9, 24, 2, 1.8],
    ]),
    antiLow = tube([
      [16, 11, 3.8, 2.4],
      [9, 13.5, 3, 2],
      [2, 14.5, 2, 1.6],
    ]);
  const plate = egg([12, 5, 0], [16, 29, 2.2]),
    bowlOut = egg([8, -2, -3], [12, 13, 9]),
    bowl = egg([6.5, -2, 4], [9, 11, 9.5]),
    canal = tube([
      [2, -1, 0, 4],
      [-4, 0, -10, 3],
    ]),
    tragus = egg([-1.8, -2.5, 3.4], [2.3, 5.2, 4], [0, 25, 0]),
    lobe = egg([7.5, -24, 0.5], [8, 8.5, 3.2]),
    root = tube([
      [-3, 24, -2, 4],
      [-3, 5, -4, 6],
      [0, -18, -2, 4],
    ]);
  const ear = (x, y, z) => {
    const dx = (x - earAt[0]) * 1.08,
      dy = (y - earAt[1]) * 1.08,
      dz = (z - earAt[2]) * 1.08,
      b = dx * B[0] + dy * B[1] + dz * B[2],
      u = dx * U[0] + dy * U[1] + dz * U[2],
      n = dx * Nn[0] + dy * Nn[1] + dz * Nn[2];
    let d = smin(plate(b, u, n - 1.5), bowlOut(b, u, n), 4);
    d = smin(d, root(b, u, n), 5);
    d = smin(d, lobe(b, u, n), 5);
    d = smax(d, -bowl(b, u, n), 2);
    d = smin(d, helix(b, u, n), 2);
    d = smin(d, smin(anti(b, u, n), antiLow(b, u, n), 2), 2.5);
    d = smin(d, tragus(b, u, n), 2.5);
    return smax(d, -canal(b, u, n), 1.5) / 1.08;
  };

  const lean = (X, Y, z) => {
    const front = step(40, 100, z),
      x = X - 1.1 * front * bell(Y + 40, 26) + 0.9 * front * bell(Y + 110, 24);
    return [x, Y - 0.014 * X * bell(Y - 10, 30) * front + 0.02 * X * bell(Y + 72, 16) * front, z];
  };
  const straight = (p) => {
    let q = [...p];
    for (let k = 0; k < 6; k++) {
      const l = lean(...q);
      q = q.map((v, i) => v + p[i] - l[i]);
    }
    return q;
  };
  const field = (X, Y, z) => {
    const [x0, y] = lean(X, Y, z),
      x = Math.sqrt(x0 * x0 + 0.3);
    let d = main(x, y, z);
    if (z > 70 && x < 44 && y < -18 && y > -76)
      d +=
        2.5 * bell(seat(x, y, z), 7.5) - 2 * bell(Math.hypot(x / 7.5, (y + 50) / (y > -50 ? 7 : 9)), 1); // deeper beside and under the wings, fuller in the middle where the strip stands on the lip [ruler]
    if (y < -30) {
      d -= 2.7 * bell(strap(x, y, z), 8.5) * step(-46, -84, y);
      d = smin(d, larynx(x, y, z), 10);
    }
    const up = step(-36, -27, y);
    if (z > 62 && x < 44 && y > -62 && y < 26) {
      d = smin(d, edge(x, y, z), 13);
      d = smin(d, smax(ridge(x, y, z), under(x, y, z), 4), mix(5, 14, up));
      if (y < -14 && x < 30) {
        d = smin(d, dome(Math.hypot(x, 2.6), y, z), 12);
        d = smin(d, wing(x, y, z), mix(7, 13, step(3, 15, z - 94 + 1.3 * (y + 44))));
        d = smin(d, columella(x, y, z), 3);
      }
    }
    if (z > 70 && x < 50 && y > -96 && y < -50) d -= (lips(x, y) + corner(x, y)) * step(70, 82, z);
    if (z > 55 && x < 62 && y < 30 && y > -100) d -= drawn(x, y) * step(55, 72, z);
    if (z > 80 && x < 26 && y < -24 && y > -54)
      d = smin(
        smax(d + 0.8 * step(-34, -42, y) * bell(crease(x, y, z), 2.6), -nostril(x, y, z), 1.6),
        sill(x, y, z),
        3,
      );
    const gx = x - ex,
      gy = y - ey,
      gz = z - ez,
      ball = Math.sqrt(gx * gx + gy * gy + gz * gz);
    if (ball < 40 && z > 55) {
      const v = (gy * 13.2) / clamp(ball, 9, 14.5),
        up2 = upperLid(gx),
        lo = lowerLid(gx);
      d = smin(d, fold(x, y, z), 6);
      const pane = Math.sqrt(gx * gx + gy * gy + (gz - PANE.out) ** 2) - PANE.r;
      d = smin(d, smax(smin(ball - 13.8, pane - 1.7, 1.5), 74 - z, 4), mix(5, 2, step(-3, 4, gy)));
      d += lidRelief(gx, v);
      d = smin(d, smax(smin(ball - 13.1, pane - 1.05, 1.5), 76 - z, 3), 0.6); // whatever the crease takes away, a millimetre of lid stays
      const cut = Math.max(v - up2, lo - v, Math.abs(gx) - 15.2),
        e = smax(cut, floor(gx) - z, 0.8);
      d = smax(d, -e, 1);
      d = smax(d, -smin(ball - 12.1, pane - 0.12, 0.6), 0.4);
      d = smin(d, caruncle(x, y, z), 1);
    }
    if (x > 52 && y > -62 && y < 32 && z < 24 && z > -52) d = smin(d, ear(x, y, z), 4);
    return Math.max(d, -190 - y);
  };
  const box = (s, a, b, edge) => ({
    min: [s > 0 ? a[0] : -b[0], a[1], a[2]],
    max: [s > 0 ? b[0] : -a[0], b[1], b[2]],
    edge,
  });
  const earFrame = (x, y, z) => {
    const dx = (x - earAt[0]) * 1.08,
      dy = (y - earAt[1]) * 1.08,
      dz = (z - earAt[2]) * 1.08;
    return [
      dx * B[0] + dy * B[1] + dz * B[2],
      dx * U[0] + dy * U[1] + dz * U[2],
      dx * Nn[0] + dy * Nn[1] + dz * Nn[2],
    ];
  };
  return {
    field,
    main,
    rough,
    PLACES,
    straight,
    lean,
    ear,
    earFrame,
    earOut: Nn,
    floor,
    nasolabial,
    tear,
    lipTop,
    lipLine,
    lipLow,
    upperLid,
    lowerLid,
    lidRelief,
    box: { min: [-102, -192, -112], max: [102, 124, 128] },
    boxes: [
      ...[-1, 1].map((s) => box(s, [14, -14, 66], [49, 13, 95], 0.75)),
      { min: [-31, -84, 82], max: [31, -58.5, 110], edge: 0.9 },
      { min: [-25, -52, 86], max: [25, -26, 121], edge: 1 },
      ...[-1, 1].map((s) => box(s, [60, -54, -44], [92, 26, 10], 1.05)),
    ],
  };
}
