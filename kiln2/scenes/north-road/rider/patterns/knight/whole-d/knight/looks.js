import { mix, paint, step } from '../engine/words.mjs';

/** Skin. All marks are lines of places: it is cut by `creases`, wrinkled round `knuckles`, lifted by `veins`, bluish along `deep` ones, red near `blood`, without sun along `pale`, hairy along `hair`, dark on `spots`, hollow at `pits`, and `nails` of toes lie on it. */
export const skin = (...marks) => {
  const [creases, knuckles, veins, blood, pale, hair, spots, pits, nails, deep] = [
    'creases',
    'knuckles',
    'veins',
    'blood',
    'pale',
    'hair',
    'spots',
    'pits',
    'nails',
    'deep',
  ].map((k) => marks.flatMap((m) => m[k] ?? []));
  return paint((at) => {
    const near = (lines, within) => (lines.length ? at.near(lines, within) : 0);
    const [grain, patch, cloud, fleck] = [
      at.cells(0.0009),
      at.noise(0.02),
      at.noise(0.075),
      at.noise(0.004),
    ];
    const crease = near(creases, 0.0021) * (0.25 + 0.75 * at.noise(0.007));
    const far = at.to(knuckles) + 0.0009 * at.noise(0.005);
    const wrinkle = step(0.0065, 0.001, far) * Math.cos((Math.PI * far) / 0.0021) ** 4 * at.noise(0.003);
    const vein = near(veins, 0.0045) * (0.5 + 0.5 * at.noise(0.03));
    const red = Math.max(near(blood, 0.02), 0.55 * near(blood, 0.045)) * (0.65 + 0.35 * patch);
    const shade = step(0.1, 0.9, near(pale, 0.06));
    const strand = near(hair, 0.05) * step(0.5, 0.78, at.noise([0.012, 0.0008, 0.0008]));
    const spot = near(spots, 0.019) * (0.8 + 0.4 * at.noise(0.005)),
      pit = near(pits, 0.009),
      plate = near(nails, 0.0052),
      horn = step(0.1, 0.24, plate);
    const sun = mix(mix('#bf8f76', '#b37e64', cloud), '#d0a892', 0.65 * shade);
    const flesh = mix(
      mix(sun, '#ab5a49', 0.3 * (patch - 0.35) + 0.14 * fleck + 0.44 * red),
      '#87908c',
      0.3 * Math.max(vein, 0.9 * near(deep, 0.0065) * at.noise(0.03)),
    );
    const marked = mix(
      flesh,
      '#84463a',
      0.34 * crease +
        0.28 * wrinkle +
        0.06 * (1 - grain) +
        0.45 * (1 - at.open) +
        0.42 * step(0.12, 0.5, spot) +
        0.2 * step(0.72, 0.9, spot) +
        0.5 * pit,
    );
    const height =
      0.0006 * vein -
      0.00055 * crease -
      0.00025 * wrinkle +
      0.00006 * grain +
      0.00005 * fleck +
      0.0016 * step(0.68, 0.95, spot) -
      0.004 * pit +
      0.0005 * horn -
      0.0005 * step(0, 0.1, plate) * (1 - horn);
    return {
      color: mix(mix(marked, '#3a2a20', 0.24 * strand), '#cf9f8a', 0.6 * horn),
      rough: -0.14 * horn + 0.63 - 0.09 * grain + 0.12 * (patch - 0.5) + 0.1 * shade - 0.06 * red,
      height,
    };
  });
};
/** Linen drawers over a skin, from `top` down to `leg`: paint with a raised hem and folds, no cloth of its own. Heights in metres from the floor. */
export const braies = (under, { top, leg }) => {
  const linen = (at) => {
    const edge = Math.min(top - at.y, at.y - leg - 0.012 * at.noise(0.03)),
      fold = Math.abs(at.noise([0.018, 0.16, 0.02]) - 0.5) * 2,
      thread = 2 * at.noise(0.0016) - 1;
    const hem = step(0.016, 0.0145, Math.abs(edge)) * step(0, 0.001, edge),
      cord = step(0.004, 0.002, Math.abs(edge - 0.019));
    return {
      on: step(0, 0.0015, edge),
      color: mix(
        mix('#cfc4ad', '#a3967d', 0.5 * (1 - fold) + 0.25 * at.noise(0.05)),
        '#6d604c',
        0.55 * cord + 0.5 * (1 - at.open) + 0.06 * thread,
      ),
      rough: 0.93,
      height: 0.0016 + 0.0016 * fold + 0.0008 * hem - 0.0006 * cord + 0.00008 * thread,
    };
  };
  return paint((at) => {
    if (at.y > top || at.y < leg) return under.look(at);
    const c = linen(at);
    if (c.on <= 0) return under.look(at);
    return { color: c.color, rough: c.rough, height: c.height * c.on };
  });
};
export const nail = paint((at) => {
  const white = Math.max(0.6 * step(0.9, 0.94, at.share), 0.14 * step(0.24, 0.16, at.share)); // the free end and the half moon
  return {
    color: mix('#c98f7c', '#eadfd2', white),
    rough: 0.34,
    height: 0.00003 * at.noise([0.02, 0.0005]),
  };
});

