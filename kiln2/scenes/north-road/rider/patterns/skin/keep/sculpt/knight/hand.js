import { blend, bone, chain, egg, limb, part, strand, wrap } from '../engine/words.mjs';
import { nail } from './looks.js';

/** A left hand at the end of an arm along x: palm down, thumb to the front, fingers a little curled. */
export function hand({ wrist }) {
  const hand = part();
  const palm = hand.add(bone(wrist, wrist.move([0.093, 0.003, 0.004])));
  const at = (x, y, z) => palm.from.move([x, y, z]); // on from the wrist, up, and to the front

  // Each finger: its knuckle, the way it points, the length of its bones, half its thickness, how far each bone closes until the tip presses on
  // the palm, and how far the finger leans to the front meanwhile, so that the four lie side by side. Each curls a little more.
  const fingers = [
    [at(0.09, 0, 0.026), [1, 0, 0.11], [0.045, 0.026, 0.021], 0.0101, [89, 99, 62], -2],
    [at(0.094, 0.003, 0.004), [1, 0, 0.02], [0.05, 0.031, 0.022], 0.0104, [87, 94, 60], -0.3],
    [at(0.088, 0.001, -0.017), [1, 0, -0.08], [0.047, 0.029, 0.022], 0.0097, [80, 88, 54], 1.5],
    [at(0.078, -0.004, -0.036), [1, 0, -0.22], [0.037, 0.021, 0.02], 0.0085, [71, 79, 45], 4],
  ].map((row, i) => finger(hand, ...row, { curl: [9 + 3 * i, 15 + 3 * i, 9], up: 0 }));
  const [index, middle, ring, little] = fingers;
  // The nail of the thumb faces up and to the front. To close, its first bone turns about itself and the other two lie down across the first two
  // fingers, nail outward: these ways and angles were solved for it, see tools/solve-fist.mjs.
  const across = {
    curl: [0, 10, 12],
    up: 58,
    twist: 45,
    toward: [
      [0.86, -0.34, 0.39],
      [-0.01, -0.8, 0.59],
      [0.35, -0.83, -0.43],
    ],
  };
  const thumb = finger(
    hand,
    at(0.02, -0.009, 0.022),
    [0.74, -0.28, 0.61],
    [0.046, 0.034, 0.027],
    0.0116,
    [15, 56, 57],
    0,
    across,
  );
  const all = [...fingers, thumb];

  const inner = blend(
    0.014,
    ...fingers.map((f, i) => limb(at(0.012, 0, 0.013 - 0.009 * i), f.near.from, 0.0145, 0.0116)), // a ray to each knuckle
    ...fingers.map((f, i) => limb(at(0.03, 0.0095, 0.008 - 0.005 * i), f.back, 0.0032, 0.0062)), // and its tendon
    egg(at(0.004, 0.004, 0), [0.03, 0.0135, 0.024]), // the small bones of the wrist, then the two balls of the hand
    limb(at(0.016, -0.01, 0.016), thumb.near.at(0.9), 0.0165, 0.012),
    limb(at(0.014, -0.008, -0.019), at(0.066, -0.012, -0.036), 0.0145, 0.0105),
    strand([
      [thumb.near.at(0.6), 0.0125], // the muscle that pulls the thumb in: it swells and fills the closed hand
      [at(0.061, -0.0105, 0.034), 0.0125],
      [at(0.081, -0.006, 0.0235), 0.0115],
    ]),
    strand([
      [thumb.near.at(0.95), 0.0092], // and the web in front of it, which folds into the gap between thumb and finger
      [at(0.07, -0.0115, 0.037), 0.0085],
      [index.near.at(0.26), 0.0088],
    ]),
    strand(fingers.map((f) => [f.near.at(0.3).move([0, -0.004, 0]), 0.008])),
  );
  const own = all.map((f) => f.flesh);
  const flesh = blend(0.009, inner, own); // `own` is a list: they flow into the palm, but not into each other
  for (const { tip, up } of all) {
    const on = { along: [tip.at(0.42), tip.at(1.06)], round: [up - 46, up + 46], corner: 0.7 };
    hand.add(wrap(flesh, { ...on, off: 0.0001, thick: 0.0006 }, nail), { on: tip, as: 'nail' });
  }

  // Lines on the skin: how far on from the wrist and how far to the front.
  const row = (...places) => places.map(([x, z]) => at(x, 0, z));
  const veins = [
    row([0, 0.012], [0.03, 0.019], [0.055, 0.017], [0.078, 0.014]),
    row([0.012, -0.012], [0.035, -0.006], [0.06, -0.008], [0.08, -0.007]),
    row([0.035, -0.006], [0.05, 0.004], [0.055, 0.017]),
    row([0.012, -0.012], [0.04, -0.022], [0.066, -0.026]),
  ].map((places) => flesh.line(places, '+y'));
  const palmar = [
    row([0.09, 0.013], [0.078, 0], [0.071, -0.02], [0.067, -0.041]),
    row([0.072, 0.033], [0.065, 0.016], [0.055, -0.004], [0.041, -0.023]),
    row([0.071, 0.033], [0.061, 0.017], [0.045, 0.007], [0.028, 0.003], [0.012, 0.006]),
  ].map((places) => flesh.line(places, '-y'));
  const creases = [...palmar, ...all.flatMap((f) => f.creases)];
  const knuckles = all.flatMap((f) => f.knuckles);
  const blood = [
    ...knuckles,
    ...all.map((f) => [f.tip.to]),
    ...all.map((f) => [f.near.from.out(0.012, f.up)]),
  ];
  const marks = { creases, knuckles, veins, blood };

  const nod = hand.hinge(palm, { toward: '-y', opens: [-60, 75] });
  const fist = all.flatMap((f) => f.close);
  const grip = at(0.075, -0.03, 0);
  return hand.offer({ palm, index, middle, ring, little, thumb, flesh, marks, nod, fist, grip });
}

