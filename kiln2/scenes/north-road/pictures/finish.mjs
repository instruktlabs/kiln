// sRGB swatches shared by the road and the downloadable figures.
export function skinRGB(skin, town) {
  if (town) return skin;
  const grey = skin[0] * 0.34 + skin[1] * 0.53 + skin[2] * 0.13;
  return [0.93, 1, 0.81].map((k) => Math.round(grey * k));
}

export function finishPortrait([r, g, b, a], base, eye, undead = false) {
  if (eye) return [r, g, b, 255];
  // Ease shadow and chroma into the same swatch used for ears, neck and hands.
  const t = a / 255;
  const coverage = t * t * (3 - 2 * t);
  // Retain luminance detail (wrinkles, beard and sockets) but let the body
  // determine the hue, especially where the photograph meets the cheek.
  const light =
    (r * 0.34 + g * 0.53 + b * 0.13) / Math.max(1, base[0] * 0.34 + base[1] * 0.53 + base[2] * 0.13);
  const chroma = (undead ? 0.08 : 0.52) * coverage;
  const rgb = [r, g, b].map((c, i) => {
    const tinted = base[i] * light;
    const detail = tinted + (c - tinted) * chroma;
    return Math.round(base[i] + coverage * (detail - base[i]));
  });
  return [...rgb, 255];
}

// Broad swept locks, smaller clusters and two frequencies of individual strands.
// Bake before mip generation so fine detail filters out with distance.
export function strands(u, v) {
  const { sin, cos } = Math;
  const phase = u + 0.104 * v * v + 0.023 * sin(6 * v + 8 * u) + 0.009 * cos(12 * v + 26 * u);
  const tuft = sin(phase * 56 + 1.2 * sin(phase * 33));
  const fibre = phase * 409 + 0.6 * sin(phase * 103 + v * 2.5);
  return Math.max(
    0.28,
    Math.min(
      1.86,
      0.72 +
        0.33 * v +
        0.23 * tuft +
        0.18 * cos(phase * 133) +
        0.26 * sin(fibre) +
        0.17 * cos(phase * 576 + sin(12 * v)),
    ),
  );
}

// Use the same continuous projection on both sides of the closed hair cap.
// The original UV winds past 1.0, which used to clamp half the head to one texel.
export function comb(g) {
  for (let i = 0; i < g.ink.length; i += 4) {
    const j = (i / 4) * 3;
    const [x, y, z] = g.positions.slice(j, j + 3);
    if (g.weights[i] === 3 && g.ink[i + 3] === 0) {
      // Every triangle closing the jaw touches the first vertex. Its area
      // weighted normal points almost straight down, leaving a black stripe.
      if (g.ink[i + 1] < 0.05 && g.ink[i + 2] === 1) {
        const side = x / 0.034,
          forward = (z - 0.075) / 0.056;
        const len = Math.hypot(side, -0.58, forward);
        g.normals[j] = side / len;
        g.normals[j + 1] = -0.58 / len;
        g.normals[j + 2] = forward / len;
      }
      const offset = g.ink[i] - 0.5;
      g.ink[i] = 0.5 + offset * (0.87 - 0.42 * Math.abs(offset));
    }
    if (g.ink[i + 3] < 0.5 && (g.weights[i] !== 3 || g.ink[i + 3] > 0)) {
      // Centre the arms and neck on their own patches instead of stretching
      // a single projection across the full width of the character.
      const limb = g.weights[i] >= 4;
      g.ink[i] = 0.5 + 2.4 * (x - (limb ? Math.sign(x) * 0.22 : 0)) + 1.35 * z;
      g.ink[i + 1] = limb ? (y - 0.57) * 1.2 : (y - 1.26) * 2.15;
    }
    if (g.ink[i + 3] !== 4) continue;
    const tail = g.weights[i + 3] === 3;
    g.ink[i] = 0.5 + g.positions[j] * (tail ? 7.6 : 4.85);
    if (tail) g.ink[i + 1] = (y - 1.62) * 7.7;
    else {
      const t = g.ink[i + 1],
        front = Math.max(0, (z - 0.015) / 0.12);
      const fringe = Math.max(0, 1 - t * 2.8);
      g.positions[j + 1] += fringe * front * (0.014 * Math.sin(x * 76 - 1.15) - 0.003) + 0.009 * t;
      // The coarse hair rings inscribe the head. Leave room for the swept
      // part and compensate for the shorter chords on the distant rings.
      const padding = 0.065;
      g.positions[j] += x * padding + 0.006 * t * t;
      g.positions[j + 2] += (z - 0.022) * padding;
    }
  }
  return g;
}

// Sample a patch below the eye. Remove broad lighting before mirroring
// the pore detail, so a shadow or a blush never repeats down the arm.
export function skinDetail(sample) {
  const n = 22;
  const mirror = (x) => Math.abs(((x + 2 * n) % (2 * n)) - n);
  const value = (x, y) => {
    const [r, g, b] = sample(mirror(x), mirror(y));
    return 0.34 * r + 0.53 * g + 0.13 * b;
  };
  const detail = [];
  for (let y = 0; y <= n; y++)
    for (let x = 0; x <= n; x++) {
      let sum = 0;
      for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) sum += value(x + dx, y + dy);
      const mean = sum / 49;
      detail.push(Math.max(-0.26, Math.min(0.26, ((value(x, y) - mean) * 1.95) / Math.max(mean, 80))));
    }
  const at = (x, y) => detail[mirror(x) + (n + 1) * mirror(y)];
  function filtered(x, y) {
    const i = Math.floor(x),
      j = Math.floor(y),
      a = x - i,
      b = y - j;
    const top = (1 - a) * at(i, j) + a * at(i + 1, j);
    const bottom = (1 - a) * at(i, j + 1) + a * at(i + 1, j + 1);
    return top * (1 - b) + bottom * b;
  }
  return (u, v) => 1 + 0.64 * filtered(6 * n * u, 10 * n * v) + 0.36 * filtered(2 * n * u, 4 * n * v);
}
