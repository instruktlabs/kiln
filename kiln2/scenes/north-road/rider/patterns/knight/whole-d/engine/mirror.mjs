// mirror(x): the same on the other side of x = 0. A part gets bones and moves of its own, so the other side can move by itself.
import { Bone, everything, Part, Place, Thing } from './base.mjs';

const over = ([x, y, z]) => [-x, y, z],
  twinOf = (b) => b.twin ?? b;
/** A movement seen in the mirror. */
export const flip = (M) => [
  M[0],
  -M[1],
  -M[2],
  -M[3],
  M[4],
  M[5],
  -M[6],
  M[7],
  M[8],
  -M[9],
  M[10],
  M[11],
];
function mirrorForm(f) {
  const turn = (g) => (x, y, z) => g(-x, y, z),
    { min, max } = f.box;
  return Object.assign(turn(f), {
    isForm: true,
    leaf: f.leaf,
    bones: f.bones.map(twinOf),
    box: { min: [-max[0], min[1], min[2]], max: [-min[0], max[1], max[2]] },
    limbs: f.limbs.map((l) => ({ ...l, a: over(l.a), b: over(l.b), bone: l.bone && twinOf(l.bone) })),
    near: f.near && ((x, y, z, r) => turn(f.near(-x, y, z, r))),
    pose: (q) =>
      mirrorForm(
        f.pose(Object.assign((b, share, part) => flip(q(twinOf(b), share, part)), { value: q.value })),
      ),
    only:
      f.only &&
      ((bones) => {
        const r = f.only(new Set([...bones].map(twinOf)));
        return r && mirrorForm(r);
      }),
  });
}
export function mirror(what) {
  if (what.isForm) return mirrorForm(what);
  const inside = new Set(
      (what instanceof Part ? everything(what) : []).filter((t) => t instanceof Bone),
    ),
    seen = new Map(),
    put = (v, t) => {
      seen.set(v, t);
      return t;
    };
  const move = (m, t) =>
    put(
      m,
      Object.assign(Object.create(Object.getPrototypeOf(m)), m, {
        bone: t,
        about: [m.about[0], -m.about[1], -m.about[2]],
      }),
    );
  const go = (v) => {
    if (v === null || typeof v !== 'object') {
      if (typeof v === 'function' && v.isForm) return seen.get(v) ?? put(v, mirrorForm(v));
      return v;
    }
    if (seen.has(v)) return seen.get(v);
    if (v instanceof Bone) {
      if (!inside.has(v)) return v;
      const parent = v.parent && go(v.parent),
        t = put(v, new Bone(over(v.a), over(v.b)));
      Object.assign(t, { parent, hangs: v.hangs, twin: v, called: `right ${v.called ?? 'bone'}` });
      v.twin = t;
      parent?.children.push(t);
      t.moves = v.moves.map((m) => move(m, t));
      if (v.turn) t.turn = move(v.turn, t);
      return t;
    }
    if (v instanceof Place)
      return put(
        v,
        Object.assign(
          new Place(over(v.at), over(v.facing), v.of instanceof Bone ? go(v.of) : v.of, v.share),
          { part: v.part },
        ),
      );
    if (v.bone instanceof Bone && v.about) {
      go(v.bone);
      return seen.get(v) ?? v;
    }
    if (v instanceof Part) {
      const p = put(v, new Part());
      for (const [k, x] of Object.entries(v))
        if (!['things', 'clips', 'kind', 'called', 'whole'].includes(k)) p[k] = go(x);
      p.things = v.things.map(go);
      return p;
    }
    if (v instanceof Thing) return put(v, Object.assign(new Thing(`twin of a ${v.kind}`), { twin: v })); // nails: the maker mirrors what it has made
    if (Array.isArray(v)) return put(v, v.map(go));
    return put(v, Object.fromEntries(Object.entries(v).map(([k, x]) => [k, go(x)])));
  };
  return go(what);
}