function finger(hand, knuckle, way, long, r, full, lean, { curl, up, toward = [], twist }) {
  const [near, mid, tip] = chain(knuckle, way, long, { curl, toward: up + 180 }).map((b) => hand.add(b));
  const thick = [1.04, 0.97, 1, 0.87, 0.87, 0.8]; // at the start and in the middle of each bone
  const shaft = [near, mid, tip].flatMap((b, i) =>
    [0, 0.5].map((s, k) => [b.at(s), thick[2 * i + k] * r]),
  );
  const flesh = blend(
    0.004,
    strand([...shaft, [tip.at(0.84), 0.6 * r]]),
    egg(near.at(0.5).out(-0.36 * r, up), [0.38 * near.long, 0.66 * r, 0.84 * r]), // three soft pads
    egg(mid.at(0.5).out(-0.3 * r, up), [0.36 * mid.long, 0.6 * r, 0.76 * r]),
    egg(tip.at(0.52).out(-0.18 * r, up), [0.5 * tip.long, 0.58 * r, 0.8 * r]),
    egg(near.at(0.97).out(0.06 * r, up), [0.8 * r, 0.78 * r, 0.95 * r]), // the end of a bone hides in a straight finger and is the corner of a bent one
    egg(mid.at(0.97).out(0.05 * r, up), [0.66 * r, 0.64 * r, 0.8 * r]),
  );
  const close = [near, mid, tip].map((b, i) =>
    hand.hinge(b, { toward: toward[i] ?? up + 180, opens: full[i] }).to(full[i]),
  );
  if (twist) close.push(hand.spin(mid, { on: near, from: 0, to: twist }).to(twist));
  if (lean)
    close.push(
      hand.hinge(near, { toward: lean < 0 ? '-z' : '+z', opens: Math.abs(lean) }).to(Math.abs(lean)),
    );
  const across = (side) =>
    [mid, tip].map((b) => [-96, -48, 0, 48, 96].map((a) => b.from.out(1.02 * r, side + a)));
  const [back, creases, knuckles] = [knuckle.move([0, 0.006, 0]), across(up + 180), across(up)];
  return { near, mid, tip, up, back, flesh, close, creases, knuckles };
}
