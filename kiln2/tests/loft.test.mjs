import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { normals } from '../lib/check/bare.js';
import { glb } from '../lib/file/glb.js';
import { execute } from '../lib/host/node.js';
import { measure } from '../proof/measure.mjs';

async function make(body) {
  const { issues, value } = await execute({
    entry: 'press.js',
    draft: false,
    files: {
      'press.js':
        "import {part,loft,circle,panel,within,without,emboss,turned} from 'kiln';export function press(){" +
        body +
        '}',
    },
  });
  assert.deepEqual(issues, []);
  const bytes = Buffer.from(await glb(value));
  await measure(bytes, Buffer.from(JSON.stringify(value)));
  const stats = await normals(bytes);
  assert.equal(stats.reversed, 0);
  assert.equal(stats.degenerate, 0);
  return value;
}
const all = (s, f) => {
  const out = [];
  for (let i = 0; i < s.positions.length; i += 3) out.push(f(...s.positions.slice(i, i + 3)));
  return out;
};
test('a mirrored pressed skin has a measurable surface and a true cut with a gap', async () => {
  const a = await make(`const roof=loft([[[0,0,0],[1,0,0]],[[0,1,0],[1,1,0]]],{mirrored:true});
const hit=roof.surface([-.6,.5,-1],'+z');
if(hit.to([-.6,.5,0])>1e-5)throw Error('surface mismatch');
const hole=circle([0,.5,0],.2,{from:'+z',gap:.02});
return panel(without(roof,hole),'#ccc',{thick:.01,lip:0,edge:0})`);
  const s = a.shapes[0],
    r = all(s, (x, y) => Math.hypot(x, y - 0.5));
  assert(Math.abs(Math.min(...r) - 0.21) < 0.001);
  assert.deepEqual(new Set(all(s, (_x, _y, z) => Math.round(z * 1000))), new Set([0, -10]));
});
test('radial loft keeps only the pierced ring and a folded return behind it', async () => {
  const a = await make(`const dish=loft([[0,0],[.3,0],[.5,0]],{turned:true});
return panel(without(within(dish,circle([0,0,0],.45,{from:'+y'})),[circle([0,0,0],.13,{from:'+y'})]),'#bbb',{thick:.003,edge:.005,lip:.02})`);
  const s = a.shapes[0],
    r = all(s, (x, _y, z) => Math.hypot(x, z));
  assert(Math.min(...r) > 0.128 && Math.max(...r) < 0.452);
  assert(Math.min(...all(s, (_x, y) => y)) <= -0.0199);
});
test('raised tread wraps around its parent profile with a narrower face above the shoulder', async () => {
  const r =
    await make(`const p=part(),a=p.add(turned([[.2,-.2],[.3,-.15],[.35,0],[.3,.15],[.2,.2],[.2,-.2]],'#452'));
p.add(emboss(a,[[[-.04,-.06],[.04,-.06],[.04,.06],[-.04,.06]]],{high:.02,rounding:.002,slope:6}));return p;`);
  const s = r.shapes[1];
  const radial = all(s, (x, _y, z) => Math.hypot(x, z));
  assert(Math.abs(Math.max(...radial) - 0.37) < 0.001);
  assert(Math.min(...radial) < 0.34);
  assert(Math.max(...all(s, (x, _y, z) => (Math.hypot(x, z) > 0.365 ? Math.abs(x) : 0))) < 0.04);
});

async function buggyPiece(name) {
  const files = Object.fromEntries(
    [name, 'materials'].map((n) => [n + '.js', readFileSync('examples/buggy/' + n + '.js', 'utf8')]),
  );
  const { issues, value } = await execute({ files, entry: name + '.js', draft: false });
  assert.deepEqual(issues, []);
  return value;
}
test('a projected arch cuts only the connected visible wing and leaves the central valley intact', async () => {
  const v = await buggyPiece('body');
  const wings = v.shapes[v.things.find((t) => t.name === 'wings').shape];
  for (const sign of [-1, 1]) {
    const pts = all(wings, (x, y, z) => Math.hypot(sign * x - 0.555, y - 0.831, z - 1.14));
    assert(Math.min(...pts) < 0.025, 'opening behind the fender');
  }
});
test('pressed seat and softened rolls export without zero-area faces', async () => {
  const r = await buggyPiece('seat');
  const stats = await normals(Buffer.from(await glb(r)));
  assert.equal(stats.degenerate, 0);
});

test('a rounded mesh drops orphan normals when a face collapses at file precision', async () => {
  const r = await buggyPiece('seat');
  for (const s of r.shapes) assert.equal(new Set(s.indices).size, s.normals.length / 3);
});
test('small brake holes and tread detail scale to the wheel, with the tread at the specified radius', async () => {
  const r = await buggyPiece('wheel');
  const brake = r.shapes[r.things.find((t) => t.name === 'brake').shape];
  assert(brake.indices.length / 3 < 11000);
  const tread = r.shapes[r.things.find((t) => t.source.line === 73 && t.shape !== undefined).shape];
  assert(tread.indices.length / 3 < 1800);
  const distances = all(tread, (x, _y, z) => Math.hypot(x, z));
  assert(Math.abs(Math.max(...distances) - 0.36) < 0.001);
  const stats = await normals(Buffer.from(await glb(r)));
  assert.equal(stats.degenerate, 0);
  assert.equal(stats.reversed, 0);
});

test('open lathe stock gets two flat end caps and reversed profiles face outward', async () => {
  const v = await make("return turned([[.4,1],[.4,0]],'#b45',{sides:12})");
  const s = v.shapes[0];
  assert.equal(s.indices.length / 3, 48);
  for (let i = 0; i < s.positions.length; i += 3) {
    const [x, y, z] = s.positions.slice(i, i + 3),
      [a, b, c] = s.normals.slice(i, i + 3);
    assert(x * a + (y - 0.5) * b + z * c > 0);
  }
});

test('the wing support passes underneath the valley of the bonnet', async () => {
  const r = await buggyPiece('body');
  for (const side of [-1, 1]) {
    const heights = [];
    for (const t of r.things) {
      if (t.shape === undefined || t.source.file !== 'body.js') continue;
      const s = r.shapes[t.shape];
      if (t.name !== 'wingStay' && !(s.rod && Math.abs(s.rod - 0.007) < 1e-7)) continue;
      const m = t.matrix;
      const xy = all(s, (x, y, z) => [
        side * (x * m[0] + y * m[4] + z * m[8] + m[12]) - 0.498,
        x * m[1] + y * m[5] + z * m[9] + m[13],
      ]);
      for (let i = 0; i < s.indices.length; i++) {
        const [x, y] = xy[s.indices[i]],
          [u, v] = xy[s.indices[i % 3 === 2 ? i - 2 : i + 1]];
        if (x * u <= 0 && x !== u) heights.push(y - (x * (v - y)) / (u - x));
      }
    }
    assert(heights.length > 0);
    assert(Math.max(...heights) < 0.795, 'a brace protrudes above the wing');
  }
});
