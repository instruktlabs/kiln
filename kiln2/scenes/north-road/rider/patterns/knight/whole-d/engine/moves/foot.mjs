// A foot that rolls over heel, ball and tip of the toes without slipping. Its place is the spot under the ankle when it stands flat.
import { about, after, at, carry, minus, plus, put } from './turns.mjs';

const RAD = Math.PI / 180,
  ROUND = 0.03; // the heel is round, about 3 cm
const tip = (degrees) => about([1, 0, 0], degrees); // above 0 the heel comes up, below 0 the toes

/** What the sole of this foot is like, asked of the skin at rest: the lowest places under heel, ball and toes. */
export function sole(points, foot, toes, side) {
  const low = (z0, z1) => {
    let best = [0, 9, 0];
    for (let i = 0; i < points.length; i += 3)
      if (points[i] * side > 0 && points[i + 1] < best[1] && points[i + 2] > z0 && points[i + 2] < z1)
        best = [points[i], points[i + 1], points[i + 2]];
    return best;
  };
  const heel = low(-0.09, -0.02),
    ball = low(0.1, 0.14),
    end = low(0.185, 0.2);
  const flat = Math.atan2(ball[1] - heel[1], ball[2] - heel[2]) / RAD,
    lie = Math.atan2(end[1] - ball[1], end[2] - ball[2]) / RAD;
  return {
    ankle: foot.a,
    joint: toes.a,
    heel,
    ball,
    end,
    flat,
    lie,
    zero: [foot.a[0], 0, foot.a[2]],
    side,
  };
}
/** `turn`: degrees outward. `pitch`: how far the foot is tipped. `lift`: how much room there is under its lowest point. */
export function foot(s, place, turn, pitch, lift = 0) {
  if (lift <= 0) return tipped(s, place, turn, pitch, 0, 0);
  const loose = Math.min(1, lift / 0.31),
    low = (f) =>
      Math.min(
        put(f.main, s.heel)[1],
        put(f.main, s.ball)[1],
        put(at(f.toes, minus(put(f.main, s.joint), carry(f.toes, s.joint))), s.end)[1],
      ),
    f = tipped(s, place, turn, pitch, 0, loose);
  const l = low(f);
  return tipped(s, place, turn, pitch, lift - (l > 0 ? l * Math.min(1, lift / 0.02) : l), loose); // in the air the toes go back in line with the foot, and the whole foot goes up so far that nothing of it scrapes
}
function tipped(s, place, turn, pitch, lift, loose) {
  const Y = about([0, 1, 0], turn * s.side),
    ground = (p) => plus(plus(place, carry(Y, minus([p[0], 0, p[2]], s.zero))), [0, lift, 0]);
  const hang = (q, o, where) => at(q, minus(where, carry(q, o))); // the turn q that puts the spot o of the resting foot there
  const level = hang(after(Y, tip(s.flat)), s.heel, ground(s.heel)),
    joint = put(level, s.joint),
    lie = after(Y, tip(s.lie));
  if (pitch >= 0) {
    const over = Math.max(0, pitch - 55),
      toes = over
        ? hang(after(lie, tip(over)), s.end, put(hang(lie, s.joint, joint), s.end))
        : hang(lie, s.joint, joint);
    const main = hang(after(Y, tip(s.flat + pitch)), s.joint, put(toes, s.joint));
    return {
      ankle: put(main, s.ankle),
      turn: main.q,
      toes: loose ? after(main.q, tip((s.lie - s.flat + over - pitch) * (1 - loose) * 1)) : toes.q,
      main,
    };
  }
  const round = [s.heel[0], s.heel[1] + ROUND, s.heel[2]],
    back = carry(Y, [0, 0, ROUND * pitch * RAD]);
  const main = hang(after(Y, tip(s.flat + pitch)), round, plus(put(level, round), back));
  return { ankle: put(main, s.ankle), turn: main.q, toes: after(main.q, tip(0.3 * pitch)), main };
}
/** How high the heel is at a pitch, and the pitch for a heel or a tip of the toes that high. */
const heelAt = (s, p) => put(foot(s, s.zero, 0, p).main, s.heel)[1];
export function pitchFor(s, heel, toe) {
  let [a, b] = [0, heel > 1e-5 ? 85 : 0];
  for (let i = 0; i < 24 && b; i++) {
    const m = (a + b) / 2;
    if (heelAt(s, m) < heel) a = m;
    else b = m;
  }
  return (a + b) / 2 - (toe > 0 ? Math.asin(Math.min(0.8, toe / (s.end[2] - s.heel[2]))) / RAD : 0); // on the way from heel-up to toes-up both are above 0: then they are weighed against each other, else the foot would jump
}