/** Plain steel that has been in the field: shallow dents of the hammer, dull clouds where hands and weather reach it, small brown pits in them, thin scratches that catch the light, dark oil in its corners and bright edges. */
export const steel = paint((at) => {
  const hidden = step(0.85, 0.35, at.open),
    cloud = at.noise(0.09),
    patch = at.noise(0.017),
    fine = at.noise(0.0045),
    brush = at.noise([0.05, 0.0011]),
    dent =
      0.8 * at.noise(0.028) - 0.7 * step(0.5, 0.95, at.cells(0.042)) * step(0.45, 0.65, at.noise(0.07));
  const edge = step(0.005, 0.0012, at.rim),
    stain = step(0.56, 0.9, cloud + 0.5 * (patch - 0.5) + 0.2 * (fine - 0.5)) * (1 - edge),
    pit =
      step(0.62, 0.85, at.cells(0.0038)) *
      step(0.5, 0.72, at.noise(0.012)) *
      step(0.15, 0.7, stain + 0.5 * hidden);
  const line = (long, wide, some) =>
      step(0.93, 0.985, at.noise([long, wide])) * step(0.5, 0.72, at.noise(some)),
    scratch = Math.max(line(0.05, 0.0007, 0.035), 0.7 * line(0.022, 0.0005, 0.02));
  const grime = Math.max(hidden, 0.55 * step(0.0115, 0.0055, at.rim) * (1 - edge) * at.noise(0.02)); // what the cloth does not reach behind a rolled edge
  const color = mix(
    mix(mix('#a2a3a4', '#77706a', 0.5 * stain), '#3b2c22', 0.62 * grime + 0.4 * pit),
    '#d6d7d8',
    0.5 * edge + 0.45 * scratch,
  );
  return {
    color,
    rough:
      0.24 +
      0.07 * patch +
      0.07 * brush +
      0.19 * stain +
      0.28 * grime +
      0.2 * pit +
      0.1 * scratch -
      0.06 * edge,
    metal: 1 - 0.35 * pit,
    height: 0.00042 * dent + 0.00002 * brush - 0.00012 * pit - 0.00006 * scratch,
  };
});
/** The blade is ground and polished: brighter than the plates, with the marks of the stone across it and a darker line where it is not wiped. */
export const bladeSteel = paint((at) => {
  const dull = at.noise(0.05),
    grind = at.noise([0.0009, 0.02]),
    spot = step(0.66, 0.95, at.noise([0.03, 0.005, 0.005])) * step(0.45, 0.8, dull);
  return {
    color: mix(mix('#c9ccd0', '#8f8d8a', 0.45 * dull), '#4a3a2e', 0.35 * spot + 0.3 * (1 - at.open)),
    rough: 0.33 + 0.1 * dull + 0.08 * grind + 0.15 * spot,
    metal: 1,
    height: 0.00002 * grind,
  };
});
/** Brass that is rubbed bright and dark in its corners. */
export const brass = paint((at) => {
  const hidden = step(0.6, 0.15, at.open);
  return {
    color: mix(mix('#b48c4e', '#a57d42', at.noise(0.03)), '#4d3a20', 0.6 * hidden),
    rough: 0.27 + 0.1 * at.noise(0.02) + 0.3 * hidden,
    metal: 1,
  };
});
/** Leather with a grain, lighter where it is rubbed along its edges, and a seam `seam` metres from them. */
const hide = (dark, light, { seam = 0, wrap = 0 } = {}) =>
  paint((at) => {
    const grain = at.cells(0.0013),
      wear = step(0.0035, 0, at.rim) * (0.5 + 0.5 * at.noise(0.01)),
      fold = at.noise([0.006, 0.03]),
      hidden = 1 - at.open;
    const near = seam ? Math.abs(at.rim - seam) : 1,
      line = step(0.0009, 0.0003, near),
      stitch = line * step(-0.1, 0.3, Math.sin((at.along * 2 * Math.PI) / 0.0042));
    const turn = wrap ? Math.abs(Math.sin(Math.PI * (at.along / wrap + at.round / 360))) : 1; // a band wound round a grip
    const color = mix(
      mix(
        mix(dark, light, 0.35 * at.noise(0.03) + 0.25 * grain + 0.6 * wear),
        '#120b07',
        0.5 * hidden + 0.3 * line * (1 - stitch) + 0.5 * step(0.25, 0, turn),
      ),
      '#a98f68',
      0.75 * stitch,
    );
    return {
      color,
      rough: 0.66 - 0.14 * grain - 0.1 * wear + 0.1 * hidden,
      metal: 0,
      height:
        0.00012 * grain +
        0.0002 * fold +
        0.0009 * (wrap ? Math.sqrt(turn) : 0) -
        0.0005 * line +
        0.0006 * stitch,
    };
  });
