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

/** Cloth sewn to its padding in diamonds, `count` round and `long` metres each: it swells between the stitches. */
export const quilt = (base, count, long) =>
  paint((at) => {
    const from = (n) => Math.abs(Math.sin(Math.PI * n)); // 0 on a stitch, 1 in the middle of a diamond
    const [u, v] = [(at.round / 360) * count, at.along / long];
    const puff = from(u + v) * from(u - v);
    const thread = Math.sin(at.along * 3300) * Math.sin(at.across * 3300);
    const color = mix(base, '#2c2117', 0.6 * step(0.12, 0, puff) + 0.3 * at.noise(0.03) + 0.05 * thread);
    return { color, rough: 0.92, fuzz: 0.4, height: 0.0055 * (1 - (1 - puff) ** 3) + 0.00015 * thread };
  });

export const steel = paint((at) => {
  const dirt = 1 - at.open;
  const groove = step(0.0012, 0, Math.abs(at.rim - 0.009)); // a line cut along each edge
  const color = mix(
    mix('#a6a8ab', '#4d4740', 0.7 * dirt + 0.6 * groove),
    '#d3d5d6',
    0.6 * step(0.004, 0, at.rim),
  );
  const rough = 0.24 + 0.14 * at.noise(0.03) + 0.1 * at.noise([0.03, 0.0012]) + 0.3 * dirt;
  return { color, rough, metal: 1, height: 0.0006 * at.noise(0.02) - 0.0006 * groove };
});
export const leather = paint((at) => {
  const color = mix('#4a2f1e', '#7a5436', 0.7 * step(0.005, 0, at.rim) + 0.3 * at.noise(0.02));
  return { color, rough: 0.68 - 0.2 * at.cells(0.0016), height: 0.00015 * at.cells(0.0016) };
});
export const wool = paint((at) => ({
  color: mix('#5a1f1c', '#37110f', at.noise(0.05)),
  rough: 0.95,
  fuzz: 0.6,
}));
export const brass = paint('#a8823f', { rough: 0.35, metal: 1 });
