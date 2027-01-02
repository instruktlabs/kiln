import { blend, bone, egg, part, strand } from '../engine/words.mjs';
import { hand } from './hand.js';

/** A left arm, straight out to the side, palm down: x runs along it, y is up, z is the front. */
export function arm({ shoulder, long = 0.555 }) {
  const arm = part();
  const upper = arm.add(bone(shoulder, shoulder.move([0.54 * long, 0, 0])));
  const fore = arm.add(bone(upper.to, upper.to.move([0.46 * long, 0, 0])));
  const left = arm.add(hand({ wrist: fore.to }));

  // A muscle runs through places on the bones it pulls, so it shortens and swells by itself when the arm bends.
  // A place: how far along (0 shoulder, 1 elbow, 2 wrist), then in millimetres how far up, how far to the front, how thick.
  const at = (s, y, z) => (s < 1 ? upper.at(s) : fore.at(s - 1)).move([0, y / 1000, z / 1000]);
  const muscle = (...rows) =>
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
    egg(fore.at(-0.02).move([0, 0, -0.024]), [0.024, 0.016, 0.014]), // its point, which goes with the forearm
    egg(fore.at(0.955).move([0, 0.01, -0.019]), [0.013, 0.01, 0.01]), // and the knob on the back of the wrist
  );

  const elbow = arm.hinge(fore, { toward: '+z', opens: 145 });
  const turn = arm.spin(left, { on: fore, from: -80, to: 80 });
  const flesh = blend(0.014, muscles, left.flesh);
  const line = (toward, ...rows) =>
    flesh.line(
      rows.map(([s, z]) => at(s, 0, z)),
      toward,
    ); // along the skin: how far along, and how far to the front
  const marks = {
    blood: [[fore.at(0).move([0, 0, -0.04]), fore.at(0.06).move([0, 0, -0.04])]], // the point of the elbow
    pale: [line('-y', [0.1, 6], [0.55, 10], [0.99, 8], [1.3, 6], [1.7, 4], [1.98, 2])], // the inside, which sees no sun
    deep: [
      line('-y', [1.02, 16], [1.2, 24], [1.45, 12], [1.75, 8], [1.98, 10]),
      line('-y', [1.1, -4], [1.3, 4], [1.45, 12]),
    ], // veins that only shine through
    veins: [line('+y', [1.3, 30], [1.6, 20], [1.85, 12], [2, 10])],
    hair: [line('+y', [1.12, -2], [1.5, 0], [1.9, 2])],
  };
  return arm.offer({ upper, fore, hand: left, flesh, marks, elbow, turn });
}