export const leather = hide('#4a2c1a', '#7d5231', { seam: 0.0026 });
export const beltLeather = hide('#3a2315', '#6b4427', { seam: 0.004 });
export const scabbardLeather = hide('#2a1810', '#563722');
export const gripLeather = hide('#2b1a11', '#50331f', { wrap: 0.0085 });

/** Riveted mail: round rings in rows, each through its neighbours, the rows leaning to and fro. The same rings as on the collar of the helmet. */
export const mail = paint((at) => {
  // mail grows wider by rings that are added in a row: between two such rows all rows have the same number of rings
  const pitch = 0.0043,
    grow = 1.25,
    rings =
      2 *
      Math.round(
        (0.3 * grow ** (Math.floor(Math.log(at.girth / 0.3) / Math.log(grow)) + 0.5)) / (4 * pitch),
      ),
    u = (at.across / at.girth) * rings * 2 * pitch,
    v = at.along,
    row = Math.floor(v / pitch);
  let high = -1;
  for (const r of [row - 1, row, row + 1]) {
    const odd = ((r % 2) + 2) % 2,
      a0 = (((u / pitch / 2 - odd * 0.5) % 1) + 1) % 1,
      b = v / pitch - r - 0.5; // in ring widths
    for (const a of [2 * a0 - 1, 2 * a0 + 1, 2 * a0 - 3]) {
      const off = Math.abs(Math.hypot(a, b) - 0.99) / 0.27;
      if (off < 1)
        high = Math.max(high, 1.05 * Math.sqrt(1 - off * off) + (odd ? 0.95 : -0.95) * a + 0.9);
    }
  }
  const ring = high > -0.9,
    rubbed = step(0.4, 1.9, high),
    rust = mix('#5d4333', '#8f9196', 0.5 + 0.5 * rubbed),
    shade = (0.5 + 0.6 * rubbed) * (0.55 + 0.45 * at.open);
  const last = step(0.0095, 0.0085, at.rim) * step(0.05, 0.06, at.along); // the last two rows are brass
  return ring
    ? {
        color: mix('#000000', mix(rust, '#a98345', last), shade),
        rough: 0.42 + 0.2 * at.noise(0.004),
        metal: 1,
        height: 0.0008 * high,
      }
    : { color: '#0f0d0c', rough: 0.9, metal: 0, height: -0.001 };
});

