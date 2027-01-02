// The whole head, from the sculpt to a scene: skin mesh, layout, openness, paint, eyes, hair, expressions. Millimetres inside, metres in the scene.
import './page.mjs';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { deserialize, serialize } from 'node:v8';
import * as THREE from 'three/webgpu';
import { collar, helmet, painted } from './armour.mjs';
import { eyePicture, eyeShapes, tearLine } from './eyes.mjs';
import { line, mix, step } from './field.mjs';
import { favour, flatten, trim } from './flatten.mjs';
import { follow, grow, lashes, scatter } from './hair.mjs';
import { EYE, PANE, sculpt } from './head.mjs';
import { blink, SMILE, shift, target } from './moves.mjs';
import { openness } from './openness.mjs';
import { personMove } from './persons.mjs';
import { places } from './places.mjs';
import { regions } from './regions.mjs';
import { noise, sheet } from './sheet.mjs';
import { skinOf } from './skinmesh.mjs';
import { hex, skinPaint } from './skinpaint.mjs';
export const MM = 0.001;
const here = (f) => new URL(f, import.meta.url);
export const keep = (name, files, extra, make, log = console.log) => {
  const h = createHash('sha1');
  for (const f of files) h.update(readFileSync(here(f)));
  const id = h.update(JSON.stringify(extra)).digest('hex').slice(0, 12),
    file = here(`./cache/${name}-${id}.bin`);
  if (existsSync(file)) {
    log(`${name} from the cache`);
    return deserialize(readFileSync(file));
  }
  const v = make();
  writeFileSync(file, serialize(v));
  return v;
};
/** A short mark of the numbers themselves. Caches ask for this: a list of files written by hand once left one out, and the face got other points' shade. */
export const mark = (...lists) => {
  const h = createHash('sha1');
  for (const a of lists)
    h.update(new Uint8Array(a.buffer ?? Float64Array.from(a).buffer, a.byteOffset ?? 0, a.byteLength));
  return h.digest('hex').slice(0, 16);
};
export const texture = (data, size, srgb) => {
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
};
const scaled = (g) => {
  const p = g.attributes.position;
  for (let i = 0; i < p.array.length; i++) p.array[i] *= MM;
  return g;
};
/** Everything up to the painted skin and the eyes. */
export function build({
  edge = 3.4,
  least = 0.6,
  rounds = 2,
  size = 1024,
  person = {},
  armour = false,
  log = console.log,
} = {}) {
  const head = sculpt(person),
    R = regions(head, person.hair),
    raw = skinOf(head, { edge, least, rounds, key: '{}', log }),
    s = trim(head, raw);
  const eyes = eyeShapes(),
    seats = [-1, 1].map((side) => head.straight([side * EYE.at[0], EYE.at[1], EYE.at[2]]));
  const others = seats.map((c) => ({
    positions: Float32Array.from(eyes.eye.g.attributes.position.array, (v, i) => v + c[i % 3]),
    indices: [...eyes.eye.g.index.array],
  }));
  const at = places(head),
    wear = armour ? { helmet: helmet(head, at, { log }), collar: collar(head, at, { log }) } : {};
  for (const w of Object.values(wear))
    others.push({
      positions: Float32Array.from(w.g.attributes.position.array),
      indices: [...w.g.index.array],
    });
  const from = mark(s.positions, s.normals, s.indices),
    O = keep(
      'open',
      ['./openness.mjs'],
      [from, others.map((o) => mark(o.positions, Uint32Array.from(o.indices)))],
      () => openness(s, others, { log }),
      log,
    );
  const F = keep(
    'flat',
    ['./flatten.mjs', './relax.mjs', './layout.mjs', './head.mjs'],
    [from, mark(O.open)],
    () => {
      const f = flatten(head, s, { log, seen: O.open });
      return {
        position: f.geometry.attributes.position.array,
        normal: f.geometry.attributes.normal.array,
        index: Uint32Array.from(f.geometry.index.array),
        flat: Float32Array.from(f.flat),
        chart: Int32Array.from(f.chart),
        from: Uint32Array.from(f.from),
        charts: f.charts.length,
      };
    },
    log,
  );
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(F.position, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(F.normal, 3));
  geometry.setIndex(new THREE.BufferAttribute(F.index, 1));
  const pull = (a) => Float32Array.from(F.from, (i) => a[i]),
    flat = favour({ flat: F.flat, chart: F.chart });
  const maps = sheet(
    {
      geometry,
      flat,
      chart: F.chart,
      extra: { open: pull(O.open), bend: pull(O.bend) },
      surface: skinPaint(head, R, person),
    },
    { size, log },
  );
  return {
    head,
    at,
    wear,
    R,
    skin: s,
    F,
    O,
    geometry,
    maps,
    eyes,
    seats,
    log,
    hair: hairs(head, R, s, person.hair, log, person),
  };
}
/** The same head as another person: the finished pieces of `b` moved to other measures. Layout, paint zones and targets stay as they are. */
export function asPerson(
  b,
  { measures = {}, size = 1, ...person },
  { px = b.maps.size, log = console.log } = {},
) {
  const t0 = performance.now(),
    R = regions(b.head, person.hair),
    move = personMove(b.head, measures, size),
    t = target(move, b.skin.positions, b.skin.normals, b.skin.indices),
    add = (a, d) => a.map((v, i) => v + d[i]),
    skin = { ...b.skin, positions: add(b.skin.positions, t.d), normals: add(b.skin.normals, t.dn) },
    pull = (a) => {
      const o = new Float32Array(b.F.from.length * 3);
      for (let i = 0; i < b.F.from.length; i++)
        for (let c = 0; c < 3; c++) o[i * 3 + c] = a[b.F.from[i] * 3 + c];
      return o;
    };
  const base = new THREE.BufferGeometry();
  base.setAttribute('position', new THREE.BufferAttribute(b.F.position, 3));
  base.setAttribute('normal', new THREE.BufferAttribute(b.F.normal, 3));
  base.setIndex(new THREE.BufferAttribute(b.F.index, 1));
  const of = (a) => Float32Array.from(b.F.from, (i) => a[i]),
    maps = sheet(
      {
        geometry: base,
        flat: favour({ flat: b.F.flat, chart: b.F.chart }),
        chart: b.F.chart,
        extra: { open: of(b.O.open), bend: of(b.O.bend) },
        surface: skinPaint(b.head, R, person),
      },
      { size: px, log },
    );
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(pull(skin.positions), 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(pull(skin.normals), 3));
  geometry.setAttribute('uv', base.attributes.uv);
  geometry.setIndex(base.index);
  const hair = hairs(b.head, R, b.skin, person.hair, log, person);
  for (const h of Object.values(hair)) {
    const P = h.positions.slice();
    for (let i = 0; i < P.length; i += 3)
      P.set(move(h.positions[i], h.positions[i + 1], h.positions[i + 2]), i);
    h.positions = P;
  }
  log(
    `another person in ${Math.round(performance.now() - t0)} ms, places go at most ${t.most.toFixed(1)} mm`,
  );
  return {
    ...b,
    maps,
    geometry,
    hair,
    wear: {},
    seats: b.seats.map((s) => move(...s)),
    size,
    still: true,
    warp: move,
  };
}
/** Everything that grows: brows, lashes, beard, head hair. Places say where and how thick; a comb says which way. */
export function hairs(
  head,
  R,
  skin,
  {
    dark = '#2b1c12',
    warm = '#4a3220',
    grey = '#9a948b',
    greys = 0.14,
    beard = {},
    top = {},
    brows = {},
  } = {},
  log = console.log,
  person0 = {},
) {
  const t0 = performance.now(),
    on = (region) => (X, Y, Z) => {
      const [x, y, z] = head.lean(X, Y, Z);
      return region(Math.abs(x), y, z);
    },
    D = hex(dark),
    W = hex(warm),
    G = hex(grey),
    tint = (share) => (a, b) =>
      a < share ? G.map((v, i) => mix(v, W[i], 0.35 * b)) : D.map((v, i) => mix(v, W[i], b)),
    side = (x) => Math.sign(x) || 1,
    out = {};
  const b = { count: 7600, long: 6, wide: 0.11, lift: 24, curl: 0.4, ...beard },
    h = { count: 13000, long: 19, wide: 0.36, lift: 18, curl: 0.2, ...top };
  const cut = person0.scar && line(person0.scar),
    whole = (region) => (X, Y, Z) => {
      if (cut && Z > 40) {
        const l = head.lean(X, Y, Z);
        if (cut.near(l[0], l[1], 3) && cut(l[0], l[1]).d < 1.5) return 0;
      }
      return region(X, Y, Z);
    };
  const browDir = ([X, Y, Z]) => {
    const [x, y] = head.lean(X, Y, Z),
      { t, d, side: s } = R.browLine(Math.abs(x), y),
      P = R.browLine.points,
      i = Math.min(P.length - 2, Math.floor(t * (P.length - 1))),
      dx = P[i + 1][0] - P[i][0],
      dy = P[i + 1][1] - P[i][1],
      l = Math.hypot(dx, dy),
      up = mix(1.1, -0.3, step(0, 0.5, t)) - 0.3 * s * d;
    return [side(X) * (dx / l - (dy / l) * up * 0.5), dy / l + up * 0.75, -0.35 * t];
  };
  out.brows = grow(
    head.field,
    scatter(skin, whole(on(R.brow)), { count: brows.count ?? 1500, gap: 0.28, seed: 11 }).roots,
    {
      comb: browDir,
      lift: 11,
      long: (p) => (brows.long ?? 6.8) * (0.55 + 0.85 * noise(p[0] * 4, p[1] * 4, p[2] * 4)),
      wide: brows.wide ?? 0.125,
      parts: 3,
      curl: 0.13,
      over: 0.22,
      colour: tint(greys * 0.6),
    },
  );
  const edge = [-1, 1].flatMap((s) => [...lashes(head, s, true), ...lashes(head, s, false)]);
  out.lashes = grow(head.field, edge, {
    long: (p, n, o) => o.long,
    wide: 0.12,
    parts: 4,
    curl: 0.05,
    free: true,
    tipWide: 0.1,
    lift: 0,
    colour: () => D.map((v) => v * 0.45),
  });
  if (b.count)
    out.beard = grow(
      head.field,
      scatter(
        skin,
        whole(
          on(
            (x, y, z) =>
              R.beard(x, y, z) *
              (0.55 + 0.9 * step(40, 24, x) * step(-122, -108, y) * step(-44, -50, y)),
          ),
        ),
        { count: b.count, gap: 0.55, seed: 5 },
      ).roots,
      {
        comb: ([X, Y, Z]) => {
          const x = Math.abs(X),
            lip = step(-62, -56, Y) * step(-44, -50, Y) + step(-70, -60, Y) * step(36, 28, x),
            chin = step(-84, -98, Y) * step(36, 20, x);
          return [
            side(X) * (0.75 * step(1, 7, x) * lip * step(-84, -74, Y) - 0.25 * chin * step(2, 12, x)),
            -1,
            0.35 * chin + 0.1,
          ];
        },
        lift: b.lift,
        long: (p) =>
          b.long *
          (0.45 + 0.9 * noise(p[0] * 5, p[1] * 5, p[2] * 5)) *
          (0.5 + 0.5 * step(-60, -95, p[1])) *
          mix(0.45, 1, R.beard(...[head.lean(...p)].map(([x, y, z]) => [Math.abs(x), y, z])[0])) *
          (1 - 0.25 * step(-84, -64, p[1]) * step(30, 20, Math.abs(p[0]))),
        wide: b.wide,
        parts: 3,
        curl: b.curl,
        clump: 0.7,
        tuft: 4,
        over: 0.3,
        colour: (a, c, p) =>
          tint(greys + 0.22 * step(-90, -104, p[1]) * step(30, 12, Math.abs(p[0])))(a, c),
      },
    );
  if (h.count)
    out.hair = grow(
      head.field,
      scatter(skin, on(R.scalp), { count: h.count, gap: 0.8, seed: 8 }).roots,
      {
        comb: ([X, Y, Z]) => {
          const top = step(45, 85, Y),
            wx = X - 13,
            wz = Z + 46,
            far = Math.hypot(wx, wz) + 1,
            turn = top * step(52, 14, far),
            base = [
              X * 0.012 * top + (0.15 * X) / (Math.abs(X) + 18) + 0.06 * top,
              mix(-1, -0.15, top),
              mix(-0.55, 0.9 * step(-60, -10, Z) - 0.5 * step(-10, -70, Z), top),
            ],
            whorl = [(0.55 * wx - 0.85 * wz) / far, -0.1, (0.55 * wz + 0.85 * wx) / far];
          return base.map((v, i) => mix(v, whorl[i], turn));
        },
        lift: h.lift,
        long: (p) => {
          const [x, y, z] = head.lean(...p),
            full = R.scalp(Math.abs(x), y, z);
          return (
            h.long *
            mix(0.42, 1, step(5, 75, p[1])) *
            mix(0.3, 1, full) *
            (0.7 + 0.6 * noise(p[0] * 0.23, p[1] * 0.23, p[2] * 0.23))
          );
        },
        wide: h.wide,
        parts: 3,
        curl: h.curl,
        clump: 1.2,
        tuft: 9,
        over: 0.5,
        colour: (a, c, p) => tint(greys * (0.08 + 0.55 * step(60, 10, p[1])))(a, 0.25 + 0.75 * c),
      },
    );
  for (const [k, v] of Object.entries(out))
    log(`${k}: ${v.count} strands, ${v.positions.length / 3} points, ${v.indices.length / 3} triangles`);
  log(`hair ${Math.round(performance.now() - t0)} ms`);
  return out;
}
/** The scene, in metres. look: what the materials are. */
export function scene(
  b,
  { sheen = 0.08, clear = 'glass', iris, noHair = false, eyePx = 512, moves = [] } = {},
) {
  const root = new THREE.Group();
  root.name = 'head';
  const g = scaled(b.geometry.clone()),
    orm = texture(b.maps.orm, b.maps.size);
  const skinMat = new THREE.MeshPhysicalMaterial({
    map: texture(b.maps.color, b.maps.size, true),
    roughnessMap: orm,
    metalnessMap: orm,
    aoMap: orm,
    normalMap: texture(b.maps.normal, b.maps.size),
    roughness: 1,
    metalness: 1,
    ior: 1.4,
    sheen,
    sheenRoughness: 0.45,
    sheenColor: new THREE.Color('#ffd9c4'),
  });
  skinMat.normalScale.set(1, -1);
  skinMat.name = 'skin';
  skinMat.sheenColor.multiplyScalar(sheen);
  skinMat.sheen = sheen ? 1 : 0; // a GLB has no number for the strength of the sheen: it must lie in the colour, or the file shows it at full strength
  const moving = b.looks
    ? b.looks
    : b.still
      ? []
      : [
          ['blink', blink(b.head)],
          ['smile', shift(b.head, SMILE, { more: [0.94, 1.06] })],
        ];
  const give = (mesh, positions, normals, indices, from) => {
    if (!moving.length) return;
    const G = mesh.geometry;
    G.morphAttributes.position = [];
    G.morphAttributes.normal = [];
    for (const [name, move] of moving) {
      const t = target(move, positions, normals, indices),
        spread = (a, k) => {
          const o = new Float32Array((from?.length ?? positions.length / 3) * 3);
          for (let i = 0; i < o.length / 3; i++) {
            const q = from ? from[i] : i;
            for (let c = 0; c < 3; c++) o[i * 3 + c] = a[q * 3 + c] * k;
          }
          return new THREE.BufferAttribute(o, 3);
        };
      const P = spread(t.d, MM),
        N = spread(t.dn, 1);
      P.name = N.name = name;
      G.morphAttributes.position.push(P);
      G.morphAttributes.normal.push(N);
      b.log(`${name} on ${mesh.name}: ${t.moved} points move, at most ${t.most.toFixed(2)} mm`);
    }
    G.morphTargetsRelative = true;
    mesh.updateMorphTargets();
  };
  const skin = new THREE.Mesh(g, skinMat);
  skin.name = 'skin';
  root.add(skin);
  give(skin, b.skin.positions, b.skin.normals, b.skin.indices, b.F.from);
  const hairMat = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.55,
    metalness: 0,
    specularIntensity: 0.35,
    side: THREE.DoubleSide,
  });
  hairMat.name = 'hair';
  for (const [name, h] of Object.entries(b.hair ?? {})) {
    if (noHair && (name === 'hair' || noHair === name)) continue;
    if (!h.positions.length) continue;
    const G = new THREE.BufferGeometry();
    G.setAttribute(
      'position',
      new THREE.BufferAttribute(
        h.positions.map((v) => v * MM),
        3,
      ),
    );
    G.setAttribute('normal', new THREE.BufferAttribute(h.normals, 3));
    G.setAttribute(
      'color',
      new THREE.BufferAttribute(
        Uint16Array.from({ length: (h.colours.length / 3) * 4 }, (_, i) =>
          i % 4 === 3
            ? 65535
            : Math.round(65535 * Math.min(1, Math.max(0, h.colours[(i >> 2) * 3 + (i % 4)]))),
        ),
        4,
        true,
      ),
    ); /* 8 bytes a point in place of 12 */
    G.setIndex(new THREE.BufferAttribute(h.indices, 1));
    const m = new THREE.Mesh(G, hairMat);
    m.name = name;
    root.add(m);
    if (name === 'hair' || !moving.length) continue;
    G.morphAttributes.position = moving.map(([n, move]) => {
      const d = follow(move, h);
      let most = 0;
      for (let i = 0; i < d.length; i++) {
        if (Math.abs(d[i]) < 1e-4) d[i] = 0;
        d[i] *= MM;
        most = Math.max(most, Math.abs(d[i]));
      }
      const a = new THREE.BufferAttribute(d, 3);
      a.name = n;
      return a;
    });
    G.morphTargetsRelative = true;
    m.updateMorphTargets();
  }
  for (const [name, w] of Object.entries(b.wear ?? {})) {
    const px = b.maps.size,
      m = painted({ ...w, g: w.g.clone() }, px, b.log),
      G = w.g.clone();
    G.setAttribute('uv', new THREE.BufferAttribute(m.uv, 2));
    const o = texture(m.orm, px),
      M = new THREE.MeshStandardMaterial({
        map: texture(m.color, px, true),
        roughnessMap: o,
        metalnessMap: o,
        normalMap: texture(m.normal, px),
        roughness: 1,
        metalness: 1,
        side: name === 'helmet' ? THREE.DoubleSide : THREE.FrontSide,
      });
    M.normalScale.set(1, -1);
    M.name = name;
    const mesh = new THREE.Mesh(scaled(G), M);
    mesh.name = name;
    root.add(mesh);
  }
  const clearMat =
    clear === 'glass'
      ? new THREE.MeshPhysicalMaterial({
          color: '#ffffff',
          roughness: 0.08,
          transmission: 1,
          thickness: 0,
          ior: 1.376,
        })
      : new THREE.MeshPhysicalMaterial({
          color: '#ffffff',
          roughness: 0.03,
          transparent: true,
          opacity: 0.12,
          ior: 1.376,
        });
  clearMat.name = 'clear';
  for (const [n, side] of [-1, 1].entries()) {
    const pic = eyePicture(eyePx, side, { R: b.eyes.eye.R, iris, lids: b.head }),
      eo = texture(pic.orm, eyePx),
      m = new THREE.MeshStandardMaterial({
        map: texture(pic.color, eyePx, true),
        roughnessMap: eo,
        metalnessMap: eo,
        aoMap: eo,
        roughness: 1,
        metalness: 1,
      });
    m.name = side < 0 ? 'right eye' : 'left eye';
    const ball = new THREE.Mesh(scaled(b.eyes.eye.g.clone()), m),
      pane = new THREE.Mesh(scaled(b.eyes.pane.g.clone()), clearMat),
      one = new THREE.Group();
    one.name = side < 0 ? 'eye right' : 'eye left';
    ball.name = `${one.name} ball`;
    pane.name = `${one.name} window`;
    pane.userData.noShadow = true;
    one.add(ball, pane);
    one.position.set(...b.seats[n].map((v) => v * MM));
    one.scale.setScalar(b.size ?? 1);
    one.lookAt(new THREE.Vector3(0, 0.0, 1.6));
    root.add(one);
    const tg = tearLine(b.head, side);
    if (b.warp) {
      const a = tg.attributes.position.array;
      for (let i = 0; i < a.length; i += 3) a.set(b.warp(a[i], a[i + 1], a[i + 2]), i);
    }
    const tp = tg.attributes.position.array.slice(),
      tear = new THREE.Mesh(scaled(tg), clearMat);
    tear.name = `tears ${side < 0 ? 'right' : 'left'}`;
    tear.userData.noShadow = true;
    root.add(tear);
    give(tear, tp, tg.attributes.normal.array, [...tg.index.array]);
  }
  return root;
}
export const VIEWS = {
  kfront: { from: [0, 0.02, 1], at: [0, -0.006, 0.02], high: 0.345 },
  kquarter: { from: [0.72, 0.05, 0.85], at: [0, -0.006, 0.01], high: 0.345 },
  kside: { from: [1, 0.02, 0.02], at: [0, -0.006, 0.0], high: 0.345 },
  close: { from: [0.3, 0.04, 1], at: [0.002, -0.004, 0.08], high: 0.1 },
  nose: { from: [0.45, -0.25, 1], at: [0, -0.038, 0.1], high: 0.06 },
  front: { from: [0, 0.02, 1], at: [0, -0.02, 0.03], high: 0.285 },
  quarter: { from: [0.72, 0.05, 0.85], at: [0, -0.02, 0.02], high: 0.285 },
  left: { from: [-0.72, 0.05, 0.85], at: [0, -0.02, 0.02], high: 0.285 },
  side: { from: [1, 0.02, 0.02], at: [0, -0.02, 0.015], high: 0.285 },
  below: { from: [0.35, -0.6, 1], at: [0, -0.03, 0.05], high: 0.25 },
  eyes: { from: [0.18, 0.02, 1], at: [0, 0.003, 0.085], high: 0.085 },
  mouth: { from: [0.35, -0.02, 1], at: [0, -0.055, 0.095], high: 0.1 },
  ear: { from: [1, 0.05, 0.3], at: [0.075, -0.012, -0.012], high: 0.1 },
  eyeside: { from: [0.9, 0.1, 1], at: [0.0315, 0.002, 0.083], high: 0.05 },
  eye: { from: [0.25, 0.02, 1], at: [0.0315, 0, 0.085], high: 0.045 },
  face: { from: [0.38, 0.03, 1], at: [0.004, -0.02, 0.06], high: 0.19 },
};
