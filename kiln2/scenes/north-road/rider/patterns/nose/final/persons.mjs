// A person is a set of measures. A measure is the distance between two named places; changing it moves those places, and the skin between
// them follows like a stiff sheet. The same table works for any head whose places have these names.

import { step, tube } from './field.mjs';
import { EYE } from './head.mjs';
import { shift } from './moves.mjs';

const AT = {
  // one half, straight axes, mm
  crown: [0, 117, -8],
  foreheadTop: [0, 66, 87],
  forehead: [0, 42, 93.5],
  foreheadSide: [50, 42, 66],
  browMid: [0, 20, 99.6],
  browPeak: [30, 19, 97],
  browEnd: [51.5, 15, 76.5],
  temple: [68, 28, 14],
  wide: [76, 42, -16],
  back: [0, 22, -100],
  backSide: [50, 25, -80],
  nape: [0, -85, -76.5],
  root: [0, 3, 91],
  bridge: [0, -15, 104],
  tip: [0, -36, 120.3],
  base: [0, -48, 101],
  wing: [17.5, -40, 97],
  seat: [22, -44, 91.5],
  eyeIn: [16.5, -1.6, 82],
  eyeOut: [46.5, 0.4, 76],
  lidUp: [31, 6, 87],
  lidLow: [31, -7, 86],
  eyeMid: [31.5, 0, 73],
  eyeBack: [31.5, 0, 61],
  sulcus: [31, 12, 86],
  bag: [31, -14, 85],
  cheekFront: [34, -22, 85],
  cheekBone: [58, -12, 62],
  cheekSide: [70, -14, 15],
  hollow: [46, -50, 72],
  hollowBack: [60, -50, 36],
  fold: [30, -56, 90],
  lipTop: [0, -62, 103.5],
  lipTopSide: [12, -63, 101],
  mouth: [0, -70, 101],
  mouthSide: [14, -70, 98.5],
  corner: [26.5, -70.6, 92],
  lipLow: [0, -79.5, 100.5],
  lipLowSide: [13, -78, 98],
  chinDip: [0, -88, 98],
  chin: [0, -104, 101],
  chinSide: [20, -105, 92.5],
  chinLow: [0, -119, 76],
  underJaw: [20, -113, 45],
  jawFront: [36, -95, 74],
  jawMid: [50, -84, 44],
  jawCorner: [58, -74, 12],
  ear: [70.5, -14, 0],
  earTop: [80, 12, -14],
  earBack: [88, -14, -24],
  earLow: [74, -44, -2],
  throat: [0, -147, 40],
  neckSide: [59, -140, -25],
  neckBack: [0, -140, -87],
  neckLow: [0, -190, 20],
  neckLowSide: [66, -190, -40],
  neckLowBack: [0, -190, -102],
};
/** A pull on one small part: the skin within `reach` of a line goes along, most at the line itself, and nothing beyond stirs. To the side it goes further the further it lies from the middle. */
const pull = (line, [dx, dy, dz], reach) => {
  const off = tube(
      line.map((p) => [...p, 0]),
      { n: 2 },
    ),
    px = line[0][0] || 1;
  return (x, y, z) => {
    const t = (off(Math.abs(x), y, z) / reach) ** 2;
    if (t >= 1) return null;
    const w = (1 - t) ** 2;
    return [(dx * w * x) / px, dy * w, dz * w];
  };
};
const all = (names, v) => Object.fromEntries(names.split(' ').map((n) => [n, v]));
/** name: [what the base head measures in mm, smallest and largest in people, where the places go for each mm more; or a list of pulls]. */
export const MEASURES = {
  headWide: [
    152,
    138,
    168,
    { wide: [0.5, 0, 0], temple: [0.4, 0, 0], foreheadSide: [0.3, 0, 0], backSide: [0.35, 0, 0] },
  ],
  headLong: [199.6, 176, 216, { back: [0, 0, -1], backSide: [0, 0, -0.8], nape: [0, 0, -0.5] }],
  cheekWide: [
    140,
    122,
    156,
    {
      ...all('cheekSide ear earTop earBack earLow', [0.5, 0, 0]),
      cheekBone: [0.4, 0, 0],
      hollowBack: [0.35, 0, 0],
    },
  ],
  jawWide: [
    118,
    94,
    138,
    { jawCorner: [0.5, 0, 0], jawMid: [0.4, 0, 0], jawFront: [0.22, 0, 0], hollowBack: [0.2, 0, 0] },
  ],
  chinLong: [
    34,
    26,
    46,
    {
      ...all('chin chinLow chinSide', [0, -1, 0]),
      jawFront: [0, -0.6, 0],
      underJaw: [0, -0.8, 0],
      jawMid: [0, -0.25, 0],
      chinDip: [0, -0.4, 0],
    },
  ], // mouth line to chin point
  chinWide: [40, 28, 54, { chinSide: [0.5, 0, 0], jawFront: [0.18, 0, 0] }],
  chinOut: [
    0,
    -9,
    9,
    { chin: [0, 0, 1], chinSide: [0, 0, 0.75], chinLow: [0, 0, 0.7], jawFront: [0, 0, 0.35] },
  ],
  noseLong: [
    51,
    42,
    62,
    {
      base: [0, -0.85, 0],
      tip: [0, -1, 0],
      wing: [0, -0.9, 0],
      seat: [0, -0.9, 0],
      bridge: [0, -0.4, 0],
    },
  ], // noseLong to noseHump count between the places above; the skin reaches further
  noseWide: [35, 28, 46, { wing: [0.5, 0, 0], seat: [0.5, 0, 0] }],
  noseOut: [19.3, 14, 27, { tip: [0, 0, 1], bridge: [0, 0, 0.45], wing: [0, 0, 0.3] }],
  noseHump: [0, -4, 5, { bridge: [0, 0, 1] }],
  noseBridge: [
    16.1,
    13.7,
    20.4,
    [
      pull(
        [
          [8.3, -9, 97],
          [8.2, -16, 101.5],
          [8.5, -24, 106],
        ],
        [0.5, 0, 0],
        13,
      ),
    ],
  ], // [ruler] how wide the bridge is half way down, 6 mm behind its ridge
  noseTip: [
    15.4,
    13.4,
    18.5,
    [
      pull(
        [
          [7.6, -38, 114],
          [7.6, -38, 111],
        ],
        [0.5, 0, 0],
        11,
      ),
    ],
  ], // [ruler] how wide the tip is, 3 mm behind its front
  noseUp: [
    21.1,
    12,
    34,
    [
      pull(
        [
          [0, -39, 113],
          [0, -41, 111],
        ],
        [0, 0.21, -0.15],
        16,
      ),
    ],
  ], // [ruler] degrees: how steeply the strip between the nostrils rises from the lip to the tip
  noseWing: [
    14,
    11.9,
    15.6,
    [
      pull(
        [
          [11, -32, 101],
          [16, -33.5, 96],
          [18.5, -37, 93],
        ],
        [0, 0.6, 0],
        8,
      ),
      pull(
        [
          [11, -43.5, 102],
          [15, -46, 97.5],
        ],
        [0, -0.6, 0],
        7,
      ),
    ],
  ], // [ruler] how high a wing is
  mouthWide: [
    53,
    43,
    64,
    { corner: [0.5, 0, 0], mouthSide: [0.25, 0, 0], lipTopSide: [0.2, 0, 0], lipLowSide: [0.2, 0, 0] },
  ],
  lips: [
    17.5,
    9,
    27,
    {
      lipTop: [0, 0.45, 0.1],
      lipTopSide: [0, 0.45, 0.1],
      lipLow: [0, -0.55, 0.14],
      lipLowSide: [0, -0.5, 0.12],
    },
  ],
  eyesApart: [
    63,
    55,
    72,
    {
      ...all('eyeIn eyeOut lidUp lidLow eyeMid eyeBack sulcus bag', [0.5, 0, 0]),
      browPeak: [0.3, 0, 0],
    },
  ],
  eyeOpen: [9, 6, 13, { lidUp: [0, 0.7, 0], lidLow: [0, -0.3, 0], sulcus: [0, 0.5, 0] }],
  brow: [
    0,
    -7,
    5,
    { browMid: [0, 0, 0.8], browPeak: [0, 0, 1], browEnd: [0.3, 0, 0.6], forehead: [0, 0, -0.1] },
  ], // how far the brow stands out
  forehead: [0, -6, 6, { forehead: [0, 0, 0.7], foreheadTop: [0, 0, 1], foreheadSide: [0.3, 0, 0.5] }],
  cheeks: [
    0,
    -7,
    12,
    {
      hollow: [0.65, -0.1, 0.75],
      hollowBack: [0.8, 0, 0.3],
      cheekFront: [0.15, 0, 0.35],
      fold: [0.1, -0.1, 0.45],
      jawFront: [0.35, -0.25, 0.2],
      jawMid: [0.45, -0.2, 0.1],
    },
  ],
  underChin: [0, -4, 26, { underJaw: [0.15, -0.8, 0], throat: [0, 0.1, 0.8], chinLow: [0, -0.35, 0] }],
  neckWide: [
    118,
    88,
    160,
    {
      neckSide: [0.5, 0, 0],
      neckLowSide: [0.5, 0, 0],
      throat: [0, 0, 0.15],
      neckBack: [0, 0, -0.3],
      neckLow: [0, 0, 0.1],
      neckLowBack: [0, 0, -0.3],
    },
  ],
  earLong: [60, 50, 78, { earTop: [0, 0.35, 0], earLow: [0, -0.65, 0] }],
};
/** The move from the base head to this person, and what it was asked for. A measure outside the range seen in people is refused. */
export function personMove(head, measures = {}, size = 1) {
  const pulls = Object.entries(measures).flatMap(([m, want]) =>
    Array.isArray(MEASURES[m]?.[3]) ? MEASURES[m][3].map((f) => [f, want - MEASURES[m][0]]) : [],
  );
  const list = Object.entries(AT).map(([n, p]) => {
    const d = [0, 0, 0];
    for (const [m, want] of Object.entries(measures)) {
      const row = MEASURES[m];
      if (!row)
        throw new Error(`a face has no measure "${m}"; it has ${Object.keys(MEASURES).join(', ')}`);
      const [base, lo, hi, moves] = row;
      if (want < lo || want > hi) throw new Error(`${m} is ${want}; people have ${lo} to ${hi}`);
      if (moves[n])
        moves[n].forEach((v, k) => {
          d[k] += v * (want - base);
        });
    }
    return [...p, ...d];
  });
  const near = (x, y, z) => {
    const l = head.lean(x, y, z),
      q = [x, y, z];
    for (const [f, by] of pulls)
      f(...l)?.forEach((v, k) => {
        q[k] += v * by;
      });
    return q;
  };
  const f = shift(head, list, { wide: true }),
    go = (...p) => f(...near(...p)).map((v) => v * size),
    eyes = [-1, 1].map((s) => {
      const c = head.straight([s * EYE.at[0], EYE.at[1], EYE.at[2]]);
      return [c, go(...c)];
    });
  // the lids lie on a hard ball: near an eye the skin may slide along it but keeps the distance it had
  return (x, y, z) => {
    const q = go(x, y, z);
    for (const [c, to] of eyes) {
      const r = Math.hypot(x - c[0], y - c[1], z - c[2]);
      if (r < 1 || r > 22) continue;
      const d = q.map((v, i) => v - to[i]),
        k = 1 + ((r * size) / (Math.hypot(...d) || 1) - 1) * step(22, 15, r);
      return to.map((v, i) => v + d[i] * k);
    }
    return q;
  };
}
