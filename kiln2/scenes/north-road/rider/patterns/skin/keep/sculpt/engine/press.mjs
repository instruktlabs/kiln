// press(...): where several parts close on each other, every part stays on its own side and the soft parts lie flat. Used for the closed hand.
import { slope3 } from './forms.mjs';
import { back, bend } from './rig.mjs';

/**
 * Two parts that meet share the surface that lies as deep in the one as in the other: a point that is past it goes back to it, and its neighbours
 * follow softly. `own(i)` gives the form of the part a point belongs to, `against(i)` the forms it may not enter. Gives the bent shape with that in it.
 */
export function press(
  P,
  weights,
  M,
  shape,
  near,
  { own, against, gap = 0.0009, rounds = 48, most = 0.008, reach = 0.004 },
) {
  const S = bend(
      P.map((p, i) => p + shape[i]),
      weights,
      M,
    ),
    E = new Float64Array(P.length),
    held = new Float64Array(P.length / 3),
    met = new Map();
  for (let i = 0; i < held.length; i++) {
    const mine = own(i),
      o = i * 3,
      list = mine ? against(i).filter((f) => f(S[o], S[o + 1], S[o + 2]) < reach) : [];
    if (list.length) met.set(i, [mine, list]);
  }
  const soft = new Set(met.keys());
  for (let k = 0; k < 4; k++) for (const i of [...soft]) for (const j of near[i]) soft.add(j);
  for (let round = 0; round < rounds; round++) {
    const F = E.slice(),
      last = round >= rounds - 6;
    for (const i of soft)
      for (let k = 0; k < 3; k++) {
        let s = 0;
        for (const j of near[i]) s += F[j * 3 + k];
        E[i * 3 + k] += (s / near[i].length - F[i * 3 + k]) * 0.5 * (last ? 1 - held[i] : 1);
      }
    for (const [i, [mine, list]] of met) {
      const o = i * 3;
      held[i] = 0;
      for (const other of list) {
        const past = (x, y, z) => mine(x, y, z) - other(x, y, z) + 2 * gap,
          x = S[o] + E[o],
          y = S[o + 1] + E[o + 1],
          z = S[o + 2] + E[o + 2],
          d = past(x, y, z);
        if (d <= 0) continue;
        const g = slope3(past, x, y, z, d),
          s = Math.min(0.002, d / Math.max(0.6, g[3]));
        held[i] = 1;
        for (let k = 0; k < 3; k++) E[o + k] -= g[k] * s;
      }
      const l = Math.hypot(E[o], E[o + 1], E[o + 2]);
      if (l > most) for (let k = 0; k < 3; k++) E[o + k] *= most / l;
    }
  }
  const D = back(E, weights, M);
  return shape.map((d, i) => d + D[i]);
}

/** Whose side a point of a closing hand is on (the web and the roots belong to several fingers, so they are on no side): a finger stays out of the other fingers, and its two outer bones also stay out of the palm. */
export function inHand(palm, bones, weights, form) {
  const all = (b) => [b, ...b.children.flatMap(all)],
    base = form([palm]),
    F = palm.children.map((b) => ({
      l: all(b),
      whole: form([palm, ...all(b)], true),
      end: form(all(b).slice(1)),
    }));
  const has = (i, l) => l.reduce((s, b) => s + weights.bone[bones.indexOf(b)][i], 0) > 0.6,
    which = (i) => F.find((f) => has(i, f.l));
  const own = (i) => which(i)?.whole ?? (has(i, [palm]) ? base : undefined);
  const against = (i) => {
    const me = which(i);
    return me
      ? [...F.filter((f) => f !== me).map((f) => f.whole), ...(has(i, me.l.slice(1)) ? [base] : [])]
      : F.map((f) => f.end);
  };
  return { own, against };
}
