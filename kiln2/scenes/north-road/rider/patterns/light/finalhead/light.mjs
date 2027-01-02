// A lighter copy of a GLB: same names, joints, clips, bent shapes, extras and pictures, fewer triangles.
//   node light.mjs in.glb out.glb part=count ... [times=1,2,3,4] [unseen=lines.bin need=3 margin=6] [way=thin] [stiff=2]
//   part=20000            so many triangles. Blanks in a name are written _
//   part=strands:1:2      hair: share of the strands that stay, pairs of points in each strand, and if wanted how much wider (else found so that as much skin is hidden)
//   part=shade            hair far away: no strands, what they hide is painted into the skin's points (COLOR_0); the node stays, empty
//   part=none             the drawn piece goes; the node stays, empty
//   times                 seconds of the first clip that count as poses; else four even ones. Shapes the clip does not move count alone, full and half on. At most nine poses in all
//   stiff                 weight of the normals for parts that do not bend (skins that bend: 1)
//   unseen                lines counted by head-unseen.mjs; fewer than need got away: gone, but for a margin in mm
// Order of steps: what nobody sees goes, hair is made lighter, the rest is thinned with every pose in mind.
import { readFileSync } from 'node:fs';
import { deserialize } from 'node:v8';
import { drop, list, load, only, pieces, posed, put, save, stand } from './lib.mjs';
import { moved } from './moved.mjs';
import { shade, tone } from './shade.mjs';
import { fewer, match } from './strands.mjs';
import { thin } from './thin.mjs';
import { left, settle } from './unseen.mjs';

const [from, to, ...rest] = process.argv.slice(2),
  say = Object.fromEntries(rest.map((a) => a.split('='))),
  { times, unseen, need = 3, margin = 6, way, stiff = 2, ...want } = say,
  t0 = performance.now(),
  g = load(from),
  all = pieces(g),
  clip = g.json.animations?.[0];
const long = clip ? Math.max(...clip.samplers.map((s) => list(g, s.input).at(-1))) : 0,
  at = times ? times.split(',').map(Number) : clip ? [1, 2, 3, 4].map((k) => (long * k) / 4) : [],
  stands = at.map((s) => stand(g, s)),
  still = stand(g),
  led = new Set(
    (clip?.channels ?? []).filter((c) => c.target.path === 'weights').map((c) => c.target.node),
  );
for (const n of Object.keys(want))
  if (!all.some((p) => p.name.replaceAll(' ', '_') === n))
    throw new Error(
      `no part is called ${n}; there are ${all.map((p) => p.name.replaceAll(' ', '_')).join(' ')}`,
    );
const lines = unseen && deserialize(readFileSync(unseen)),
  keep = lines
    ? settle(
        all.filter((p) => lines.has(p.name)),
        lines,
        { need: +need, margin: +margin / 1000 },
      ).keep
    : new Map();
let was = 0,
  sum = 0;
const hair = [],
  empty = [];
for (const p of all) {
  const w = want[p.name.replaceAll(' ', '_')],
    before = p.I.length / 3;
  let q = p,
    note = '';
  if (w === 'shade' || w === 'none') {
    empty.push(p.name);
    if (w === 'shade') hair.push(p);
    was += before;
    console.log(
      p.name.padEnd(18),
      String(before).padStart(7),
      '->',
      '0'.padStart(7),
      ' ',
      w === 'shade' ? 'painted into the skin' : 'left out',
    );
    continue;
  }
  if (w?.startsWith('strands')) {
    const [, share, pairs, wide] = w.split(':'),
      skin = all.find((s) => s.name === 'skin'),
      k = wide ? +wide : match(p, skin, +share, +pairs).wide;
    q = fewer(p, +share, k, +pairs);
    note = `${q.strands} strands, ${k.toFixed(2)} times as wide`;
  } else {
    if (keep.has(p.name)) {
      q = only(p, left(p, keep.get(p.name)));
      note = `${before - q.I.length / 3} never seen`;
    }
    if (w && +w < q.I.length / 3) {
      const looks = led.has(p.node)
          ? []
          : p.targets.flatMap((t) => [{ [t.name]: 1 }, { [t.name]: 0.5 }]),
        poses = [
          ...(p.skin === undefined ? [] : stands.map((s) => posed(g, q, s).P)),
          ...looks.map((l) => posed(g, q, still, l).P),
        ].slice(0, 9),
        bends = p.skin !== undefined || p.targets.length > 0;
      q = (way === 'thin' ? thin : moved)(g, q, +w, { poses, normal: bends ? 1 : +stiff });
      note += ` ${poses.length} poses${q.far ? `, points moved by at most ${(q.far * 1000).toFixed(2)} mm` : ''}`;
    }
  }
  if (q !== p) put(g, p, q);
  was += before;
  sum += q.I.length / 3;
  console.log(
    p.name.padEnd(18),
    String(before).padStart(7),
    '->',
    String(q.I.length / 3).padStart(7),
    ' points',
    String(p.P.length / 3).padStart(6),
    '->',
    String(q.P.length / 3).padStart(6),
    ' ',
    note,
  );
}
if (hair.length) {
  const skin = pieces(g).find((p) => p.name === 'skin'),
    full = all.find((p) => p.name === 'skin'),
    flesh = await tone(g, full, hair);
  const { C } = shade(
    skin,
    hair.map((p) => [p, tone.of(p).map((v, c) => Math.min(1, v / flesh[c]))]),
  );
  put(g, skin, { ...skin, C });
}
for (const n of empty)
  drop(
    g,
    pieces(g).find((p) => p.name === n),
  );
const b = save(g, to);
console.log(
  'all'.padEnd(18),
  String(was).padStart(7),
  '->',
  String(sum).padStart(7),
  ` ${(readFileSync(from).length / 1e6).toFixed(2)} -> ${(b.length / 1e6).toFixed(2)} MB  ${Math.round(performance.now() - t0)} ms`,
);
