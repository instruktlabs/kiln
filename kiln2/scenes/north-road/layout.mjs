export const roads = [
  [
    [-5, -76],
    [-9, -47],
    [-2, -25],
    [1, -12],
    [0, 0],
    [0, 8],
    [1, 15],
    [0, 23],
    [0, 36],
  ],
  [
    [-2, -25],
    [6, -20],
    [14, -12],
    [17, -2],
    [14, 6],
    [8, 12],
    [1, 15],
  ],
  [
    [0, 8],
    [-11, 11],
    [-21, 9],
    [-31, 5],
    [-40, 13],
    [-43, 30],
    [-44, 47],
    [-50, 65],
    [-63, 80],
  ],
];
export const pools = [
  [8.35, 2, 6.2, 11.8, -0.09],
  [-13, 18.6, 11.9, 7.2, 0.15],
  [27, 11, 11.5, 10.4, -0.49],
  [-27, -5, 15.8, 12.9, 0.35],
  [7.25, -14, 6.2, 8, 0.35],
  [-18, -28, 13.4, 9.1, -0.26],
  [46, 42, 9.2, 23.5, -0.12],
  [-54, 32, 11, 20, 0.23],
];
export const groups = [
  [17, 18],
  [-19, 20],
];
export function inMoat(x, z) {
  return Math.abs(x) < 34 && z > 26 && z < 108 && !(Math.abs(x) <= 24 && z >= 36 && z <= 98);
}
export function pathDistance(x, z) {
  let best = Infinity;
  for (const [r, road] of roads.entries())
    for (let i = 1; i < road.length; i++) {
      const [a, b] = road[i - 1],
        u = road[i][0] - a,
        v = road[i][1] - b;
      const w = Math.max(0, Math.min(1, ((x - a) * u + (z - b) * v) / (u * u + v * v)));
      best = Math.min(best, Math.hypot(x - a - w * u, z - b - w * v) - (r === 0 ? 2.4 : 1.32));
    }
  return best;
}
export function wet(x, z) {
  let value = 0;
  for (const [a, b, w, h, rot] of pools) {
    const u = x - a,
      v = z - b,
      c = Math.cos(rot),
      s = Math.sin(rot);
    value = Math.max(value, 1 - Math.hypot((c * u + s * v) / w, (c * v - s * u) / h));
  }
  return value;
}
export function groves() {
  let seed = 81;
  const next = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    },
    out = [];
  for (let i = 0; i < 15000 && out.length < 155; i++) {
    const x = next() * 154 - 77,
      z = next() * 174 - 65;
    if (
      (Math.abs(x) < 37 && z > 22 && z < 112) ||
      (Math.abs(x) < 8 && z >= -16) ||
      pathDistance(x, z) < 2.6 ||
      wet(x, z) > 0 ||
      out.some(([a, b]) => (a - x) ** 2 + (b - z) ** 2 < 78)
    )
      continue;
    out.push([x, z, 0.7 + next() * 0.46, next() * Math.PI * 2]);
  }
  return out;
}

const smooth = (t) => {
  const v = Math.max(0, Math.min(1, t));
  return v * v * (3 - 2 * v);
};
export function surface(x, z) {
  if ((Math.abs(x) <= 24 && z >= 36 && z <= 98) || (Math.abs(x) < 3 && z > 25 && z < 36)) return 'trail';
  return pathDistance(x, z) < 0 ? 'trail' : wet(x, z) > 0.03 ? 'mud' : 'grass';
}
export function elevation(x, z, d, m) {
  if (inMoat(x, z)) return -2;
  const bank = smooth((Math.max(Math.abs(x) - 34, 26 - z, z - 108) - 3) / 10);
  if (!bank) return 0;
  // Roads sit on compacted earth. The rise away from their verge is bounded
  // by distance, as is the ramp from the moat's outer towpath.
  const fade = smooth(d / (7.6 + 2.6 * smooth((Math.abs(x) - 33) / 24)));
  const broad =
    0.68 +
    0.62 * Math.sin(0.166 * x + 0.11 * z) +
    0.51 * Math.sin(0.216 * z - 0.093 * x) +
    0.43 * Math.cos(0.238 * x - 0.107 * z);
  const furrow = 0.053 * Math.sin(0.92 * x + 0.48 * z) + 0.026 * Math.sin(1.3 * z - 0.88 * x);
  const fringe = smooth((Math.hypot(x, z * 0.62) - 34) / 55);
  const outer = fringe * (2.1 + 1.3 * Math.sin(0.095 * z + 0.08 * x) + 1.25 * Math.cos(0.134 * x));
  const cover = Math.max(0, 1 - smooth(m / (0.76 + 0.22 * fringe)));
  const rise = (broad + outer) * fade + furrow * smooth(d / 2.4);
  const shoulder = 1.58 * Math.tanh(rise / 1.58);
  const bankRise = 1.22 * Math.tanh(shoulder / 1.22) + 0.71 * fringe * fade;
  const crest = 0.56 * Math.sin(x * 0.36 - z * 0.19) * Math.sin(0.21 * z - 0.19 * x) * smooth(d / 4.8);
  return bank * ((bankRise + crest) * cover - 0.24 * smooth(m * 1.75) * smooth(d / 1.8));
}
export const height = (x, z) => elevation(x, z, pathDistance(x, z), wet(x, z));
