// The places a head offers, by name. Each is found on the skin itself: start outside, go towards the skin, stop where it is.
import { EYE } from './head.mjs';

const unit = (v) => {
  const l = Math.hypot(...v) || 1;
  return v.map((q) => q / l);
};
/** Where a line from `from` towards `toward` first meets the skin, or nothing. */
export const surface = (field, from, toward, far = 260) => {
  const d = unit(toward);
  let t = 0;
  for (let i = 0; i < 400 && t < far; i++) {
    const p = from.map((v, k) => v + d[k] * t),
      f = field(...p);
    if (f < 0.01) {
      let a = Math.max(0, t - 2),
        b = t;
      for (let k = 0; k < 20; k++) {
        const m = (a + b) / 2;
        if (field(...from.map((v, j) => v + d[j] * m)) > 0) a = m;
        else b = m;
      }
      return from.map((v, j) => v + d[j] * b);
    }
    t += Math.max(0.15, f * 0.7);
  }
  return null;
};
/** sided places take an x without a sign: `right` and `left` are the head's own right and left, `inner` is towards the nose. */
export function places(head, move = (p) => p) {
  const on = (at, from) => {
    const dir = unit(from),
      start = at.map((v, i) => v + dir[i] * 60),
      p = surface(
        head.field,
        head.straight(start),
        dir.map((v) => -v),
      );
    if (!p) throw new Error(`no skin at ${at}`);
    return move(p);
  };
  const mid = {
    crown: on([0, 117, -8], [0, 1, 0]),
    hairline: on([0, 67, 87], [0, 0.35, 1]),
    brow: on([0, 20, 99], [0, 0, 1]),
    noseRoot: on([0, 3, 90], [0, 0, 1]),
    noseTip: on([0, -36, 120], [0, 0, 1]),
    noseBase: on([0, -49, 100], [0, -0.2, 1]),
    upperLip: on([0, -62.5, 104], [0, 0, 1]),
    mouth: on([0, -69.8, 101], [0, 0, 1]),
    lowerLip: on([0, -79, 101], [0, 0, 1]),
    chin: on([0, -104, 101], [0, 0, 1]),
    underChin: on([0, -119, 76], [0, -1, 0]),
    throat: on([0, -147, 37], [0, 0, 1]),
    nape: on([0, -85, -76], [0, 0, -1]),
    back: on([0, 22, -100], [0, 0, -1]),
  };
  const side = (s) => {
    const q = (x, y, z) => [s * x, y, z],
      e = move(head.straight(q(...EYE.at)));
    return {
      eye: {
        middle: e,
        pupil: move(head.straight(q(EYE.at[0], 0, EYE.at[2] + 13.1))),
        inner: on(q(16.5, -1.6, 82), q(-0.1, 0, 1)),
        outer: on(q(46.5, 0.4, 76), q(0.35, 0, 1)),
        lid: on(q(31, 5.5, 87), q(0, 0.1, 1)),
      },
      brow: on(q(30, 20.6, 96), q(0.15, 0, 1)),
      temple: on(q(68, 26, 15), q(1, 0, 0)),
      cheek: on(q(46, -20, 80), q(0.55, 0, 1)),
      noseWing: on(q(17.5, -40, 98), q(1, 0, 0.6)),
      mouthCorner: on(q(26.5, -70.6, 93), q(0.35, 0, 1)),
      jawCorner: on(q(57, -72, 10), q(1, -0.35, 0)),
      ear: {
        top: on(q(80, 14, -14), q(0.3, 1, 0)),
        bottom: on(q(74, -45, -2), q(0.2, -1, 0)),
        front: on(q(70, -14, 8), q(1, 0, 0.6)),
        hole: move(head.straight(q(70, -14, 0))),
      },
      wide: on(q(76, 42, -16), q(1, 0, 0)),
      neck: on(q(59, -140, -25), q(1, 0, 0)),
    };
  };
  return { ...mid, right: side(-1), left: side(1) };
}
