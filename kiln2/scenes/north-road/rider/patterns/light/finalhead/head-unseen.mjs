// node head-unseen.mjs [rays] [margin mm]: what of the knight's head nobody sees. Poses: at rest, shut lids, a smile, and the eyes turned 30 degrees to four sides.
import { writeFileSync } from 'node:fs';
import { serialize } from 'node:v8';
import { load, pieces, posed, stand } from './lib.mjs';
import { seen, settle } from './unseen.mjs';

const g = load('tmp/knight3.glb'),
  [rays = '96', mm = '6'] = process.argv.slice(2),
  base = stand(g),
  R = (ax, deg) => {
    const a = (deg * Math.PI) / 180,
      c = Math.cos(a),
      s = Math.sin(a);
    return ax === 'x'
      ? [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]
      : [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1];
  },
  mul = (a, b) => {
    const o = new Array(16);
    for (let c = 0; c < 4; c++)
      for (let r = 0; r < 4; r++)
        o[c * 4 + r] =
          a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    return o;
  };
const look = (ax, deg) => ({
  M: base.M.map((m, i) =>
    /^eye (right|left) (ball|window)$/.test(g.json.nodes[i].name) ? mul(m, R(ax, deg)) : m,
  ),
  weights: new Map(),
});
const poses = [
  (p) => posed(g, p, base, {}),
  (p) => posed(g, p, base, { blink: 1 }),
  (p) => posed(g, p, base, { smile: 1 }),
  ...[
    ['x', 30],
    ['x', -30],
    ['y', 30],
    ['y', -30],
  ].map(([a, d]) => {
    const s = look(a, d);
    return (p) => posed(g, p, s, {});
  }),
];
const solid = (p) => /^(skin|helmet|collar|eye (right|left) ball)$/.test(p.name),
  r = seen(g, poses, {
    blocks: solid,
    test: solid,
    rays: +rays,
    margin: +mm / 1000,
    floor: process.env.FLOOR === 'none' ? -Infinity : -0.186,
    say: console.log,
  });
for (const [n, L] of r.lines) {
  const c = Array(7).fill(0);
  for (const v of L) c[v]++;
  console.log(n, 'triangles by lines that get away (0 to 6 or more)', c.join(' '));
}
writeFileSync(process.env.TO ?? `tmp/head-lines-${rays}.bin`, serialize(r.lines));
for (const need of [1, 2, 3, 5])
  for (const margin of [3, 6, 10])
    console.log(
      'need',
      need,
      'margin',
      margin,
      JSON.stringify(
        Object.fromEntries(
          Object.entries(
            settle(pieces(g).filter(solid), r.lines, { need, margin: margin / 1000 }).facts,
          ).map(([k, v]) => [k, `${v['can be seen']} -> ${v.stays}`]),
        ),
      ),
    );
