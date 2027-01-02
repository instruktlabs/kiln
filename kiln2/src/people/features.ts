import { Box3, BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';
import { dir, Place } from '../forms/cover.js';
import type { V } from '../record/data.js';
import { random } from '../shapes/mesh.js';
import { bell, step } from './cranial.js';
import { sculpt } from './portrait.js';
import { surface } from './surface.js';

type Nose = {
  long?: number;
  wide?: number;
  out?: number;
  hump?: number;
  bridge?: number;
  tip?: number;
  up?: number;
  wing?: number;
};
export type Profile = {
  age?: number;
  female?: boolean;
  build?: number;
  weather?: number;
  tone?: string;
  iris?: string;
  nose?: Nose;
};
export const eyeLevel = 0.124;
export function features({ age = 36, female = false, build = 1, weather = 0.2, nose = {} }: Profile) {
  const { field, upperLid, lowerLid } = sculpt();
  const { tip = 0.021, wing = 0.011, bridge = 0.014, up = 12, hump = 0 } = nose;
  if (
    ![tip, wing, bridge, up, hump, age, weather, build, ...Object.values(nose)].every(Number.isFinite) ||
    Math.min(tip, wing, bridge, build) <= 0
  )
    throw Error('Use finite measurements for the face.');
  // Work around the ear canals at eye level. Use the finest cells across the eyelids and nostrils.
  const g = surface(
    {
      form: true,
      bounds: new Box3(new Vector3(-100, -128, -110), new Vector3(100, 124, 134)),
      sample: (x, y, z) => Math.min(y + 118, -field(x, y, z)),
    },
    5.7,
    [(v) => Math.abs(v) < 51, (v) => v > -84 && v < 24, (v) => v > 63],
  );
  const p = g.getAttribute('position'),
    colors: number[] = [];
  const blink: number[] = [],
    stern: number[] = [],
    smile: number[] = [];
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i);
    const side = Math.sign(x),
      a = Math.abs(x),
      u = a - 31.5;
    const front = step(60, 86, z),
      noseArea = front * step(25, 17, a) * step(12, 0, y) * step(-60, -46, y);
    const ridge = bell(y + 13, 20),
      dome = bell(y + 38, 9),
      root = bell(y + 42, 10) * bell(a - 14, 6);
    x +=
      noseArea *
      side *
      (ridge * (bridge * 1000 - 14) * 0.5 +
        dome * (tip * 1000 - 21) * 0.36 +
        root * (wing * 1000 - 11) +
        (nose.wide === undefined ? 0 : (nose.wide * 1000 - 38) * 0.5));
    z +=
      noseArea *
      (hump * 1000 * ridge +
        dome * (tip * 1000 - 21 + (nose.out === undefined ? 0 : nose.out * 1000 - 21)));
    y += noseArea * ((up - 12) * 0.24 * dome + (nose.long === undefined ? 0 : 51 - nose.long * 1000));
    x *= 1 + ((female ? -0.07 : 0) + (build - 1) * 0.17) * step(-20, -90, y);
    y -= Math.max(-1, Math.min(3, (age - 35) / 20)) * bell(y + 65, 30) * step(24, 52, a);
    const eyes = step(74, 82, z) * step(15, 10, Math.abs(u)),
      brow = front * bell(y - 16, 9) * bell(a - 23, 19),
      mouth = front * bell(y + 71, 15) * bell(a - 23, 13);
    const hi = upperLid(u),
      lo = lowerLid(u),
      lid = eyes * step(14, 5, Math.abs(y));
    const shut = lid * ((y > (hi + lo) / 2 ? -hi : -lo) - 1);
    y += shut * 0.29;
    z += 0.43 * lid;
    blink.push(0, shut * 0.00071, lid * 0.00083);
    stern.push(-side * brow * 0.001, -0.004 * brow - 0.0015 * mouth, 0.001 * brow);
    smile.push(side * 0.003 * mouth, 0.005 * mouth, -0.001 * mouth);
    const lip = front * bell(y + 70, 5) * step(26, 18, a),
      eye = eyes * bell(y, 10),
      blush = front * bell(a - 39, 18) * bell(y + 30, 13);
    const shadow = inside('beard', x * 0.001, y * 0.001, z * 0.001)
      ? 0.53
      : inside('scalp', x * 0.001, y * 0.001, z * 0.001)
        ? 0.3
        : 1;
    const crease =
      shadow - 0.25 * eye - 0.07 * weather * (0.5 + 0.5 * Math.sin(x * 19 + y * 23 + z * 43));
    colors.push(
      crease,
      crease * (1 - 0.31 * lip - 0.18 * blush),
      crease * (1 - 0.2 * lip - 0.16 * blush),
    );
    p.setXYZ(i, x * 0.001, y * 0.001 + eyeLevel, z * 0.001);
  }
  g.computeVertexNormals();
  g.setAttribute('color', new Float32BufferAttribute(colors, 3));
  return { g, blink, smile, stern };
}

