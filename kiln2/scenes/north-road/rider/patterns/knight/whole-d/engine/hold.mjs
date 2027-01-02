// What a hand takes: until its row it goes with what it lies in, from then on with the hand, as it lay in it at that moment.
import { times } from './base.mjs';
import { holds, kept, loose, rigged, when } from './dress.mjs';
import { stand } from './rig.mjs';

export const undo = (M) => {
  const R = [M[0], M[3], M[6], M[1], M[4], M[7], M[2], M[5], M[8]],
    t = [0, 1, 2].map((i) => -(R[i * 3] * M[9] + R[i * 3 + 1] * M[10] + R[i * 3 + 2] * M[11]));
  return [...R, ...t];
};
/** For each loose thing: the joint it lies with, and every time a hand takes it. */
export const takes = (lie) =>
  loose.map((l, k) => ({
    from: lie[k].joint,
    by: holds
      .filter((h) => h.held === l)
      .map((h) => {
        if (!h.by) return { t: h.t };
        h = h.had ? { ...holds.find((q) => q.held === l && q.by === h.by && !q.had), since: h.t } : h;
        const M = stand(rigged, when(h.t)),
          hand = rigged.main.get(h.by.palm);
        return { t: h.since ?? h.t, hand, X: times(undo(M[hand]), M[lie[k].joint]) };
      }),
  }));
/** Where a loose thing is at a moment, as a movement from rest. `M`: the joints at that moment, `start`: when this clip began. */
export const looseAt = (took, t, M, start = 0) => {
  const h = took.by.findLast((q) => q.t <= t + 1e-6 && q.t >= start - 1e-6);
  return h?.hand !== undefined ? times(M[h.hand], h.X) : M[took.from];
};
export const lieOf = () => kept(`${process.env.SHOW ?? 'knight'}-worn`).loose;
