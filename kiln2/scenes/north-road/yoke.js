import * as T from 'three';

// Tailor the first handspan of the cloak over the mail and the rounded plates.
// One half from the nape to the spine. Distances in mm in the chest frame.
// Turn behind the shoulder caps before flaring toward the hem. The arms
// need the outside of both caps to rotate during an overhead cut.
const profiles = [
  [
    [84, 56, -32],
    [82, 58, -42],
    [78, 60, -49],
    [70, 59, -64],
    [56, 58, -80],
    [28, 55, -94],
    [0, 54, -98],
  ],
  [
    [98, 52, -54],
    [95, 51, -64],
    [88, 47, -73],
    [80, 43, -82],
    [64, 34, -101],
    [34, 23, -120],
    [0, 16, -129],
  ],
  [
    [121, 35, -74],
    [115, 32, -81],
    [108, 25, -83],
    [96, 9, -107],
    [71, -17, -141],
    [38, -38, -151],
    [0, -46, -155],
  ],
  [
    [147, 15, -85],
    [140, 2, -109],
    [124, -19, -131],
    [105, -48, -154],
    [74, -80, -168],
    [39, -101, -177],
    [0, -108, -180],
  ],
  [
    [195, -49, -165],
    [176, -66, -176],
    [147, -93, -186],
    [114, -121, -196],
    [78, -142, -205],
    [40, -153, -211],
    [0, -157, -213],
  ],
].map((row) => new T.CatmullRomCurve3(row.map((x) => new T.Vector3(...x).multiplyScalar(0.001))));
const smooth = T.MathUtils.smoothstep;
export function tailor(body, cloak, map, nx) {
  const get = (n) => body.getObjectByName(n),
    neck = get('neck'),
    chest = get('chest');
  const basis = new T.Group(),
    inv = new T.Matrix4(),
    tmp = new T.Vector3();
  body.add(basis);
  basis.matrixAutoUpdate = false;
  basis.name = 'Mantle fastenings';
  // Brooches and cord already follow the chest in the exported rig.
  const pts = [],
    attr = cloak.original.geometry.attributes.position;
  const means = new Map();
  for (const [i, k] of map.entries()) {
    if (k >= nx * 23) continue;
    if (!means.has(k)) means.set(k, { v: new T.Vector3(), n: 0 });
    const a = means.get(k);
    a.v.add(tmp.fromBufferAttribute(attr, i));
    a.n++;
  }
  for (const a of means.values()) a.v.divideScalar(a.n);
  for (const [i, k] of map.entries()) {
    const row = Math.floor(k / nx);
    if (row >= 23) continue;
    const u = ((k % nx) * 2) / (nx - 1) - 1,
      f = 1 - Math.abs(u);
    const j = Math.min(3, Math.floor(row / 3.5)),
      t = row / 3.5 - j;
    const p = profiles[j].getPoint(f).lerp(profiles[j + 1].getPoint(f), t);
    if (u > 0) p.x = -p.x;
    // Ease fabric down the back of each shoulder.
    const shoulder = smooth(Math.abs(p.x), 0.105, 0.2);
    p.x += Math.sign(p.x) * 0.028 * smooth(Math.abs(p.x), 0.17, 0.27);
    p.y += 0.014 * smooth(Math.abs(p.x), 0.09, 0.135) * (1 - smooth(row, 10, 17));
    p.z -= 0.034 * shoulder * smooth(row, 6, 15);
    const fold = 0.0045 * Math.sin(29 * u + 0.17 * row) * smooth(row, 0, 5);
    p.y += fold * (1 - f);
    p.z -= fold * f;
    p.add(tmp.fromBufferAttribute(attr, i).sub(means.get(k).v).clampLength(0, 0.004));
    pts.push(3 * i, p.x, p.y, p.z, 1 - smooth(row, 10, 23));
  }
  const table = new Float64Array(pts);
  return function fit(out) {
    inv.copy(body.matrixWorld).invert();
    basis.matrix
      .copy(chest.matrixWorld)
      .setPosition(tmp.setFromMatrixPosition(neck.matrixWorld))
      .premultiply(inv);
    basis.updateMatrixWorld(true);
    const m = basis.matrix.elements;
    for (let j = 0; j < table.length; j += 5) {
      const i = table[j],
        x = table[j + 1],
        y = table[j + 2],
        z = table[j + 3],
        w = table[j + 4];
      for (let k = 0; k < 3; k++)
        out[i + k] += w * (x * m[k] + y * m[4 + k] + z * m[8 + k] + m[12 + k] - out[i + k]);
      const h = out[i + 1];
      // Resolve contact along the chest's up and back directions near each shoulder.
      const d = out[i] - m[12],
        e = h - m[13],
        f = out[i + 2] - m[14];
      const sx = d * m[0] + e * m[1] + f * m[2],
        sy = d * m[4] + e * m[5] + f * m[6],
        sz = d * m[8] + e * m[9] + f * m[10];
      const r = Math.abs(sx) - 0.19,
        t = sy + 0.078,
        u = sz + 0.013;
      const length = Math.hypot(r, t, u);
      if (length < 0.132 && length > 0.0001) {
        const push = (0.132 / length - 1) * smooth(Math.abs(sx), 0.098, 0.148);
        for (let k = 0; k < 3; k++)
          out[i + k] += push * (Math.sign(sx) * r * m[k] + t * m[4 + k] + u * m[8 + k]);
      }
    }
  };
}

// Cut the back on the grain. The posed mesh contains a swept-up corner.
// Measure springs on this pattern instead of baking an arm pose into their rest lengths.
export function panel(x, v) {
  const u = 1 - 2 * x,
    a = Math.abs(u);
  const row = v * 76;
  const t = Math.max(0, (row - 14) / 62);
  const j = Math.min(3, Math.floor(row / 3.5)),
    f = 1 - a;
  const p = profiles[j].getPoint(f).lerp(profiles[j + 1].getPoint(f), Math.min(1, row / 3.5 - j));
  p.x = Math.sign(u) * (p.x + 0.028 * smooth(p.x, 0.17, 0.27));
  p.z -= 0.034 * smooth(Math.abs(p.x), 0.105, 0.2) * smooth(row, 6, 15);
  const drop = smooth(t, 0, 0.22);
  const fullness =
    0.023 * Math.sin(17 * u + 0.7 + t * 1.3) +
    0.014 * Math.sin(27 * u - 0.4 - t) +
    0.007 * Math.sin(37 * u + 0.4 * t);
  p.x = T.MathUtils.lerp(p.x, u * (0.335 + 0.133 * t + 0.014 * Math.cos(6 * t)), drop);
  p.y =
    T.MathUtils.lerp(p.y, -0.155, a * drop) -
    1.073 * t +
    0.036 * a * a * t +
    0.008 * Math.cos(16 * u) * t;
  p.z = T.MathUtils.lerp(p.z, -0.296 - 0.085 * t + 0.047 * a * a + fullness * (0.55 + 0.65 * t), drop);
  return p;
}
export function fall(coarse) {
  return (out, neck, hips) => {
    for (const { rest, v, i } of coarse) {
      const h = smooth(v, 0.2, 0.62);
      out[3 * i] = rest.x + neck.x + (hips.x - neck.x) * h;
      out[3 * i + 1] = rest.y + neck.y;
      out[3 * i + 2] = rest.z + neck.z + (hips.z - neck.z) * h;
    }
  };
}
