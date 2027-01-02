import assert from 'node:assert/strict';
import test from 'node:test';
import { normals } from '../lib/check/bare.js';
import { glb } from '../lib/file/glb.js';
import { execute } from '../lib/host/node.js';

const run = (body) =>
  execute({
    entry: 'sample.js',
    draft: false,
    files: {
      'sample.js':
        "import {part,tube,mirrored,coil,rod,strand,box,plate,outline,circle,place} from 'kiln';export function sample(){" +
        body +
        '}',
    },
  });
async function build(body) {
  const { issues, value } = await run(body);
  assert.deepEqual(issues, []);
  const stats = await normals(Buffer.from(await glb(value)));
  assert.equal(stats.reversed, 0);
  assert.equal(stats.degenerate, 0);
  return value;
}
test('tubes follow the measured bend through reflection, scaling and placement', async () => {
  await build(`
const a=tube([[1,0,0],[1,0,1],[2,0,1]],.02,'#ddd',{bend:.2});
const p=part(); p.add(a);
const b=p.add(mirrored(a).scale(2),{y:3});
if(Math.abs(a.long-(1.6+Math.PI*.1))>.001 || b.along({x:-3}).move([0,-3,0]).to([-3,0,2])>.0001 || b.start.to([-2,3,0])>.00001 || b.end.to([-4,3,2])>.00001) throw Error('wrong path');
return p;`);
});
test('strands keep their measured path and direction through a mirror', async () => {
  await build(`const s=mirrored(strand([[[0,0,0],.1],[[1,0,0],.2],[[1,2,0],.1]]));
if(s.long!==3 || s.along({metres:2}).out(.5).to([-1,1.5,0])>1e-6 || s.along({y:1}).to([-1,1,0])>1e-6 || Math.abs(s.girth(1/3)-.4*Math.PI)>.0001)throw Error('wrong station');
return rod(s.start,s.end,.1);`);
});
test('a spring uses the facing ends of its seats, rejecting impossible turns', async () => {
  await build(`const p=part(), a=p.add(rod([0,0,0],[0,.1,0],.2)), b=p.add(rod([0,1,0],[0,.9,0],.2));
const c=p.add(coil(a,b,{outer:.15,wire:.01,windings:6}));
if(Math.abs(c.long-.8)>1e-6 || c.end.to([0,.9,0])>1e-6)throw Error('wrong seats');
return p;`);
  assert.match(
    JSON.stringify((await run('return coil([0,0,0],[0,.05,0],{outer:.2,wire:.01,windings:6})')).issues),
    /wire/,
  );
});
test('a local y axis follows its target and offered points and lists mirror with the part', async () => {
  await build(`const p=part(),a=p.add(rod([0,0,0],[0,1,0],.1),{at:[1,2,0],toward:place([2,2,0])});
const b=mirrored(p.offer({arms:[a],lamps:[place([1,1,0]),a.mid]}));
if(b.arms[0].end.to([-2,2,0])>.00001||b.lamps[1].move([0,0,1]).to([-1.5,2,1])>.00001)throw Error('wrong pose');
return b;`);
});
test('stock uses its outline projection axis and pierced corners', async () => {
  const v = await build(`const stock=outline([[-1,0,-1],[-1,0,1],[1,0,1],[1,0,-1]],{from:'+y',bend:.2});
const sheet=plate(stock,[2,2.1],'#111',{holes:[circle([0,0,0],.4,{from:'+y'})]});
if(Math.abs(sheet.bottom-2)>1e-5||Math.abs(sheet.back+1)>1e-5)throw Error('wrong projection');
return sheet;`);
  assert(v.shapes[0].indices.length > 200);
});

test('a plate between mirrored faces keeps its thickness in either order', async () => {
  await build(
    "const p=plate([[0,0],[1,0],[1,1],[0,1]],[-.02,-.04]);if(Math.abs(p.back+.04)>1e-6||Math.abs(p.front+.02)>1e-6) throw Error('wrong depth');return p;",
  );
  assert.match(
    JSON.stringify((await run('return plate([[0,0],[1,0],[1,1],[0,1]],[.02,.02])')).issues),
    /positive/,
  );
});

test('rounded pierced stock preserves its outside, hole and specified depths', async () => {
  const a = await build(
    "return plate(circle([0,0,0],.14),[-.01,0],'#ccc',{holes:[circle([0,0,0],.08)],rounding:.001})",
  );
  const p = a.shapes[0].positions;
  const d = [];
  for (let i = 0; i < p.length; i += 3) d.push(Math.hypot(p[i], p[i + 1]));
  assert(Math.abs(Math.max(...d) - 0.14) < 1e-6);
  assert(Math.abs(Math.min(...d) - 0.08) < 1e-6);
});