/** Heavy felted wool: a coarse weave under a soft nap of short hairs, bleached a little where the sun lies on it, dusty and splashed at the hem. */
export const wool = paint((at) => {
  const nap = 0.5 * at.noise(0.0035) + 0.5 * at.noise([0.005, 0.016, 0.005]),
    thread = Math.sin(at.along * 2300) * Math.sin(at.across * 2300),
    dust = step(0.62, 0.2, at.y) * (0.25 + 0.75 * at.noise(0.03)),
    fold = step(0.006, 0.0045, Math.abs(at.rim - 0.022)) * step(0.0005, 0.001, Math.abs(at.rim - 0.022));
  const mud =
    step(0.5, 0.75, at.noise(0.016) + 0.5 * step(0.42, 0.16, at.y) - 0.25) * step(0.45, 0.25, at.y);
  const color = mix(
    mix(
      mix(mix('#58191a', '#3a0f0e', 0.75 * nap + 0.3 * (1 - at.open)), '#6f2b25', 0.5 * at.noise(0.13)),
      '#6a5240',
      0.4 * dust + 0.14 * step(0.01, 0.002, at.rim),
    ),
    '#5b4836',
    0.55 * mud,
  );
  return {
    color: mix(color, '#2a0b0a', 0.25 * fold + 0.05 + 0.05 * thread),
    rough: 0.97,
    height: 0.0005 * nap + 0.00022 * thread - 0.0006 * fold,
  };
});
/** Hose cut from woollen cloth: fine twill, a little wrinkled behind the knee and above the boots. */
export const hoseWool = paint((at) => {
  const twill = Math.sin((at.along + at.across) * 2100),
    pull =
      at.noise([0.035, 0.007, 0.035]) * step(0.13, 0.03, Math.abs(at.y - 0.5)) +
      0.5 * at.noise([0.03, 0.008, 0.03]) * step(0.5, 0.43, at.y);
  return {
    color: mix(
      mix('#47423a', '#39342d', 0.6 * at.noise(0.01) + 0.25 * at.noise(0.09)),
      '#1f1c18',
      0.06 * twill + 0.35 * (1 - at.open) + 0.16 * pull + 0.5 * step(0.002, 0.0005, at.seam),
    ),
    rough: 0.95,
    height: 0.00012 * twill + 0.0022 * pull,
  };
});
/** Cloth sewn to its padding in diamonds, `wide` and `long` metres each. It swells between the stitches and puckers at them. The cloth is matt and woven of uneven threads; it is grey at cuffs and hem, yellow from sweat, and brown from the steel that rubs on it. */
export const quilted = (base, wide, long) =>
  paint((at) => {
    const from = (n) => Math.abs(Math.sin(Math.PI * n)),
      sway = 0.05 * (at.noise(0.05) - 0.5),
      [u, v] = [at.across / wide + sway, at.along / long - sway],
      a = from(u + v),
      b = from(u - v),
      puff = a * b,
      stitch = Math.min(a, b);
    const slub = at.noise([0.03, 0.0011]),
      slub2 = at.noise([0.0011, 0.03]),
      thread = Math.sin(at.along * 2500) * Math.sin(at.across * 2500),
      weave = 0.4 * thread + 0.9 * (slub + slub2 - 1);
    const seam = step(0.004, 0.0008, at.seam),
      edge = step(0.034, 0.002, at.rim),
      pucker = at.noise(0.0045) * step(0.55, 0.05, stitch),
      dash = step(-0.2, 0.3, Math.sin((a < b ? u - v : u + v) * 42));
    const cloud = at.noise(0.1),
      ground = step(0.86, 0.7, at.y),
      grime = Math.max(
        0.95 * edge * (0.4 + 0.6 * at.noise(0.03)),
        0.6 * ground * (0.3 + 0.7 * at.noise(0.05)),
        0.75 * step(0.52, 0.8, 0.7 * at.noise(0.06) + 0.3 * at.noise(0.015)),
      ),
      rust = step(0.42, 0.95, 1 - at.open) * step(0.4, 0.7, at.noise(0.022));
    const worn = mix(
      mix(mix(base, '#b5a684', 0.75 * cloud), '#8f7448', 0.35 * step(0.45, 0.8, at.noise(0.16))),
      '#584a36',
      0.62 * grime,
    );
    const color = mix(
      mix(
        worn,
        '#3b2f20',
        0.3 * step(0.16, 0.02, stitch) +
          0.3 * step(0.045, 0.015, stitch) * dash +
          0.5 * seam +
          0.3 * (1 - at.open) +
          0.16 * pucker,
      ),
      '#5f3a20',
      0.42 * rust,
    );
    return {
      color: mix(
        mix(color, '#d0c5aa', 0.3 * step(0.005, 0.001, at.rim)),
        weave < 0 ? '#2f2618' : '#d8cdb2',
        0.17 * Math.abs(weave),
      ),
      rough: 0.97,
      height:
        0.0042 * (1 - (1 - Math.min(1, 1.25 * puff)) ** 2.5) * step(0, 0.012, at.rim) +
        0.0014 * pucker +
        0.00026 * weave +
        0.0006 * at.noise(0.011) -
        0.0018 * seam -
        0.0007 * step(0.1, 0, stitch),
    };
  });
