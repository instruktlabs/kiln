import { part } from '../engine/words.mjs';
import { body } from './body.js';

/** The whole man without clothes: standing, one arm raised, in a deep step, and with both hands on a hilt. */
export function show() {
  const show = part();
  const man = show.add(body());
  const { left, right, leg, other } = man;
  const hang = (arm) => [arm.lift.to(-78), arm.swing.to(4), arm.elbow.to(14)];
  const stand = [...hang(left), ...hang(right)];
  // Both fists round one hilt: these angles were solved for it, see tools/solve-grip.mjs.
  const hold = (arm, angles) => [
    ...[arm.shrug, arm.lift, arm.swing, arm.roll, arm.elbow, arm.turn, arm.hand.nod].map((move, i) =>
      move.to(angles[i]),
    ),
    ...arm.hand.fist,
  ];
  show.clip('stand, raise, step, grip', [
    [0],
    [1, ...stand],
    [2, left.shrug.to(24), left.lift.to(62), left.elbow.to(16), ...hang(right)],
    [
      3,
      leg.step.to(80),
      leg.knee.to(80),
      other.step.to(-22),
      other.knee.to(68),
      other.ankle.to(25),
      other.tread.to(62),
      ...[left, right].flatMap((a) => [a.lift.to(-66), a.swing.to(12), a.elbow.to(70)]),
    ],
    [4, ...hold(left, [-4, -76, 6, 57, 83, -40, -14]), ...hold(right, [6, -64, 30, 58, 82, -69, 23])],
    [5, ...stand],
  ]);
  return show.offer({ man });
}
