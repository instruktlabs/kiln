// What skin looks like, as a function of a place on the face: colour by region, blood under it, pores, oil, wrinkles, stubble. Lengths in millimetres.

import { bell, clamp, line, mix, step } from './field.mjs';
import { EYE } from './head.mjs';
import { dots, hash, noise } from './sheet.mjs';
export const hex = (s) =>
  [1, 3, 5].map((i) => {
    const b = parseInt(s.slice(i, i + 2), 16) / 255;
    return b <= 0.04045 ? b / 12.92 : ((b + 0.055) / 1.055) ** 2.4;
  });
const S = Object.fromEntries(
  Object.entries({
    sallow: '#bd9870',
    blood: '#a94e45',
    tan: '#a3735a',
    dusk: '#85605c',
    mole: '#5a3524',
    pale: '#cda68e',
  }).map(([k, v]) => [k, hexOf(v)]),
);
function hexOf(s) {
  return [1, 3, 5].map((i) => {
    const b = parseInt(s.slice(i, i + 2), 16) / 255;
    return b <= 0.04045 ? b / 12.92 : ((b + 0.055) / 1.055) ** 2.4;
  });
}
const to = (a, b, t) => {
  t = clamp(t, 0, 1);
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
};
const C = Object.fromEntries(
  Object.entries({
    base: '#bf9079',
    gold: '#c29a7c',
    red: '#b8745f',
    nose: '#b87464',
    lid: '#ad7d6c',
    under: '#a77f74',
    beard: '#9f8678',
    lip: '#a06a5c',
    lipIn: '#74403a',
    wet: '#c0766c',
    inside: '#2e1512',
    ear: '#bb7566',
    neck: '#bd8c76',
    vein: '#a04a40',
    spot: '#8a5a42',
    scalp: '#a98470',
    hair: '#34261c',
  }).map(([k, v]) => [k, hex(v)]),
);
const S2 = { dry: hex('#c0968a'), in: hex('#6e302b') };
const ROOTS = { shade: hex('#706f70'), cell: 1.05 };
/** Short hairs drawn into the skin: one root a cell, each with its own way, length and weight. Gives how dark the hair is here, and how dark its pore. */
function shortHairs(at, dir, share) {
  const s = ROOTS.cell,
    i0 = Math.floor(at.x / s),
    j0 = Math.floor(at.y / s),
    k0 = Math.floor(at.z / s),
    dn = dir[0] * at.nx + dir[1] * at.ny + dir[2] * at.nz;
  let ux = dir[0] - dn * at.nx,
    uy = dir[1] - dn * at.ny,
    uz = dir[2] - dn * at.nz;
  const l = Math.hypot(ux, uy, uz) || 1;
  ux /= l;
  uy /= l;
  uz /= l;
  const vx = at.ny * uz - at.nz * uy,
    vy = at.nz * ux - at.nx * uz,
    vz = at.nx * uy - at.ny * ux;
  let hair = 0,
    pore = 0;
  for (let k = -1; k <= 1; k++)
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) {
        const a = i0 + i,
          b = j0 + j,
          c = k0 + k,
          id = hash(a, b, c + 77);
        if (id > share) continue;
        const qx = at.x - (a + hash(a, b, c)) * s,
          qy = at.y - (b + hash(a + 71, b, c)) * s,
          qz = at.z - (c + hash(a, b + 53, c)) * s,
          off = qx * at.nx + qy * at.ny + qz * at.nz;
        if (Math.abs(off) > 0.5 * s) continue;
        const al = qx * ux + qy * uy + qz * uz,
          ac = qx * vx + qy * vy + qz * vz,
          own = hash(a + 13, b, c),
          long = 0.5 + 0.8 * own,
          t = clamp(al / long, 0, 1),
          d = Math.hypot(al - t * long, ac - (hash(a, b + 29, c) - 0.5) * 0.9 * t * long),
          wide = 0.06 + 0.04 * hash(a, b, c + 19);
        hair = Math.max(
          hair,
          clamp((wide * (1 - 0.6 * t) + 0.085 - d) / 0.17, 0, 1) * (0.5 + 0.5 * own) * (1 - 0.3 * t),
        );
        pore = Math.max(pore, bell(Math.hypot(al, ac), 0.34));
      }
  return [hair, pore];
}
export function skinPaint(
  head,
  R,
  { age = 45, weather = 0.6, stubble = 0.8, scar, lips = '#8d4f4b', tone } = {},
) {
  const lipRed = hex(lips),
    darker = tone && hex(tone).map((v, k) => v / C.base[k]); // tone: the colour of plain skin; all else follows, lips and wet rims less
  const cut = scar && line(scar);
  const old = clamp((age - 20) / 45, 0, 1.3),
    feet = [-32, -12, 8, 30].map((a, i) => {
      const r = (a * Math.PI) / 180,
        l = [11, 16, 15, 11][i];
      return line([
        [49.5 + 2 * Math.abs(i - 1.5), -1 + 2.2 * (i - 1.5)],
        [49.5 + (l * Math.cos(r)) / 2 + 2, 0.3 + (l * Math.sin(r)) / 2 - 0.6 + 1.6 * (i - 1.5)],
        [50 + l * Math.cos(r), -0.5 + l * Math.sin(r) + 1 * (i - 1.5)],
      ]);
    }),
    frown = line([
      [7, 11],
      [8.2, 18],
      [7.2, 27],
    ]);
  return (at) => {
    const [lx, y, z] = head.lean(at.x, at.y, at.z),
      x = Math.abs(lx),
      front = step(20, 55, z),
      { open, bend } = at,
      n = noise;
    // ---- regions, 0 to 1
    const nose = front * step(20, 11, x) * step(4, -14, y) * step(-54, -45, y) * step(84, 92, z),
      tip = front * bell(Math.hypot(x, (y + 37) * 0.9), 11) * step(95, 106, z),
      cheek = front * bell(Math.hypot((x - 42) / 1.25, y + 27), 17),
      lid = front * bell(Math.hypot((x - EYE.at[0]) / 1.35, y - 2), 11),
      under = front * bell(Math.hypot((x - 30) / 1.5, (y + 12.5) * 1.5), 10),
      brow = R.brow(x, y, z),
      beard = R.beard(x, y, z),
      scalp = R.scalp(x, y, z),
      lipEdge =
        0.7 * (noise(at.x * 0.45, at.y * 0.3, 21) - 0.5) +
        0.35 * (noise(at.x * 1.7, at.y * 1.1, 23) - 0.5),
      lip = R.lip(x, y + (y > head.lipLine(x) ? lipEdge : -lipEdge), z),
      ear =
        step(60, 66, x) *
        step(18, 2, z) *
        step(-60, -52, z) *
        step(-60, -52, y) *
        step(30, 20, y) *
        step(74, 77, x + 0.15 * Math.abs(z + 12)),
      neck = step(-112, -128, y),
      fore = front * step(24, 34, y);
    const big = n(at.x * 0.11, at.y * 0.11, at.z * 0.11),
      mid = n(at.x * 0.33 + 7, at.y * 0.33, at.z * 0.33),
      small = n(at.x * 1.3, at.y * 1.3 + 9, at.z * 1.3),
      fine = n(at.x * 4.2, at.y * 4.2, at.z * 4.2);
    // ---- colour: bone and fat show yellow, blood shows red, hair roots show grey
    const blotch = n(at.x * 0.19 + 31, at.y * 0.16, at.z * 0.19),
      sun = weather * step(-0.5, 0.7, at.ny) * front * (1 - lid),
      wing = front * bell(Math.hypot(x - 17, (y + 39) * 0.8), 6) * step(80, 92, z),
      chin = front * bell(Math.hypot(x * 0.7, y + 103), 12);
    let c = to(
      C.base,
      S.sallow,
      0.6 * fore * (0.6 + 0.6 * blotch) * (0.5 + 0.5 * Math.min(1, 1.7 * old)) + 0.25 * big,
    );
    c = to(c, S.tan, 0.38 * sun + 0.12 * weather);
    c = to(c, C.red, 0.62 * cheek * (0.35 + 0.5 * mid + 0.5 * blotch) + 0.14 * weather);
    c = to(c, S.blood, 0.34 * cheek * step(0.35, 0.8, blotch) * (0.3 + weather));
    c = to(c, C.nose, 0.3 * nose);
    c = to(c, S.blood, (0.5 * tip + 0.42 * wing + 0.16 * chin) * (0.45 + 0.6 * weather));
    c = to(c, C.lid, 0.8 * lid);
    c = to(c, S.dusk, 0.62 * under);
    c = to(c, C.ear, 0.5 * ear);
    c = to(c, S.blood, 0.45 * ear * step(64, 80, x));
    c = to(c, C.neck, 0.7 * neck);
    c = to(c, C.scalp, 0.6 * scalp);
    c = to(c, C.red, 0.35 * step(0.55, 0.8, mid) * (1 - beard) * (0.4 + weather));
    c = to(c, C.beard, 0.3 * beard * stubble);
    c = to(c, ROOTS.shade, 0.38 * beard * stubble * (0.75 + 0.5 * (mid - 0.5) + 0.5 * (big - 0.5)));
    const [sd, sid] = dots(at.x * 0.16, at.y * 0.16, at.z * 0.16),
      spot = step(0.13 + 0.1 * sid, 0.05 + 0.05 * sid, sd) * step(0.55, 0.75, sid) * (1 - lip) * weather;
    c = to(c, C.spot, 0.4 * spot);
    const thread = 1 - Math.abs(2 * n(at.x * 0.8 + 2.2 * small, at.y * 1.0 + 2.6 * mid, at.z * 0.8) - 1);
    c = to(
      c,
      C.vein,
      0.72 *
        weather *
        step(0.94, 0.995, thread) *
        clamp(1.2 * cheek * step(0.4, 0.65, blotch) + 1.3 * wing + 0.5 * nose, 0, 1),
    );
    const [md, mid2] = dots(at.x * 0.034 + 0.4, at.y * 0.034 + 0.7, at.z * 0.034 + 0.2),
      moleR = (0.55 + 1.0 * mid2 ** 3) * 0.034,
      mole =
        step(0.42, 0.5, mid2) *
        step(moleR * 1.25, moleR * 0.75, md) *
        (1 - lip) *
        (1 - lid) *
        step(0.3, 0.1, beard) *
        step(-150, -140, y);
    c = to(c, S.mole, 0.8 * mole);
    c = c.map((v) => v * (0.9 + 0.12 * small + 0.08 * fine));
    // ---- relief in millimetres
    let h = 0.02 * fine;
    const poreAt =
      clamp(
        (0.2 * front +
          1.0 * nose +
          0.9 * tip +
          0.95 * cheek * step(56, 26, x) +
          0.3 * fore +
          0.4 * beard) *
          (0.35 + 1.2 * blotch),
        0.08,
        1.15,
      ) *
      (1 - lip) *
      (1 - 0.8 * lid) *
      (0.45 + 0.5 * Math.min(1, 1.7 * old));
    h += 0.16 * mole;
    const [pd, pid] = dots(at.x * 1.12 + 1.1 * mid, at.y * 0.94 + 1.3 * blotch, at.z * 1.12 + 1.1 * mid),
      pore = step(0.42, 0.12, pd) * (0.4 + 0.6 * pid) * poreAt;
    h -= 0.085 * pore;
    c = c.map((v, k) => v * (1 - [0.13, 0.2, 0.22][k] * pore));
    const mesh = 1 - Math.abs(2 * n(at.x * 1.05 + 0.6 * small, at.y * 1.9, at.z * 1.05) - 1),
      mesh2 = 1 - Math.abs(2 * n(at.x * 1.7 + 5, at.y * 1.0, at.z * 1.7) - 1);
    h -= (0.035 * mesh ** 6 + 0.03 * mesh2 ** 6) * (1 - lip) * (0.6 + 0.6 * old);
    let crease = 0;
    if (fore > 0 && x < 52) {
      const w = 1.7 * (n(at.x * 0.07, 3.3, 0) - 0.5) * 5;
      for (const [yy, a] of [
        [35, 0.7],
        [44, 1],
        [53, 0.75],
      ])
        crease +=
          1.35 *
          a *
          bell(y - yy - w - 0.05 * x, 1.35) *
          step(50, 26, x) *
          step(0.2, 0.6, n(at.x * 0.06, yy, 1) + 0.15);
    }
    if (x > 44 && x < 72 && y > -18 && y < 20 && z > 30) {
      const yy = y + 2.4 * (n(at.x * 0.28, at.y * 0.28, 5) - 0.5) + 1.1 * (mid - 0.5),
        gap = step(0.3, 0.55, n(at.x * 0.22 + 4, at.y * 0.5, 8));
      for (const f of feet)
        if (f.near(x, yy, 3)) {
          const { d, t } = f(x, yy);
          crease += 0.5 * gap * bell(d, 0.62) * step(0, 0.25, t) * (1 - step(0.45, 0.9, t));
        }
    }
    if (frown.near(x, y, 3) && z > 70) {
      const { d, t } = frown(x, y);
      crease += 1.6 * bell(d, 1.2) * step(0, 0.3, t) * (1 - step(0.5, 1, t));
    }
    if (under > 0.1) {
      const k = Math.abs((((y - 0.25 * (x - 30) + 1.2 * n(at.x * 0.3, 1, 2)) * 0.62) % 1) + 0);
      crease += 0.25 * under * step(0.3, 0, Math.min(k, 1 - k));
    }
    if (neck > 0)
      for (const yy of [-134, -152])
        crease +=
          0.7 *
          neck *
          bell(y - yy - 3 * (n(at.x * 0.05, yy, 2) - 0.5) + 0.004 * x * x, 0.9) *
          step(0, 20, z);
    crease *= old;
    h -= 0.3 * crease;
    c = to(
      c,
      c.map((v, k) => v * [0.78, 0.68, 0.64][k]),
      0.3 * crease,
    );
    // ---- a healed cut: paler and smoother than the skin round it, a little sunk, pinker at its edges
    let healed = 0;
    if (cut && z > 40 && cut.near(lx, y, 5)) {
      const { d, t } = cut(lx, y),
        wide = 0.75 * (0.6 + 0.8 * mid) * step(0, 0.08, t) * step(1, 0.9, t);
      healed = step(wide + 0.5, wide * 0.5, d);
      const rim = bell(d - wide - 0.7, 0.7) * (wide > 0.1 ? 1 : 0);
      c = to(c, C.red, 0.45 * rim);
      c = to(c, [0.62, 0.42, 0.35], 0.6 * healed);
      h -= 0.28 * healed - 0.12 * rim;
    }
    // ---- lips: thinner skin over blood, fine upright lines, darker where they meet
    let moist = 0;
    if (front > 0 && x < 34 && y > -92 && y < -54) {
      const s = y - head.lipLine(x),
        up = s > 0,
        tall = up
          ? Math.max(2.2, head.lipTop(x) - head.lipLine(x))
          : Math.max(2.2, head.lipLine(x) - head.lipLow(x)),
        v = Math.abs(s) / tall;
      // cracks: short strokes of their own length, slant and depth, that fan out toward the corners
      const u = at.x * (1 - 0.018 * Math.abs(s)) + 1.5 * (noise(at.x * 0.45, at.y * 0.3, 9) - 0.5),
        strokes = (cu, cv, seed, wide) => {
          const U = u / cu,
            V = (at.y + seed) / cv,
            i0 = Math.floor(U),
            j0 = Math.floor(V);
          let best = 0;
          for (let j = -1; j <= 1; j++)
            for (let i = -1; i <= 1; i++) {
              const a = i0 + i,
                b = j0 + j,
                k = hash(a, b, seed),
                du = (U - a - hash(a, b, seed + 1) - 0.35 * (k - 0.5) * (V - b - 0.5)) * cu,
                dv = (V - b - 0.2 - 0.6 * hash(a, b, seed + 2)) * cv,
                half = cv * (0.22 + 0.45 * hash(a, b, seed + 3));
              best = Math.max(
                best,
                k ** 1.5 * bell(du, wide * (0.6 + 0.8 * k)) * step(half, 0.35 * half, Math.abs(dv)),
              );
            }
          return best;
        };
      const crack =
          Math.max(strokes(1.25, 4.4, 31, 0.2), 0.75 * strokes(0.8, 2.9, 47, 0.13)) * step(1.05, 0.7, v),
        dry = step(0.56, 0.8, noise(at.x * 0.7, at.y * 0.9, 13)) * step(0.15, 0.5, v);
      let l = lipRed.map((q) => q * (up ? 0.8 : 1));
      l = to(l, S2.in, 0.6 * bell(s, 2.2));
      l = to(l, C.red, 0.22 * mid + (up ? 0 : 0.22 * bell(v - 0.55, 0.3) * step(20, 6, x)));
      l = l.map((q) => q * (0.86 + 0.24 * small));
      l = to(l, S2.dry, 0.16 * dry);
      l = l.map((q, k) => q * (1 - [0.34, 0.4, 0.4][k] * crack));
      c = to(c, l, 0.93 * lip);
      h -= lip * 0.1 * crack;
      h += 0.03 * lip * dry;
      // the pale raised rim round the red, the dark line where they meet, the shaded pocket at each corner
      const rim = bell(y + lipEdge - head.lipTop(x) - 0.9, 0.8) * step(24, 14, x) * (up ? 1 : 0);
      c = c.map((q) => q * (1 + 0.03 * rim));
      h += 0.04 * rim;
      const seam = bell(s + 0.15, 0.75) * step(27.5, 24, x),
        pocket = Math.exp(-(((x - 25.6) / 3) ** 2) - ((y - head.lipLine(x) + 0.3) / 2.2) ** 2);
      c = c.map((q, k) => q * (1 - [0.66, 0.74, 0.74][k] * seam) * (1 - [0.28, 0.33, 0.33][k] * pocket));
      moist =
        lip *
        (up ? 0.25 * step(0.6, 0.2, v) : step(0.95, 0.45, v) * (0.6 + 0.4 * step(18, 8, x))) *
        (1 - 0.6 * dry);
    }
    // ---- the wet red rim of the lids and the corner of the eye
    const gx = x - EYE.at[0],
      gy = y,
      gz = z - EYE.at[2],
      ball = Math.hypot(gx, gy, gz);
    let wet = 0;
    if (ball < 21 && z > 70) {
      const v = (gy * 13.2) / clamp(ball, 9, 14.5),
        inside = Math.max(v - head.upperLid(gx), head.lowerLid(gx) - v);
      wet = step(0.75, -0.2, inside) * step(-17, -15, gx);
      c = to(c, C.wet, 0.8 * wet);
      c = to(c, to(C.lid, C.vein, 0.35), 0.35 * bell(inside - 1, 1.5) * (1 - wet));
    }
    if (darker) {
      const w = 1 - 0.8 * wet - 0.25 * lip;
      c = c.map((v, k) => v * darker[k] ** w);
    }
    // ---- stubble: dark dots at the roots, and hair roots under brow and scalp
    const hairy = Math.max(beard * stubble, 0);
    if (hairy > 0.03) {
      const lipZone = step(-66, -58, y) * step(-44, -50, y),
        [hair, pore] = shortHairs(
          at,
          [
            (Math.sign(at.x) || 1) *
              (0.85 * step(1, 7, x) * lipZone - 0.2 * step(-84, -98, y) * step(2, 12, x)),
            -1,
            0.15,
          ],
          0.2 + 0.8 * hairy,
        );
      c = to(c, ROOTS.shade, 0.22 * pore * hairy);
      c = to(c, C.hair, 0.9 * hair * step(0.02, 0.3, hairy));
      h += 0.03 * hair;
    }
    c = to(c, C.hair, 0.55 * brow);
    c = to(c, C.hair, 0.9 * scalp ** 1.5);
    // light that got into hollows comes out redder
    const hole = front * step(18, 13, x) * step(-33, -37, y) * step(-54, -49, y) * step(0.5, 0.2, open);
    c = to(c, C.inside, 0.75 * hole);
    h *= 1 - hole; // the hollow of a nostril is dark and smooth: pale, it runs into the strip beside it and makes that look wide
    const fold =
      front * bell(Math.hypot(x - 19, (y + 42) * 0.8), 8) * step(82, 88, z) * step(-0.03, -0.14, bend);
    c = to(c, C.vein, 0.4 * fold);
    c = c.map((q) => q * (1 - 0.16 * fold)); // blood and shade gather in the fold behind a wing: it shows where the nose ends also on the side of the lamp
    const deep = 1 - clamp(open, 0, 1);
    c = [c[0] * (1 - 0.08 * deep), c[1] * (1 - 0.2 * deep), c[2] * (1 - 0.23 * deep)];
    // ---- oil
    let rough =
      0.55 +
      0.2 * (big - 0.5) +
      0.14 * (blotch - 0.5) +
      0.07 * (fine - 0.5) -
      0.17 * clamp(nose + tip + wing + 0.75 * fore * step(42, 15, x) * (0.4 + blotch), 0, 1) -
      0.06 * cheek -
      0.1 * chin -
      0.07 * under +
      0.07 * beard +
      0.12 * pore -
      0.1 * lid +
      0.05 * crease;
    rough = mix(rough, 0.46 + 0.14 * (small - 0.5), lip);
    rough = mix(rough, 0.33 + 0.14 * (small - 0.5), moist);
    rough = mix(rough, 0.75, lip * bell(y - head.lipLine(x), 0.9));
    rough = mix(rough, 0.16, wet);
    rough = mix(rough, 0.42, healed);
    rough = mix(rough, 0.72, 0.6 * scalp);
    rough = mix(rough, 0.6, hole);
    // shade: bright skin throws light back and forth in a fold, so a fold is lighter than rays alone say (Jimenez and others, 2016, for one brightness)
    const e = 0.3 * c[0] + 0.5 * c[1] + 0.2 * c[2],
      o = clamp(open, 0, 1),
      lit = ((o * (2.0404 * e - 0.3324) + 0.6417 - 4.7951 * e) * o + 2.7552 * e + 0.6903) * o;
    return { color: c, rough, height: h * (1 - wet), open: Math.max(o, lit) };
  };
}
