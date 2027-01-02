import { Box3, Vector3 } from 'three';
import { Place, vec } from '../forms/cover.js';
import { clamp } from '../forms/curve.js';
import { egg, type Field, limb, strand } from '../forms/field.js';
import type { V } from '../record/data.js';

// Fields far from a sample cannot contribute at a smooth junction.
// Retain the support of the blend and one cell of interpolation margin.
function blend(k: number, ...items: (Field | Field[])[]): Field {
  const forms = items.map((p) => (Array.isArray(p) ? blend(0, ...p) : p));
  const bounds = new Box3();
  for (const f of forms) bounds.union(f.bounds);
  bounds.expandByScalar(k * 0.5);
  const pad = k + 0.03;
  return {
    form: true,
    bounds,
    sample(x, y, z) {
      let d = -1;
      for (let i = 0; i < forms.length; i++) {
        const f = forms[i],
          { min, max } = f.bounds;
        if (
          x < min.x - pad ||
          x > max.x + pad ||
          y < min.y - pad ||
          y > max.y + pad ||
          z < min.z - pad ||
          z > max.z + pad
        )
          continue;
        const v = f.sample(x, y, z);
        const h = Math.max(0, k - Math.abs(d - v));
        d = Math.max(d, v) + (h ? (h * h) / (4 * k) : 0);
      }
      return d;
    },
  };
}
type Slice = [Place, number, number, number];
interface Link {
  start: Place;
  end: Place;
  long: number;
  along: (s: number) => Place;
}
export interface Segment extends Link {
  name: string;
  parent?: Segment | undefined;
}
export function link(name: string, a: Place, b: Place, parent?: Segment): Segment {
  return {
    name,
    parent,
    start: a,
    end: b,
    long: a.distanceTo(b),
    along(s: number) {
      return new Place(vec(a).lerp(b, s), vec(b).sub(a).normalize());
    },
  };
}
const point = (x: number, y: number, z: number) => new Place(new Vector3(x, y, z));
function mirror(f: Field): Field {
  const bounds = f.bounds.clone();
  bounds.min.x = -f.bounds.max.x;
  bounds.max.x = -f.bounds.min.x;
  return { form: true, bounds, sample: (x, y, z) => f.sample(-x, y, z) };
}
function loft(rows: Slice[], { square = 2, ends = [0.02, 0.02] } = {}): Field {
  const bounds = new Box3();
  const alongY = Math.abs(rows[0][0].y - rows[1][0].y) > Math.abs(rows[0][0].z - rows[1][0].z);
  const axis = alongY ? 'y' : 'z';
  if (rows[0][0][axis] > rows[1][0][axis]) rows.reverse();
  for (const [p, a, b, c] of rows)
    bounds.union(new Box3(vec(p), vec(p)).expandByScalar(Math.max(a, b, c, ...ends)));
  return {
    form: true,
    bounds,
    sample(x, y, z) {
      const s = alongY ? y : z;
      let i = 1;
      while (i < rows.length - 1 && s > rows[i][0][axis]) i++;
      const [p, a, b, c] = rows[i - 1],
        [q, d, e, f] = rows[i];
      const t = clamp((s - p[axis]) / (q[axis] - p[axis]), 0, 1);
      const dx = x - p.x - (q.x - p.x) * t,
        h = alongY ? z - p.z - (q.z - p.z) * t : y - p.y - (q.y - p.y) * t;
      const w = a + (d - a) * t,
        r = h > 0 ? b + (e - b) * t : c + (f - c) * t;
      const cap = s < p[axis] ? (p[axis] - s) / ends[0] : Math.max(0, s - q[axis]) / ends[1];
      return (
        (1 - (Math.abs(dx / w) ** square + Math.abs(h / r) ** square + cap ** square) ** (1 / square)) *
        Math.min(w, r)
      );
    },
  };
}
function fingers(wrist: Place, fore: Segment, links: Segment[]) {
  const at = (x: number, y: number, z: number) => wrist.move([x, y, z]);
  const palm = link('palm', wrist, at(0.093, 0.003, 0.004), fore);
  links.push(palm);
  const finger = (name: string, knuckle: Place, way: V, long: V, r: number, curls: V, up = 0) => {
    const bones: Segment[] = [];
    const direction = vec(way).normalize(),
      axis = direction
        .clone()
        .cross(new Vector3(0, -Math.cos(up), -Math.sin(up)))
        .normalize();
    let a = knuckle;
    for (let i = 0; i < 3; i++) {
      direction.applyAxisAngle(axis, (curls[i] * Math.PI) / 180);
      const b = a.go(direction, long[i]);
      const f = link(name + '_' + i, a, b, bones[i - 1] ?? palm);
      links.push(f);
      bones.push(f);
      a = b;
    }
    const [near, mid, tip] = bones;
    const thick = [1.04, 0.97, 1, 0.87, 0.87, 0.8];
    const shaft = bones.flatMap((b, i) =>
      [0, 0.5].map((s, k): [Place, number] => [b.along(s), thick[2 * i + k] * r]),
    );
    const pad = (b: Segment, d: number, rx: number, ry: number, rz: number) =>
      egg(b.along(0.5).move([0, -d * r * Math.cos(up), -d * r * Math.sin(up)]), [
        rx * b.long,
        ry * r,
        rz * r,
      ]);
    const flesh = blend(
      0.004,
      strand([...shaft, [tip.along(0.84), 0.6 * r]]),
      pad(near, 0.36, 0.38, 0.66, 0.84),
      pad(mid, 0.3, 0.36, 0.6, 0.76),
      pad(tip, 0.18, 0.5, 0.58, 0.8),
    );
    return { near, mid, tip, flesh, back: knuckle.move([0, 0.006, 0]) };
  };
  const fingers = [
    finger('index', at(0.09, 0, 0.026), [1, 0, 0.11], [0.045, 0.026, 0.021], 0.0101, [9, 15, 9]),
    finger('middle', at(0.094, 0.003, 0.004), [1, 0, 0.02], [0.05, 0.031, 0.022], 0.0104, [12, 18, 9]),
    finger('ring', at(0.088, 0.001, -0.017), [1, 0, -0.08], [0.047, 0.029, 0.022], 0.0097, [15, 21, 9]),
    finger(
      'little',
      at(0.078, -0.004, -0.036),
      [1, 0, -0.22],
      [0.037, 0.021, 0.02],
      0.0085,
      [18, 24, 9],
    ),
  ];
  const [index] = fingers;
  const thumb = finger(
    'thumb',
    at(0.02, -0.009, 0.022),
    [0.74, -0.28, 0.61],
    [0.046, 0.034, 0.027],
    0.0116,
    [0, 10, 12],
    (58 * Math.PI) / 180,
  );
  const all = [...fingers, thumb];
  const inner = blend(
    0.014,
    ...fingers.map((f, i) => limb(at(0.012, 0, 0.013 - 0.009 * i), f.near.start, 0.0145, 0.0116)), // a ray to each knuckle
    ...fingers.map((f, i) => limb(at(0.03, 0.0095, 0.008 - 0.005 * i), f.back, 0.0032, 0.0062)), // and its tendon
    egg(at(0.004, 0.004, 0), [0.03, 0.0135, 0.024]), // the small bones of the wrist, then the two balls of the hand
    limb(at(0.016, -0.01, 0.016), thumb.near.along(0.9), 0.0165, 0.012),
    limb(at(0.014, -0.008, -0.019), at(0.066, -0.012, -0.036), 0.0145, 0.0105),
    strand([
      [thumb.near.along(0.6), 0.0125], // the muscle that pulls the thumb in: it swells and fills the closed hand
      [at(0.061, -0.0105, 0.034), 0.0125],
      [at(0.081, -0.006, 0.0235), 0.0115],
    ]),
    strand([
      [thumb.near.along(0.95), 0.0092], // and the web in front of it, which folds into the gap between thumb and finger
      [at(0.07, -0.0115, 0.037), 0.0085],
      [index.near.along(0.26), 0.0088],
    ]),
    strand(fingers.map((f) => [f.near.along(0.3).move([0, -0.004, 0]), 0.008])),
  );
  const own = all.map((f) => f.flesh);
  const flesh = blend(0.009, inner, own); // `own` is a list: they flow into the palm, but not into each other

  return { palm, flesh };
}
function arm(collar: Segment, links: Segment[]) {
  const shoulder = collar.end,
    long = 0.555;
  const upper = link('upper', shoulder, shoulder.move([0.54 * long, 0, 0]), collar);
  const fore = link('fore', upper.end, upper.end.move([0.46 * long, 0, 0]), upper);
  links.push(upper, fore);
  const hand = fingers(fore.end, fore, links);
  const at = (s: number, y: number, z: number) =>
    (s < 1 ? upper.along(s) : fore.along(s - 1)).move([0, y / 1000, z / 1000]);
  const muscle = (...rows: [number | Place, number, number, number][]) =>
    strand(
      rows.map(([s, y, z, r]) => [
        typeof s === 'number' ? at(s, y, z) : s.move([0, y / 1000, z / 1000]),
        r / 1000,
      ]),
    );
  const top = shoulder.move([-0.054 * long, 0, 0]); // the cap of the shoulder starts here, on whatever the arm hangs on
  const muscles = blend(
    0.013,
    muscle([0, 0, 0, 41], [0.5, 0, 0, 34], [0.99, 0, 0, 33]), // what lies close to the bone
    muscle(
      [0.94, 0, 2, 32],
      [1.1, 0, 2, 34.5],
      [1.3, 0, 2, 30.5],
      [1.6, 0, 1, 21.5],
      [1.96, 0, 1, 15.5],
    ), // and fills the forearm under its muscles
    muscle([top, 19, 18, 21], [0.12, 30, 32, 27], [0.4, 30, 14, 10]), // the cap of the shoulder
    muscle([top, 24, 0, 20], [0.12, 44, 2, 30], [0.42, 34, 4, 10]),
    muscle([top, 19, -20, 21], [0.12, 30, -32, 27], [0.4, 28, -8, 10]),
    muscle([0.12, 6, 30, 14], [0.55, 7, 37, 24], [0.86, 4, 26, 12], [1.08, 6, 16, 6]), // bends it
    muscle([0.12, -14, 26, 13], [0.55, -12, 36, 24], [0.86, -2, 25, 12], [1.08, 4, 15, 6]),
    muscle([0.48, 22, 12, 14], [0.76, 20, 13, 19], [1.02, 6, 14, 12]),
    muscle([0.1, 16, -30, 18], [0.42, 20, -36, 23], [0.74, 10, -24, 12], [0.98, 0, -22, 9]), // straightens it
    muscle([0.04, -12, -30, 21], [0.46, -14, -37, 26], [0.78, -6, -25, 13], [0.98, 0, -22, 9]),
    muscle([0.5, -26, -16, 14], [0.76, -24, -16, 17], [0.96, -12, -20, 9]),
    muscle([0.74, 20, 12, 11], [1.08, 22, 26, 20], [1.4, 12, 26, 14], [1.86, 1, 18, 7]), // lifts the hand
    muscle([0.86, 25, 2, 11], [1.18, 31, 10, 18], [1.46, 21, 9, 12], [1.9, 11, 6, 6]),
    muscle([0.94, 26, -6, 10], [1.22, 29, -10, 17], [1.5, 20, -6, 13], [1.9, 12, -4, 6]),
    muscle(
      [0.84, -20, 0, 8],
      [1, -27, 7, 14],
      [1.18, -28, 15, 19],
      [1.46, -18, 13, 13],
      [1.9, -12, 7, 6],
    ), // closes it
    muscle(
      [0.84, -20, -6, 8],
      [1, -28, -5, 14],
      [1.22, -31, -6, 20],
      [1.5, -20, -8, 14],
      [1.9, -10, -12, 7],
    ),
    muscle([1, -4, -17, 19], [1.4, 0, -19, 17], [1.96, 4, -16.5, 12.5]), // the two bones of the forearm
    muscle([1.06, 10, 6, 16], [1.97, 0, 14.5, 15.5]),
    egg(at(0.99, 26, -4), [0.02, 0.011, 0.014]), // the bony sides of the elbow
    egg(at(0.99, -28, -6), [0.02, 0.012, 0.014]),
    egg(fore.along(-0.02).move([0, 0, -0.024]), [0.024, 0.016, 0.014]), // its point, which goes with the forearm
    egg(fore.along(0.955).move([0, 0.01, -0.019]), [0.013, 0.01, 0.01]), // and the knob on the back of the wrist
  );

  return { upper, fore, hand, flesh: blend(0.014, muscles, hand.flesh) };
}
function leg(hips: Segment, links: Segment[]) {
  const hip = point(0.092, 0.94, 0),
    thigh = link('thigh', hip, hip.move([0.004, -0.44, 0.004]), hips);
  const shin = link('shin', thigh.end, thigh.end.move([0.004, -0.42, -0.012]), thigh);
  const foot = link('foot', shin.end, shin.end.move([0.016, -0.054, 0.134]), shin);
  const toes = link('toes', foot.end, foot.end.move([0.006, -0.012, 0.062]), foot);
  links.push(thigh, shin, foot, toes);
  const at = (s: number, x: number, z: number) =>
    (s < 1 ? thigh.along(s) : shin.along(s - 1)).move([x / 1000, 0, z / 1000]);
  const muscle = (...rows: [number | Place, number, number, number][]) =>
    strand(rows.map(([s, x, z, r]) => [typeof s === 'number' ? at(s, x, z) : s, r / 1000]));
  const mm = (b: Link, rows: number[][]): Slice[] =>
    rows.map(([s, x, z, ...r]) => [
      b.along(s).move([x / 1000, 0, z / 1000]),
      r[0] / 1000,
      r[1] / 1000,
      r[2] / 1000,
    ]);
  const long = [
    loft(
      mm(thigh, [
        [-0.05, -2, -2, 75, 77, 75],
        [0.1, 3, -2, 86, 90, 85],
        [0.28, 4, 2, 84, 92, 85],
        [0.5, 3, 4, 74, 83, 74],
        [0.72, 2, 3, 60, 65, 59],
        [0.9, 0, 1, 49, 47, 47],
        [1.03, 0, 0, 47, 42, 44],
      ]),
    ),
    loft(
      mm(shin, [
        [-0.03, 0, 0, 47, 42, 45],
        [0.1, 0, -2, 46, 39, 49],
        [0.28, 1, -4, 48, 37, 60],
        [0.45, 1, -4, 43, 35, 55],
        [0.62, 1, -3, 34, 32, 42],
        [0.8, 0, -3, 28, 29, 33],
        [0.93, 0, -2, 28, 31, 34],
        [1.02, 0, 0, 30, 34, 34],
      ]),
    ),
  ];
  const muscles = [
    muscle([0.02, 16, 42, 24], [0.3, 6, 56, 36], [0.6, 2, 46, 32], [0.84, 0, 36, 15]), // stretches the knee: in the middle, outside, and the drop inside
    muscle([0.14, 40, 14, 32], [0.45, 38, 20, 40], [0.74, 29, 22, 31], [0.94, 22, 24, 14]),
    muscle([0.42, -22, 26, 26], [0.68, -28, 22, 29], [0.84, -28, 18, 26], [1, -23, 18, 12]),
    muscle([0.08, -30, -6, 38], [0.26, -30, -4, 40], [0.5, -28, -6, 25], [0.9, -30, -12, 12]), // inside, high up
    muscle(
      [0.1, 2, -32, 36],
      [0.42, 18, -38, 35],
      [0.72, 24, -32, 22],
      [0.96, 31, -26, 9],
      [1.08, 32, -14, 8],
    ), // bends it: two ropes that end beside the hollow of the knee
    muscle(
      [0.1, -12, -32, 36],
      [0.42, -16, -38, 35],
      [0.72, -22, -33, 22],
      [0.96, -29, -27, 9],
      [1.1, -25, -10, 8],
    ),
    muscle(
      [0.9, -18, -24, 14],
      [1.1, -20, -36, 26],
      [1.26, -22, -43, 32],
      [1.44, -16, -40, 22],
      [1.64, -5, -36, 11],
    ), // the calf, the inner half longer
    muscle(
      [0.9, 18, -24, 14],
      [1.08, 19, -36, 25],
      [1.22, 21, -42, 30],
      [1.38, 15, -40, 21],
      [1.58, 4, -36, 10],
    ),
    muscle(
      [1.15, 0, -28, 32],
      [1.42, 2, -30, 33],
      [1.66, 0, -28, 18],
      [1.84, 0, -32, 11],
      [1.97, 0, -38, 13],
    ), // and the cord to the heel
    muscle(
      [1.04, 16, 24, 15],
      [1.24, 19, 20, 23],
      [1.5, 13, 20, 18],
      [1.8, 0, 25, 8],
      [1.97, -8, 27, 7],
    ), // beside the shin, lifts the foot
    muscle([1.08, 31, 0, 16], [1.3, 31, -4, 20], [1.58, 26, -8, 15], [1.88, 25, -18, 8]),
  ];
  const small = [
    muscle([1.1, -6, 33, 10], [1.35, -9, 30, 9], [1.7, -9, 26, 8], [1.94, -14, 23, 8]), // the edge of the shin
    egg(shin.along(-0.016).move([0, 0, 0.04]), [0.027, 0.013, 0.023]), // the cap of the knee, which goes with half of the bend
    muscle(
      [0.88, 0, 34, 12],
      [shin.along(0.01).move([0, 0, 0.037]), 0, 0, 12],
      [1.07, 0, 36, 10],
      [1.13, -2, 37, 10],
    ),
    egg(at(0.99, -24, 2), [0.034, 0.034, 0.027]), // the two knobs of the thigh bone, and the head of the thin bone below
    egg(at(0.99, 24, 0), [0.034, 0.032, 0.026]),
    egg(at(1.085, 34, -8), [0.018, 0.015, 0.012]),
    egg(at(1.975, -26, 3), [0.019, 0.017, 0.013]), // the ankles: inside higher and further to the front
    egg(at(2.01, 28, -9), [0.021, 0.014, 0.012]),
  ];
  // The foot by its sections from the heel to the ball: half as wide, then how far up and down. On the floor at 0.
  const on = (b: Link) => (x: number, y: number, z: number) =>
    b.start.move([(x + 16) / 1000 - b.start.x, y / 1000 - b.start.y, z / 1000 - b.start.z]);
  const [F, T] = [on(foot), on(toes)];
  const base = loft(
    (
      [
        [F(82, 33, -52), 27, 30, 27],
        [F(82, 34, -38), 31, 40, 33],
        [F(83, 34, -8), 32, 54, 32],
        [F(86, 34, 32), 32, 48, 27],
        [F(91, 33, 68), 37, 32, 24],
        [F(97, 27, 102), 45, 20, 25],
        [F(101, 21, 130), 48, 14, 20],
        [F(103, 17, 148), 44, 11, 16],
      ] as Slice[]
    ).map(([p, a, b, c]): Slice => [p, a / 1000, b / 1000, c / 1000]),
    { square: 2.5, ends: [0.012, 0.012] },
  );
  const ray = (rows: [Place, number][]) => strand(rows.map(([p, r]) => [p, r / 1000]));
  const rays = [
    ray([
      [F(74, 56, 40), 15],
      [F(68, 34, 96), 15],
      [F(65, 22, 130), 18],
    ]), // the high inner edge
    ray([
      [F(104, 40, 40), 14],
      [F(124, 20, 92), 14],
      [F(138, 16, 118), 14],
    ]), // and the low outer one
    ray([
      [F(83, 76, 22), 9],
      [F(80, 52, 62), 6],
      [F(72, 36, 112), 5],
    ]), // the cord to the big toe
    egg(F(82, 26, -44), [0.028, 0.03, 0.029]),
    ray([
      [T(74, 13, 172), 9],
      [T(93, 12, 167), 8.5],
      [T(110, 11, 159), 8],
      [T(128, 10, 145), 7.5],
    ]), // between the toes
  ];
  const ends = [
    [
      [67, 20, 132, 16],
      [68, 18, 160, 14],
      [71, 15, 186, 13.5],
      [73, 13, 199, 10],
    ],
    [
      [86, 19, 136, 11],
      [89, 22, 160, 9],
      [92, 13, 184, 9],
      [93, 10.5, 192, 7.5],
    ],
    [
      [101, 17, 134, 10.5],
      [104, 20, 154, 8.6],
      [108, 12, 175, 8.6],
      [109, 9.8, 182, 7.2],
    ],
    [
      [115, 15, 129, 10.5],
      [118, 17, 146, 8.3],
      [123, 11, 163, 8.4],
      [124, 9.4, 169, 7],
    ],
    [
      [129, 14, 119, 11],
      [133, 14, 134, 8.6],
      [136, 10.5, 148, 8.6],
      [137, 9.6, 153, 7.2],
    ],
  ].map((rows) => ray(rows.map(([x, y, z, r]) => [T(x, y, z), r])));
  const flesh = blend(
    0.006,
    blend(
      0.014,
      blend(0.022, ...long, ...muscles, base, ...rays.slice(0, 2)),
      ...small,
      ...rays.slice(2),
    ),
    ends,
  ); // the toes flow into the foot, but not into each other

  return { thigh, shin, foot, toes, flesh };
}
export function anatomy() {
  const hips = link('hips', point(0, 0.96, 0), point(0, 1.07, 0));
  const waist = link('waist', hips.end, point(0, 1.22, 0), hips);
  const chest = link('chest', waist.end, point(0, 1.49, 0), waist);
  const neck = link('neck', chest.end, point(0, 1.54, 0), chest);
  const collar = link('collar', point(0.02, 1.462, 0.034), point(0.183, 1.434, -0.01), chest);
  const side = [collar],
    left = arm(collar, side),
    own = leg(hips, side);
  const twin = new Map<Segment, Segment>();
  const flip = (p: Place) => point(-p.x, p.y, p.z);
  for (const b of side)
    twin.set(
      b,
      link(
        'right_' + b.name,
        flip(b.start),
        flip(b.end),
        b.parent ? (twin.get(b.parent) ?? b.parent) : undefined,
      ),
    );
  const links = [hips, waist, chest, neck, ...side, ...twin.values()];
  const H = (x: number, y: number, z: number) => point(x / 1000, y / 1000, z / 1000),
    C = H,
    W = H;
  const at = (b: Link, s: number, y: number, z: number) => b.along(s).move([0, y / 1000, z / 1000]);
  const mm = (rows: Slice[]) => rows.map(([p, a, b, c]): Slice => [p, a / 1000, b / 1000, c / 1000]);
  const trunk = loft(
    mm([
      [H(0, 872, 4), 92, 66, 58],
      [H(0, 915, 0), 144, 88, 80],
      [H(0, 965, 0), 160, 97, 88],
      [H(0, 1030, 0), 151, 99, 86],
      [W(0, 1115, 0), 136, 97, 78],
      [W(0, 1195, 0), 144, 103, 88],
      [C(0, 1290, 0), 158, 110, 108],
      [C(0, 1365, 0), 156, 102, 118],
      [C(0, 1425, 0), 132, 78, 112],
      [C(0, 1468, 0), 96, 46, 94],
      [C(0, 1500, -8), 70, 43, 70],
      [C(0, 1535, -4), 62, 46, 64],
    ]),
    { square: 2.25, ends: [0.05, 0.012] },
  );

  // Then the muscles of one half, as long low strands from bone to bone.
  const muscle = (...rows: [Place, number][]) => strand(rows.map(([p, r]) => [p, r / 1000]));
  const half = [
    muscle([C(60, 1420, -14), 62], [C(132, 1432, -12), 58], [at(left.upper, 0.08, -2, 0), 46]), // what lies between the neck and the shoulder
    muscle(
      [C(30, 1428, 52), 20],
      [C(88, 1408, 66), 27],
      [C(146, 1408, 42), 27],
      [at(left.upper, 0.24, -4, 18), 13],
    ), // the breast, in three parts
    muscle(
      [C(34, 1368, 78), 27],
      [C(92, 1352, 83), 33],
      [C(148, 1382, 50), 29],
      [at(left.upper, 0.26, -6, 17), 13],
    ),
    muscle(
      [C(36, 1318, 87), 22],
      [C(92, 1310, 84), 30],
      [C(142, 1350, 54), 28],
      [at(left.upper, 0.26, -8, 16), 12],
    ),
    muscle(
      [C(22, 1510, -46), 21],
      [C(60, 1490, -42), 29],
      [C(116, 1470, -34), 26],
      [C(166, 1460, -20), 17],
    ), // from the neck to the shoulder
    muscle([C(12, 1250, -74), 18], [C(46, 1340, -90), 26], [C(94, 1426, -74), 24]),
    muscle(
      [C(74, 1330, -84), 24],
      [C(114, 1380, -80), 34],
      [at(left.upper, 0.02, 0, -24), 21],
      [at(left.upper, 0.14, 2, -20), 12],
    ), // on the blade of the shoulder
    muscle(
      [C(78, 1292, -72), 24],
      [C(124, 1340, -66), 32],
      [at(left.upper, 0.05, -14, -22), 21],
      [at(left.upper, 0.2, -12, -12), 10],
    ),
    muscle(
      [W(44, 1090, -56), 20],
      [W(92, 1180, -52), 32],
      [C(122, 1282, -38), 37],
      [C(142, 1352, -28), 31],
      [at(left.upper, 0.18, -12, -8), 11],
    ), // the broad one of the back
    muscle(
      [H(30, 985, -66), 22],
      [W(34, 1085, -58), 28],
      [C(36, 1230, -70), 28],
      [C(34, 1400, -90), 20],
    ), // beside the spine
    muscle(
      [C(44, 1262, 76), 24],
      [W(44, 1180, 76), 28],
      [W(42, 1090, 72), 29],
      [H(36, 985, 72), 26],
      [H(18, 905, 62), 17],
    ), // the belly
    muscle(
      [C(136, 1230, 14), 26],
      [W(112, 1140, 18), 36],
      [H(120, 1052, 26), 32],
      [H(104, 1010, 50), 20],
    ), // the flank, over the edge of the hip bone
    muscle(
      [H(34, 1016, -56), 30],
      [H(70, 956, -58), 62],
      [own.thigh.along(0.1).move([-0.012, 0, -0.058]), 54],
      [own.thigh.along(0.26).move([0.03, 0, -0.03]), 30],
    ), // what he sits on
    muscle(
      [H(104, 1046, -14), 30],
      [H(122, 985, -14), 42],
      [own.thigh.along(0.14).move([0.046, 0, -0.002]), 34],
    ), // over the hip
  ];
  const small = [
    muscle([C(18, 1464, 42), 8], [C(84, 1470, 42), 8], [C(130, 1475, 22), 8], [C(168, 1472, -6), 9]), // the collar bone
    muscle([C(14, 1474, 36), 7], [C(36, 1502, 17), 10], [C(44, 1526, 2), 9]), // from it up to the ear
    ...[1290, 1258, 1228].map((y, i) =>
      muscle(
        [C(146 - 4 * i, y + 12, -6), 9],
        [C(136 - 5 * i, y - 4, 38), 11],
        [C(112 - 4 * i, y - 20, 62), 7],
      ),
    ), // the teeth of the saw on the ribs
    ...[1222, 1160, 1098].map((y, i) => egg(W(41, y, 75 - 2 * i), [0.036, 0.031, 0.026])), // and of the belly
    egg(H(112, 1034, 46), [0.018, 0.016, 0.014]), // the front corner of the hip bone
  ];
  const bulge = egg(H(0, 898, 62), [0.05, 0.036, 0.042]); // what the linen covers
  const floor = egg(H(0, 892, -14), [0.04, 0.066, 0.046]);
  const two = (list: Field[]) => [...list, ...list.map((f) => mirror(f))],
    bulk = blend(0.03, trunk, bulge, floor, ...two(half));
  const torso = blend(0.014, bulk, ...two(small)); // the trunk with its muscles and without limbs: what a coat or a breast plate lies on
  const flesh = blend(0.036, torso, [left.flesh, mirror(left.flesh), own.flesh, mirror(own.flesh)]); // a list: they flow into the trunk, but a hand never into a thigh

  return { links, flesh, torso, twin };
}