type Zone = 'scalp' | 'beard' | 'brows' | 'lashes';
function inside(zone: Zone, x: number, y: number, z: number) {
  const a = Math.abs(x);
  switch (zone) {
    case 'scalp':
      return (
        y > -0.067 + 0.13 * step(-0.056, 0.079, z) + 0.013 * bell(a - 0.045, 0.017) &&
        (z < -0.035 || y > 0.018 || a < 0.065)
      );
    case 'beard':
      return (
        y < -0.031 &&
        y > -0.123 &&
        z > 0.013 &&
        y < -0.054 + 0.025 * step(0.033, 0.063, a) - 0.008 * bell(a - 0.028, 0.014) &&
        Math.abs(y + 0.07) > 0.011 * (1 - step(0.014, 0.027, a))
      );
    case 'brows':
      return (
        z > 0.077 &&
        a > 0.012 &&
        a < 0.049 &&
        Math.abs(y - 0.016 + 0.001 * ((a - 0.032) / 0.009) ** 2) < 0.0032
      );
    case 'lashes':
      return (
        z > 0.076 &&
        a > 0.018 &&
        a < 0.044 &&
        Math.abs(y - 0.004 + 0.001 * ((a - 0.032) / 0.007) ** 2) < 0.002
      );
  }
}
type Direction = V | Vector3 | string;
type Groom = {
  long: number | ((p: Place) => number);
  apart?: number;
  wide?: number;
  lift?: number;
  comb?: Direction;
  curl?: number;
  gather?: V;
  drawn?: boolean;
};
export type Patch = { kind: 'area'; g: BufferGeometry; zone: Zone };
export function groom({ zone, g }: Patch, opts: Groom) {
  const hair = new BufferGeometry(),
    pos: number[] = [],
    idx: number[] = [],
    color: number[] = [];
  const P = g.getAttribute('position'),
    N = g.getAttribute('normal'),
    rng = random(zone);
  const scalp = zone === 'scalp',
    fine = zone === 'brows' || zone === 'lashes';
  const apart = opts.apart ?? (scalp ? 0.008 : fine ? 0.0016 : 0.0026),
    wide = opts.wide ?? (scalp ? 0.013 : fine ? 0.0017 : 0.005);
  if (!(apart > 0 && wide > 0)) throw Error('Space hair by a positive amount.');
  const comb = dir(opts.comb ?? '-y');
  for (let i = 0; i < P.count; i++) {
    const start = new Vector3().fromBufferAttribute(P, i),
      normal = new Vector3().fromBufferAttribute(N, i);
    if (!inside(zone, start.x, start.y - eyeLevel, start.z)) continue;
    const cell =
      (Math.abs(start.x) < 0.051 ? 0.0019 : 0.0057) *
      (start.y < 0.148 && start.y > 0.04 ? 0.0019 : 0.0057);
    const count = Math.min(8, cell / apart ** 2);
    if (zone === 'beard' && start.z > 0.085 && start.y > 0.06 && Math.abs(start.x) < 0.023)
      normal.y = Math.max(normal.y, 0);
    if (zone === 'beard' && normal.z < -0.15) continue;
    const roots = Math.floor(count + rng());
    const origin = start.clone();
    for (let k = 0; k < roots; k++) {
      start.copy(origin);
      const length =
        (typeof opts.long === 'number' ? opts.long : opts.long(new Place(start))) * rng(0.72, 1.1);
      if (length <= 0) continue;
      const t = opts.gather ? new Vector3(...opts.gather).sub(start) : comb.clone();
      if (zone === 'beard' && start.y > 0.059 && start.z > 0.085) t.x += 1.15 * Math.sign(start.x);
      if (scalp) t.y -= 0.86 * step(0.19, 0.112, start.y);
      if (fine) t.x *= Math.sign(start.x);
      t.addScaledVector(normal, -normal.dot(t))
        .add(new Vector3(rng(-0.16, 0.16), rng(-0.1, 0.1), rng(-0.13, 0.13)))
        .normalize();
      const side = t.clone().cross(normal).normalize(),
        base = pos.length / 3;
      const shade = rng(0.56, 1.0),
        steps = scalp ? 5 : 2;
      start.addScaledVector(side, rng(-0.002, 0.002));
      for (let j = 0; j <= steps; j++) {
        const f = j / steps,
          d = length * f,
          point = start
            .clone()
            .addScaledVector(t, d)
            .addScaledVector(
              normal,
              -0.0008 + (opts.lift ?? length * 0.21) * Math.sin(f * 2.4) + d * 0.17,
            );
        if (scalp) {
          point.y -= f * f * length * 0.55;
          point.z += f * f * length * 0.24;
        }
        point.addScaledVector(side, (opts.curl ?? 0) * length * Math.sin(f * 5));
        const width = wide * (0.54 - 0.5 * f * f);
        for (const sign of [-1, 1]) {
          pos.push(
            ...point
              .clone()
              .addScaledVector(side, width * sign)
              .toArray(),
          );
          const c = shade * (0.78 + 0.22 * f);
          color.push(c, c, c);
        }
        const b = base + 2 * j;
        if (j) idx.push(b - 2, b - 1, b, b, b - 1, b + 1);
      }
    }
  }
  if (!idx.length) throw Error('No hair roots in this area. Choose closer spacing.');
  hair.setAttribute('position', new Float32BufferAttribute(pos, 3));
  hair.setAttribute('color', new Float32BufferAttribute(color, 3));
  hair.setIndex(idx);
  hair.computeVertexNormals();
  hair.userData.flat = true;
  return hair;
}
