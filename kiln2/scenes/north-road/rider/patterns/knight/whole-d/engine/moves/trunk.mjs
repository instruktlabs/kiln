// How much room there is between a forearm and the trunk, asked of the skin at rest. So an elbow can give way before the arm goes through the belly.
import { carry, minus, undo } from './turns.mjs';

const STEP = 0.03,
  LOW = 0.8,
  HIGH = 1.42,
  ROUND = 2.4; // slices of 3 cm; a trunk is a little squarer than an ellipse

/** The trunk in slices: half as wide, how far to the front and to the back. Arms are left out: they stand straight out at rest, above the armpit. `pad`: how thick what he wears on it is. `steel`: points of the plates round it, which no arm may go through either. */
export function trunk(points, { pad = 0, steel = [] } = {}) {
  const n = Math.ceil((HIGH - LOW) / STEP),
    slices = Array.from({ length: n }, () => ({ wide: 0, front: -9, back: 9 }));
  for (let i = 0; i < points.length; i += 3) {
    const [x, y, z] = [Math.abs(points[i]), points[i + 1], points[i + 2]],
      s = slices[Math.floor((y - LOW) / STEP)];
    if (!s || x > 0.2) continue;
    s.wide = Math.max(s.wide, x);
    s.front = Math.max(s.front, z);
    s.back = Math.min(s.back, z);
  }
  for (const s of slices)
    if (s.front > -9) {
      s.wide += pad;
      s.front += pad;
      s.back -= pad;
    }
  for (let i = 0; i < steel.length; i += 3) {
    const s = slices[Math.floor((steel[i + 1] - LOW) / STEP)];
    if (!s || s.front < -8) continue;
    s.wide = Math.max(s.wide, Math.abs(steel[i]));
    s.front = Math.max(s.front, steel[i + 2]);
    s.back = Math.min(s.back, steel[i + 2]);
  }
  return slices;
}
/** Metres between a place and the trunk, below 0 inside it. `frames`: how chest, waist and hips have moved from rest, with the height at which each begins. */
export function room(slices, frames, place, thick) {
  for (const { m, from } of frames) {
    const p = carry(undo(m.q), minus(place, m.p));
    if (p[1] < from) continue;
    const s = slices[Math.floor((p[1] - LOW) / STEP)];
    if (!s) return 1;
    const w = s.wide + thick,
      d = (s.front - s.back) / 2 + thick,
      k =
        (Math.abs(p[0] / w) ** ROUND + Math.abs((p[2] - (s.front + s.back) / 2) / d) ** ROUND) **
        (1 / ROUND);
    return (k - 1) * Math.min(w, d);
  }
  return 1;
}
