// The toll road dead. 1.80 m, seen from about 1.5 m. Sections are written
// sole to crown so the surface winds outward. Left means the wearer's left.
export const bind = [
  [0, 0.93, 0],
  [0, 1.17, 0],
  [0, 1.5, 0],
  [0, 1.563, 0.035],
  ...[-1, 1].flatMap((s) => [
    [s * 0.207, 1.412, 0],
    [s * 0.207, 1.101, 0],
    [s * 0.207, 0.836, 0],
  ]),
  ...[-1, 1].flatMap((s) => [
    [s * 0.104, 0.93, 0],
    [s * 0.104, 0.5, 0],
    [s * 0.104, 0.085, 0],
  ]),
];
export function shape(level = 0) {
  const positions = [],
    triangles = [],
    weights = [],
    ink = [],
    normals = [];
  const size = (a, b, c) => [a, b, c][level];
  // A row carries a pivot, a second pivot and the fraction pulled by it.
  // Ink is tile u,v, front-facing coverage, dye group. Negative coverage uses cloth.
  function sections(n, rows, bone, dye, x = 0, missing = 0, sculpt) {
    const start = positions.length / 3;
    rows.forEach(([y, w, d, z = 0, dx = 0, a = bone, b = a, f = 0, t = dye], r) => {
      for (let i = 0; i < n; i++) {
        const angle = (i / n) * 2 * Math.PI,
          S = Math.sin(angle),
          C = Math.cos(angle);
        const p = [x + dx + w * S, y, z + d * C],
          uv = [0.5 + S * 0.44, (y - 0.78) / 0.76, 0, t];
        sculpt?.(p, uv, { C, S, angle, r, i, n });
        positions.push(...p);
        ink.push(...uv);
        if (t === 1 && bone === 0 && p[1] < 0.94) {
          weights.push(0, p[0] > 0 ? 13 : 10, Math.min(0.96, Math.abs(S) * 2.65), missing);
        } else weights.push(a, b, f, missing);
        const j = start + n * r + i,
          k = start + n * r + ((i + 1) % n);
        if (r > 0) triangles.push(j - n, k - n, j, k - n, k, j);
      }
    });
    const top = start + n * (rows.length - 1);
    for (let i = 1; i < n - 1; i++)
      triangles.push(start, start + i + 1, start + i, top, top + i, top + i + 1);
  }
  for (const s of [-1, 1]) {
    const h = s < 0 ? 10 : 13,
      k = h + 1,
      f = k + 1,
      x = s * 0.104;
    // Sole, toe box and ankle. A gathered gaiter overlaps the patched hose.
    sections(
      size(8, 8, 5),
      [
        [0, 0.057, 0.135, 0.058],
        ...(level === 2 ? [] : [[0.023, 0.064, 0.142, 0.058]]),
        [0.071, 0.061, 0.132, 0.052],
        [0.117, 0.052, 0.072, 0.002],
        ...(level ? [] : [[0.151, 0.049, 0.06, 0, 0, f, k, 0.55]]),
        [0.193, 0.061, 0.058, 0, 0, k],
      ],
      f,
      3,
      x,
      0,
      (p, u, { C, r }) => {
        p[0] += s * C * 0.012;
        if (r <= 2) u[3] = 3.4;
      },
    );
    sections(
      size(7, 6, 4),
      [
        [0.126, 0.045, 0.052, 0, 0, k, f, 0.24],
        [0.19, 0.052, 0.061],
        ...(level === 2
          ? []
          : [
              [0.214, 0.066, 0.07, -0.006],
              [0.25, 0.062, 0.07, -0.008],
            ]),
        [0.333, 0.068, 0.082, -0.014],
        ...(level === 2
          ? []
          : [
              [0.366, 0.073, 0.083, -0.008],
              [0.379, 0.071, 0.078, -0.007, 0, k, k, 0, 2],
            ]),
        [0.46, 0.059, 0.066, 0.004, 0, k, h, 0.11, 2],
        [0.5, 0.063, 0.074, 0.011, 0, k, h, 0.5, 2],
        [0.565, 0.079, 0.082, 0, 0, h, k, 0.08, 2],
        ...(level ? [] : []),
        [0.751, 0.093, 0.102, 0, 0, h, h, 0, 2],
        [0.88, 0.096, 0.108, 0, 0, h, 0, 0.25, 2],
        [0.96, 0.079, 0.072, 0, 0, 0, 0, 0, 2],
      ],
      k,
      3,
      x,
    );
  }
  // Tattered hem and twisted wool, gathered tightly under a girdle.
  sections(
    size(16, 12, 7),
    [
      [0.813, 0.224, 0.157],
      [0.883, 0.212, 0.151, -0.005],
      ...(level === 2
        ? []
        : [
            [0.947, 0.204, 0.136, -0.005],
            [1.023, 0.181, 0.125],
          ]),
      [1.06, 0.156, 0.113],
      [1.119, 0.157, 0.109],
      ...(level ? [] : [[1.138, 0.178, 0.126]]),
      [1.213, 0.17, 0.118, 0, 0, 1, 0, 0.21],
      [1.332, 0.208, 0.139, 0.005, 0, 1],
      [1.409, 0.233, 0.13, 0, 0, 1],
      [1.456, 0.209, 0.1, 0, 0, 1],
      [1.505, 0.087, 0.082, 0, 0, 1, 2, 0.2],
    ],
    0,
    1,
    0,
    0,
    (p, u, { S, C, i, r, angle }) => {
      const ripple = Math.sin(7 * angle + 3 * p[1]) * 0.009 + Math.cos(5 * angle) * 0.006;
      p[2] += ripple * C;
      p[0] += ripple * S;
      if (!r) p[1] -= (0.023 * ((i * 13) % 11)) / 11;
      u[0] = 0.5 + S * 0.49;
      u[2] = -Math.max(0, Math.min(1, C * 3 - 0.73));
      u[1] = Math.min(0.985, Math.max(0.014, (p[1] - 0.726) / 0.79));
    },
  );
  if (level < 2) {
    sections(
      size(12, 9),
      [
        [1.056, 0.166, 0.129],
        [1.117, 0.166, 0.129],
      ],
      0,
      3,
    );
    if (!level)
      sections(
        6,
        [
          [1.059, 0.043, 0.012, 0.126],
          [1.112, 0.043, 0.012, 0.127],
        ],
        0,
        5,
        0.018,
      );
  }
  // Neck inclines forward, under a soft collar.
  sections(
    size(8, 7, 4),
    [
      [1.45, 0.077, 0.078, 0, 0, 1, 2, 0.3],
      [1.524, 0.057, 0.063, 0.008],
      [1.624, 0.054, 0.064, 0.023, 0, 2, 3, 0.64],
    ],
    2,
    0,
  );
  for (const s of [-1, 1]) {
    const a = s < 0 ? 4 : 7,
      e = a + 1,
      w = a + 2,
      x = 0.207 * s;
    sections(
      size(7, 6, 4),
      [
        [1.105, 0.066, 0.069, 0, 0, a, e, 0.49],
        [1.145, 0.079, 0.074, 0, 0, a, e, 0.14],
        ...(level === 2 ? [] : [[1.249, 0.081, 0.083]]),
        [1.344, 0.078, 0.083],
        [1.404, 0.09, 0.094, 0, 0, a, 1, 0.22],
        [1.462, 0.065, 0.069, 0, -s * 0.008, a, 1, 0.45],
        [1.477, 0.028, 0.025, 0, -s * 0.03, a, 1, 0.71],
      ],
      a,
      1,
      x,
      0,
      (p, _u, { i, r }) => {
        if (!r) p[1] -= 0.009 * (i % 4);
      },
    );
    // The forearm, wrist and palm share complete rings.
    sections(
      size(8, 6, 4),
      [
        [level ? 0.666 : 0.735, 0.016, 0.04, 0, -s * 0.004, w],
        ...(level
          ? []
          : [
              [0.744, 0.019, 0.044, 0, -s * 0.003, w],
              [0.768, 0.022, 0.046, 0, 0, w],
            ]),
        [0.791, 0.023, 0.043, 0, 0, w],
        [0.818, 0.02, 0.032, 0, 0, w, e, 0.12],
        [0.842, 0.024, 0.031, 0, 0, w, e, 0.5],
        [0.875, 0.031, 0.04],
        ...(level ? [] : [[0.957, 0.043, 0.05]]),
        [1.038, 0.054, 0.058],
        [1.09, 0.042, 0.045, 0, 0, e, a, 0.33],
        [1.139, 0.037, 0.038, 0, 0, e, a, 0.85],
      ],
      e,
      0,
      x,
      s,
    );
    // A bent digit has an arc of knuckles and a rounded pad at the tip.
    // The section is normal to the centreline at every bend, including the last.
    function digit(rows, radius) {
      const n = level ? 5 : 6;
      sections(
        n,
        rows.map(([y, z, bend, scale]) => [y, radius * scale, radius * scale, z, -s * bend]),
        w,
        0.08,
        x,
        s,
        (p, _u, { r, S }) => {
          const [y, _z, bend, scale] = rows[r];
          const before = rows[Math.max(0, r - 1)],
            after = rows[Math.min(rows.length - 1, r + 1)];
          const a = Math.atan2(s * (before[2] - after[2]), after[0] - before[0]);
          p[0] = x - s * bend + S * radius * scale * Math.cos(a);
          p[1] = y - S * radius * scale * Math.sin(a);
        },
      );
    }
    if (!level)
      for (let j = 0; j < 4; j++) {
        const z = (j - 1.5) * 0.021,
          L = [0.057, 0.067, 0.075, 0.071][j],
          curl = [0.043, 0.041, 0.036, 0.03][j];
        const tip = 0.736 - L;
        digit(
          [
            [tip, z * 1.09, curl, 0.46],
            [tip + 0.0029, z * 1.09, curl - 0.005, 0.82],
            [tip + 0.018, z * 1.1, curl - 0.02, 0.98],
            [0.713, z * 1.09, 0.009, 1.04],
            [0.733, z, 0.004, 1.08],
            [0.749, z * 0.96, 0.002, 1.04],
          ],
          j === 0 ? 0.0084 : 0.0096,
        );
      }
    if (level < 2)
      digit(
        [
          [0.732, 0.056, 0.046, 0.47],
          [0.736, 0.057, 0.041, 0.87],
          [0.745, 0.058, 0.034, 0.96],
          [0.776, 0.042, 0.016, 1.26],
          [0.789, 0.029, 0.013, 1.18],
        ],
        0.012,
      );
  }
  // Narrow jaw, orbital hollows, brow, cheekbones, nose and occiput.
  const rows = [
    [1.546, 0.034, 0.056, 0.075],
    [1.574, 0.062, 0.081, 0.057],
    [1.602, 0.068, 0.09, 0.04],
    [1.621, 0.071, 0.095, 0.039],
    [1.633, 0.075, 0.098, 0.036],
    [1.656, 0.084, 0.103, 0.032],
    [1.678, 0.084, 0.109, 0.027],
    [1.695, 0.083, 0.114, 0.026],
    [1.732, 0.087, 0.107, 0.025],
    [1.766, 0.077, 0.091, 0.021],
    [1.79, 0.053, 0.062, 0.023],
    [1.798, 0.025, 0.027, 0.024],
  ];
  sections(
    size(20, 12, 7),
    rows.filter(
      (_, i) =>
        level === 0 || [0, 2, 4, 6, 8, 10].includes(i) || (level === 1 && [1, 7, 9, 11].includes(i)),
    ),
    3,
    0,
    0,
    0,
    (p, u, { C, S }) => {
      const y = p[1],
        a = Math.asin(S);
      if (C > 0) {
        p[2] += Math.exp(-((a / 0.238) ** 2)) * Math.exp(-(((y - 1.638) / 0.039) ** 2)) * 0.027;
        if (y === 1.678) p[2] -= 0.013 * Math.sin(Math.PI * S) ** 2;
        if (y >= 1.602 && y < 1.679) p[2] += 0.007 * Math.sin(Math.PI * S) ** 2;
      }
      u[0] = 0.5 + a * 0.235;
      u[1] = (y - 1.54) / 0.268;
      u[2] = Math.max(0, Math.min(1, (C + 0.12) * 1.78));
    },
  );
  if (level < 2)
    for (const s of [-1, 1])
      sections(
        5,
        [
          [1.613, 0.007, 0.012],
          [1.651, 0.016, 0.022],
          [1.678, 0.011, 0.016],
        ],
        3,
        0.18,
        s * 0.084,
        0,
        (p) => (p[2] += 0.027),
      );
  // Grow hair around the temples, down past the nape. Group 4 can vanish by look.
  sections(
    size(14, 10, 7),
    [
      [1.686, 0.09, 0.111, 0.019],
      [1.723, 0.095, 0.117, 0.024],
      [1.752, 0.092, 0.114, 0.022],
      [1.785, 0.074, 0.085, 0.02],
      [1.808, 0.036, 0.048, 0.024],
    ],
    3,
    4,
    0,
    2,
    (p, u, { C, S, r, i }) => {
      const f = Math.min(1, Math.max(0, C + 0.06) * 1.42);
      u[0] = i * 0.143;
      u[1] = 0.04 + r * 0.23;
      u[2] = 0;
      if (r < 3) {
        p[1] +=
          0.003 * Math.sin(i * 2.3) +
          ([-0.061, -0.032, -0.018][r] + [0.111, 0.058, 0.036][r] * f) -
          0.003 * (i % 3);
        p[0] += 0.003 * S * Math.sin(i * 17);
        p[2] += 0.001 * f;
      }
    },
  );
  if (level === 0)
    sections(
      7,
      [
        [1.627, 0.025, 0.021, -0.089],
        [1.665, 0.058, 0.045, -0.118],
        [1.71, 0.06, 0.048, -0.118],
        [1.739, 0.031, 0.028, -0.1],
      ],
      3,
      4,
      0,
      3,
    );
  for (let j = 0; j < positions.length; j++) normals.push(0);
  for (let j = 0; j < triangles.length; j += 3) {
    const [a, b, c] = triangles.slice(j, j + 3).map((i) => 3 * i);
    for (let i = 0; i < 3; i++) {
      const v = (i + 1) % 3,
        w = (i + 2) % 3;
      const t =
        (positions[b + v] - positions[a + v]) * (positions[c + w] - positions[a + w]) -
        (positions[c + v] - positions[a + v]) * (positions[b + w] - positions[a + w]);
      for (const k of [a, b, c]) normals[k + i] += t;
    }
  }
  for (let j = 0; j < normals.length; j += 3) {
    const len = Math.hypot(...normals.slice(j, j + 3));
    for (let i = 0; i < 3; i++) normals[j + i] /= len;
  }
  return { positions, normals, triangles, weights, ink };
}