export const linen = quilted('#a08f70', 0.068, 0.09);
/** Greased leather of a boot that has walked for weeks: dark and smooth, creased across where the ankle bends, scuffed pale at the toe and the heel, with dried mud round the foot and splashes up the shaft. */
export const boot = paint((at) => {
  const n = at.noise([0.05, 0.011, 0.05]),
    m = at.noise([0.03, 0.006, 0.03]),
    bends = step(0.3, 0.2, at.y) * step(0.045, 0.08, at.y),
    crease =
      Math.max(step(0.4, 0.5, n) * step(0.6, 0.5, n), 0.6 * step(0.42, 0.5, m) * step(0.58, 0.5, m)) *
      bends,
    seam = step(0.002, 0.0004, at.seam),
    rubbed = step(0.4, 0.95, at.noise(0.06)),
    edge = step(0.005, 0.001, at.rim);
  const scuff = step(0.6, 0.8, at.noise([0.014, 0.004, 0.014])) * step(0.1, 0.045, at.y) * (1 - bends),
    low = step(0.07, 0.005, at.y),
    mud = step(0.3, 1.05, 1.1 * low + 0.55 * (at.noise(0.025) - 0.35) + 0.4 * (at.noise(0.005) - 0.4)),
    splash = step(0.7, 0.84, at.noise(0.0055)) * step(0.3, 0.08, at.y);
  const color = mix(
    mix(
      mix(
        mix('#3a261b', '#5b3c2b', 0.2 + 0.6 * rubbed),
        '#150d08',
        0.6 * (1 - at.open) + 0.55 * crease + 0.65 * seam,
      ),
      '#8a6a4c',
      0.4 * scuff + 0.25 * edge,
    ),
    '#5f5140',
    0.8 * mud + 0.45 * splash,
  );
  return {
    color,
    rough:
      0.44 + 0.2 * at.noise(0.03) + 0.35 * Math.max(mud, splash) + 0.2 * scuff - 0.05 * at.cells(0.0025),
    height:
      0.00014 * at.cells(0.0025) -
      0.0016 * crease -
      0.0013 * seam +
      0.0016 * at.noise(0.03) +
      0.0007 * mud * (0.6 + 0.4 * at.noise(0.004)) +
      0.0004 * splash,
  };
});
export const soleLeather = paint((at) => ({
  color: mix(
    '#3a271a',
    '#6e5336',
    0.6 * at.noise([0.02, 0.0015]) + 0.2 * step(0.004, 0, Math.abs(at.y - 0.002)),
  ),
  rough: 0.82,
  height: 0.0003 * at.noise([0.03, 0.001]),
}));
