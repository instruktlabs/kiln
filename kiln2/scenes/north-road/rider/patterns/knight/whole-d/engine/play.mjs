// The clips of a program, solved, one after the other on one line of time. Everything that is laid on him asks here how he stands at a moment.
import { figure, Held } from './moves/man.mjs';
import { plan } from './moves/plan.mjs';
import { RATE, solve } from './moves/solve.mjs';
import { blendStance } from './stance.mjs';

const GAP = 1; // seconds between two clips, where nothing is asked
/** `steel`: points of the plates round his trunk, once they are laid. `worn`: where the parts lie that hang on him, once they are laid: until then only the first row of the first clip is known, and a hand that lies on one of them hangs. */
export function play(program, points, worn, steel) {
  const man = figure(program.man, points, {
      hinges: program.hinges,
      things: worn,
      worn: worn && { pad: program.pad, steel },
    }),
    acts = [];
  let from = 0;
  man.padded = worn ? (program.pad ?? 0) + 0.003 : 0; // an arm wears a sleeve and a plate too
  for (const write of program.clips) write(Object.assign(man, { knight: program }));
  const solved = worn
    ? man.clips
    : [
        {
          ...man.clips[0],
          name: 'stance',
          rows: [man.clips[0].rows[0].flat(3).filter((g) => !g.on?.things), [0.1]],
          o: {},
        },
      ];
  for (const c of solved) {
    const takes = [],
      rows = c.rows.map((r) => [
        r[0],
        ...r
          .slice(1)
          .flat(3)
          .filter((g) => {
            if (g.held)
              takes.push({ t: from + r[0], held: g.held, by: g.by, had: r[0] === 0 && !!g.by });
            return !g.held;
          }),
      ]);
    const except = c.o.except?.map((r) => [
      r[0],
      ...r
        .slice(1)
        .flat(3)
        .filter((g) => {
          if (g.held) takes.push({ t: from + r[0], held: g.held, by: g.by, had: r[0] === 0 && !!g.by });
          return !g.held;
        }),
    ]);
    const p = plan(man, { ...c, rows, o: except ? { ...c.o, except } : c.o }),
      s = solve(man, p),
      frames = s.frames.map((f) => ({
        turns: f.turns,
        root: f.root,
        t: from + f.t,
        shut: [man.leftArm, man.rightArm].map((A) => f.hands.find((h) => h.arm === A).shut),
      }));
    acts.push({
      name: c.name,
      from,
      long: p.long,
      repeats: p.repeats,
      rate: s.rate,
      frames,
      takes,
      rows: rows.map((r) => from + r[0]),
      settle: (!worn ? [] : (c.o.settle ?? rows.slice(1).map((r) => r[0]))).map((t) => from + t),
      feet: s.frames.map((f) => f.feet),
      faults: s.faults,
      solved: s,
      plan: p,
    });
    from = Math.ceil(from + p.long + GAP);
  }
  const at = (t) => {
    let k = acts.length - 1;
    while (k && t < acts[k].from - 1e-9) k--;
    const a = acts[k],
      x = Math.min(a.frames.length - 1, Math.max(0, (t - a.from) * a.rate)),
      i = Math.floor(x + 1e-6);
    return x - i < 1e-4 || i === a.frames.length - 1
      ? a.frames[i]
      : blendStance(a.frames[i], a.frames[i + 1], x - i);
  };
  return {
    man,
    acts,
    at,
    loose: [
      ...new Set(
        man.clips.flatMap((c) =>
          c.rows.flatMap((r) =>
            r
              .slice(1)
              .flat(3)
              .filter((g) => g.held)
              .map((g) => g.held),
          ),
        ),
      ),
    ],
  };
}
export { Held, RATE };
