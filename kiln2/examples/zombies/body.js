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
  /** @type {number[]} */
  const positions = [];
  /** @type {number[]} */
  const triangles = [];
  /** @type {number[]} */
  const weights = [];
  /** @type {number[]} */
  const ink = [];
  /** @type {number[]} */
  const normals = [];
  /** @param {number} a @param {number} b @param {number} c */
  const size = (a, b, c) => [a, b, c][level];
  // A row carries a pivot, a second pivot and the fraction pulled by it.
  // Ink is tile u,v, front-facing coverage, dye group. Negative coverage uses cloth.
  /** @typedef {{start:number,n:number,top:number}} Course */
  /** @param {number} n @param {number[][]} rows @param {number} bone @param {number} dye @param {(p:number[],uv:number[],sample:{C:number,S:number,angle:number,r:number,i:number,n:number})=>void} [sculpt] */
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
    return { start, n, top };
  }
  /** @type {Course[]} */
  const legs = [];
  for (const s of [-1, 1]) {
    const h = s < 0 ? 10 : 13,
      k = h + 1,
      f = k + 1,
      x = s * 0.104;
    // Sole, toe box and ankle. A gathered gaiter overlaps the patched hose.
    const boot = sections(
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
    const calf = sections(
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
        [0.665, 0.084, 0.09, 0, 0, h, h, 0, 2],
      ],
      k,
      3,
      x,
    );
    if (level < 2) fitBoot(s, boot, calf, h, k, f);
    // Two smaller rings leave four vertices for the change from three
    // closed pieces to a single branched surface at the same triangle count.
    const thigh = sections(
      calf.n - 1,
      [
        [0.723, 0.087, 0.094],
        [0.785, 0.084, 0.091],
      ],
      h,
      2,
      x,
    );
    open(calf.top, calf.n);
    open(thigh.start, thigh.n);
    open(thigh.top, thigh.n);
    bridge(calf.top, calf.n, thigh.start, thigh.n);
    legs.push(thigh);
  }
  /** @param {number} start @param {number} n */
  function open(start, n) {
    for (let i = triangles.length - 3; i >= 0; i -= 3) {
      if (triangles[i] < start || triangles[i] >= start + n) continue;
      if (triangles.slice(i, i + 3).every((v) => v >= start && v < start + n)) triangles.splice(i, 3);
    }
  }
  // Take out the overlapping ankle caps, fit the two rims to a shared course,
  // and spend the recovered rows at the kneecap and back of the knee.
  /** @param {number} s @param {number} h @param {number} k @param {number} f @param {Course} boot @param {Course} calf */
  function fitBoot(s, boot, calf, h, k, f) {
    const x = s * 0.104;
    for (let j = triangles.length - 3; j >= 0; j -= 3) {
      const tri = triangles.slice(j, j + 3);
      if (
        tri.every((u) => u >= boot.top - 8 && u < calf.start) ||
        tri.every((u) => u >= calf.start && u < calf.start + calf.n)
      )
        triangles.splice(j, 3);
    }
    /** @param {number} i @param {number} t @param {number} y @param {number} w @param {number} d @param {number} z @param {number} a @param {number} b @param {number} weight @param {number} dye */
    const place = (i, t, y, w, d, z, a, b, weight, dye) => {
      positions.splice(i * 3, 3, x + w * Math.sin(t), y, z + d * Math.cos(t));
      weights.splice(i * 4, 4, a, b, weight, 0);
      ink[i * 4 + 3] = dye;
    };
    for (let i = 0; i < 6; i++)
      place(boot.top + i, (i * Math.PI) / 3, 0.175, 0.055, 0.061, -0.003, k, f, 0.06, 3);
    /** @type {[number,number,number,number,number,number,number,number][]} */
    const rows = [
      [0.229, 0.062, 0.065, -0.008, k, k, 0, 3],
      [0.295, 0.069, 0.076, -0.013, k, k, 0, 3],
      [0.345, 0.074, 0.08, -0.01, k, k, 0, 3],
      [0.359, 0.073, 0.079, -0.008, k, k, 0, 2],
      [0.396, 0.064, 0.07, -0.004, k, h, 0.014, 2],
      [0.447, 0.059, 0.065, 0.001, k, h, 0.09, 2],
      [0.479, 0.062, 0.071, 0.006, k, h, 0.303, 2],
      [0.512, 0.066, 0.074, 0.008, k, h, 0.603, 2],
      [0.547, 0.071, 0.079, 0.005, h, k, 0.164, 2],
      [0.602, 0.081, 0.084, 0.002, h, k, 0.023, 2],
    ];
    for (const [r, row] of rows.entries())
      for (let i = 0; i < calf.n; i++)
        place(calf.start + calf.n * r + i, (i * Math.PI * 2) / calf.n, ...row);
    bridge(boot.top - 8, 8, boot.top, 6);
    bridge(boot.top, 6, calf.start, calf.n);
  }
  /** @param {number} a @param {number} n @param {number} b @param {number} m */
  function bridge(a, n, b, m) {
    let i = 0,
      j = 0;
    while (i < n || j < m) {
      const low = a + (i % n),
        up = b + (j % m);
      if ((i + 0.5) * m < (j + 0.5) * n) {
        triangles.push(low, a + ((i + 1) % n), up);
        i++;
      } else {
        triangles.push(low, b + ((j + 1) % m), up);
        j++;
      }
    }
  }
  // Tattered hem and twisted wool, gathered tightly under a girdle.
  const tunic = sections(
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
  // Split the underside at the centre line. Each leg shares its outer
  // perimeter with the hem and the centre edge with the opposite leg.
  const { start, n } = tunic;
  open(start, n);
  const back = Math.floor(n / 2);
  for (let i = 0; i < n; i++) {
    const j = start + i;
    const angle = i <= back ? (Math.PI * i) / back : Math.PI + (Math.PI * (i - back)) / (n - back);
    const side = Math.sin(angle);
    if (level === 2) {
      positions[j * 3] = 0.224 * side;
      positions[j * 3 + 2] = 0.157 * Math.cos(angle);
    }
    if (i === 0 || i === back) {
      positions[j * 3] = 0;
      weights.splice(j * 4, 4, 10, 13, 0.5, 0);
    } else weights[j * 4 + 2] = 1;
  }
  for (const [leg, thigh] of legs.entries()) {
    const x = leg ? 0.104 : -0.104;
    const rim = [];
    for (let i = 0; i <= n; i++) {
      if (leg ? i > back : i < back) continue;
      rim.push(start + (i % n));
    }
    // Match rim edges in polar order about this leg. Start nearest
    // the front vertex of the thigh, including a small negative angle.
    const turn = Math.PI * 2;
    const angle = (/** @type {number} */ id) =>
      (Math.atan2(positions[id * 3] - x, positions[id * 3 + 2]) + turn) % turn;
    rim.sort((a, b) => angle(a) - angle(b));
    let i = 0,
      j = 0;
    const step = turn / thigh.n;
    const directions = rim.map(angle);
    if (turn - directions[directions.length - 1] < directions[0]) {
      rim.unshift(/** @type {number} */ (rim.pop()));
      directions.unshift(/** @type {number} */ (directions.pop()) - turn);
    }
    while (i < thigh.n || j < rim.length) {
      const a = thigh.top + (i % thigh.n);
      const b = rim[j % rim.length];
      const mid = (directions[j] + (directions[j + 1] ?? directions[0] + turn)) * 0.5;
      if (j === rim.length || (i < thigh.n && (i + 0.5) * step < mid)) {
        triangles.push(a, thigh.top + (++i % thigh.n), b);
      } else triangles.push(a, rim[++j % rim.length], b);
    }
  }
  if (level < 2) {
    sections(
      size(12, 9, 9),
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
    const sleeve = sections(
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
    if (level < 2) attachSleeve(s, a, e, sleeve);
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
    /** @param {number[][]} rows @param {number} radius */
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
          const [y, , bend, scale] = rows[r];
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

  // Remove six side panels and the sleeve lid. A 10-point armhole and the
  // last sleeve ring take exactly the same triangle budget together.
  /** @param {number} s @param {number} a @param {number} e @param {Course} sleeve */
  function attachSleeve(s, a, e, sleeve) {
    const centre = tunic.top - 4 * tunic.n + ((s === 1 ? 1 : 3) * tunic.n) / 4;
    /** @param {number} r @param {number} u */
    const idx = (r, u) => centre + tunic.n * r + s * u;
    const rim = [
      idx(2, -1),
      idx(3, -1),
      idx(3, 0),
      idx(3, 1),
      idx(2, 1),
      idx(1, 1),
      idx(0, 1),
      idx(0, 0),
      idx(0, -1),
      idx(1, -1),
    ];
    const hole = new Set([...rim, idx(2, 0), idx(1, 0)]);
    for (let j = triangles.length - 3; j >= 0; j -= 3) {
      const tri = triangles.slice(j, j + 3);
      if (
        tri.every((k) => hole.has(k)) ||
        tri.every((k) => k >= sleeve.top && k < sleeve.top + sleeve.n)
      )
        triangles.splice(j, 3);
    }
    const start = Math.PI * 0.1;
    for (let j = 0; j < 10; j++) {
      const k = rim[j],
        t = start + (Math.PI * j) / 5,
        S = Math.sin(t),
        C = Math.cos(t);
      positions.splice(k * 3, 3, s * (0.159 + 0.007 * S - 0.009 * C * C), 1.386 + 0.097 * S, 0.098 * C);
      weights.splice(k * 4, 4, 1, a, 0.215 - 0.09 * S, 0);
      ink[k * 4 + 2] = -0.18 * Math.max(C, 0);
    }
    const rows = [
      // centre y, ellipse radii, inclination, weight and outward drift
      [1.087, 0.058, 0.061, 0.004, 0.57, 0],
      [1.117, 0.066, 0.066, 0.005, 0.37, 0],
      [1.174, 0.065, 0.07, 0.004, 0.096, 0.003],
      [1.234, 0.071, 0.075, 0.005, 0.007, 0.006],
      [1.297, 0.074, 0.082, 0.031, 0.044, 0.011],
      [1.348, 0.07, 0.091, 0.066, 0.185, 0.013],
      [1.381, 0.035, 0.103, 0.091, 0.435, 0.004],
    ];
    for (let r = 0; r < rows.length; r++)
      for (let i = 0; i < sleeve.n; i++) {
        const k = sleeve.start + r * sleeve.n + i,
          t = start + (s * i * 2 * Math.PI) / sleeve.n;
        const S = Math.sin(t),
          C = Math.cos(t);
        const [y, wx, wz, tilt, f, d] = rows[r];
        const edge = r === 0 ? 0.0035 * Math.sin(t * 3) : 0;
        positions.splice(3 * k, 3, s * (0.207 + d + wx * S), y + tilt * S + edge, wz * C);
        weights.splice(k * 4, 4, a, r < 4 ? e : 1, f, 0);
      }
    // Triangulate the annulus in increasing polar angle on both loops.
    let j = 0,
      i = 0;
    while (j < 10 || i < sleeve.n) {
      const h = rim[(10 + ((s * j) % 10)) % 10],
        n = sleeve.top + (i % sleeve.n);
      if ((i + 0.5) * 10 < (j + 0.5) * sleeve.n) {
        triangles.push(n, sleeve.top + ((i + 1) % sleeve.n), h);
        i++;
      } else {
        triangles.push(n, rim[(10 + ((s * (j + 1)) % 10)) % 10], h);
        j++;
      }
    }
  }
  if (level < 2) {
    // Discard the old side vertices on each armhole and ankle.
    const used = new Set(triangles),
      map = [];
    let next = 0;
    for (let i = 0; i < positions.length / 3; i++)
      if (used.has(i)) {
        map[i] = next;
        for (const { array, width } of [
          { array: positions, width: 3 },
          { array: weights, width: 4 },
          { array: ink, width: 4 },
        ])
          array.copyWithin(next * width, i * width, (i + 1) * width);
        next++;
      }
    positions.length = next * 3;
    weights.length = ink.length = next * 4;
    for (let j = 0; j < triangles.length; j++) triangles[j] = map[triangles[j]];
  }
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
