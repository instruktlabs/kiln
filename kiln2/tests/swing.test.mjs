import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { inspectFit } from '../lib/check/fit.js';
import { execute } from '../lib/host/node.js';

const files = Object.fromEntries(
  ['gate', 'materials', 'post'].map((name) => [
    `${name}.js`,
    readFileSync(`examples/gate/${name}.js`, 'utf8'),
  ]),
);
async function run(change = (s) => s, sizes = {}) {
  const { issues, value } = await execute({
    entry: 'gate.js',
    files: { ...files, 'gate.js': change(files['gate.js']) },
    sizes,
  });
  assert.deepEqual(issues, []);
  return inspectFit(value);
}
test('gate connections and clearance hold through the swing for all three widths', async () => {
  for (const sizes of [{}, { width: 1.3, rails: 3 }, { width: 5 }]) {
    const fit = await run(undefined, sizes);
    assert.deepEqual(fit.faults, []);
    assert.equal(fit.intos, 4);
    assert.ok(fit.samples >= 3);
  }
});
test('a promised joint that does not reach reports both names and the gap', async () => {
  const fit = await run((s) =>
    s.replace('hingePost.shaft.right - 0.06', 'hingePost.shaft.right + 0.03'),
  );
  const short = fit.faults.filter((f) => f.kind === 'short');
  assert.equal(short.length, 2, JSON.stringify(fit));
  assert.match(short[0].message, /arm.*hingePost/);
  assert.ok(Math.abs(short[0].mm - 30) < 0.1);
});
test('two separate obstructions only encountered partway through a swing', async () => {
  const gate = await run((s) =>
    s.replace(
      'gate.hinge(leaf',
      `
 for(const [x,z,name] of [[1.2,1.2,'stump'],[1.5,.6,'stake']]){
 const stop=gate.add(box([.032,.9,.032],wood),{x,y:.45,z,as:name});
 gate.clear(leaf,stop,.002);
 }
 gate.hinge(leaf`,
    ),
  );
  const hits = gate.faults.filter((f) => f.kind === 'distance');
  assert.equal(hits.length, 2, JSON.stringify(gate));
  for (const hit of hits) {
    assert.ok(hit.when > 0 && hit.when < 1);
    assert.match(hit.message, /stump|stake/);
  }
});
test('a buried brace is detected even when the rails extend through it', async () => {
  const bad = await run((s) => s.replace('low.front + 0.01', '0'));
  assert.ok(
    bad.faults.some((f) => f.kind === 'inside' && f.message.includes('brace')),
    JSON.stringify(bad),
  );
});
test('unexpected collisions do not need an explicit clearance request', async () => {
  const bad = await run((s) =>
    s.replace(
      'gate.hinge(leaf',
      `
 gate.add(box([.04,1,.04],wood),{x:1.2,y:.5,z:1.2,as:'stake'});
 gate.hinge(leaf`,
    ),
  );
  assert.ok(
    bad.faults.some((f) => f.when > 0 && f.when < 1 && f.message.includes('stake')),
    JSON.stringify(bad),
  );
});
test('misaligned hinge pins name the source line', async () => {
  const changed = files['gate.js']
    .replaceAll('[0, y - 0.07', '[y/10, y - 0.07')
    .replaceAll('[0, y + 0.05', '[y/10, y + 0.05');
  const { issues } = await execute({ files: { ...files, 'gate.js': changed }, entry: 'gate.js' });
  assert.match(issues[0]?.message ?? '', /axis|line/);
  assert.equal(issues[0].line, changed.split('\n').findIndex((s) => s.includes('gate.hinge(')) + 1);
});
test('source names and lines accompany the join and clearance evidence', async () => {
  const { value } = await execute({ entry: 'gate.js', files });
  const heel = value.things.find((t) => t.name === 'heel');
  assert.equal(heel.source.file, 'gate.js');
  assert.equal(
    heel.source.line,
    files['gate.js'].split('\n').findIndex((s) => s.includes('const heel =')) + 1,
  );
  const fit = inspectFit(value);
  assert.equal(fit.connections.length, 8);
  assert.ok(fit.connections.some((c) => c.message.includes('cap') && c.message.includes('shaft')));
  // The outer corner swings slightly closer before moving away.
  const closest = (3.245 - Math.hypot(3.2, 0.03)) * 1000;
  assert.ok(Math.abs(fit.distances[0].mm - closest) < 0.02);
});
test('a detached post cap and a piece that is never added are different faults', async () => {
  const js = files['post.js'].replace('[shaft.top,', '[shaft.top + .03,');
  const { value } = await execute({ entry: 'post.js', files: { ...files, 'post.js': js } });
  const fit = inspectFit(value);
  assert.ok(
    fit.faults.some((f) => f.kind === 'floats' && Math.abs(f.mm - 30) < 0.05),
    JSON.stringify(fit),
  );
  const unused = await run((s) =>
    s.replace('const foot =', 'const scrap=box([1,1,1],wood); const foot ='),
  );
  assert.ok(unused.faults.some((f) => f.kind === 'unused' && f.message.includes('scrap')));
});
test('a ring shifted off the hinge cannot hold the leaf in place', async () => {
  const bad = await run((s) =>
    s.replaceAll('[0, y - 0.025', '[0.016, y - 0.025').replaceAll('[0, y + 0.025', '[0.016, y + 0.025'),
  );
  assert.ok(
    bad.faults.some((f) => f.kind === 'inside' && f.message.includes('pin')),
    JSON.stringify(bad),
  );
});
test('the shared edge of an opening panel does not force sampling the entire clip at maximum depth', async () => {
  const entry = 'flap.js';
  const { value, issues } = await execute({
    entry,
    draft: false,
    files: {
      [entry]: `import {box,part,rod} from 'kiln'
 export function flap(){
 const p=part(),base=p.add(box([1,.25,.45]),{bottom:0});
 const door=p.add(box([1,.025,.45]),{bottom:base.top});
 const pin=p.add(rod([-.4,.25,-.225],[.4,.25,-.225],.004),{into:[base,door]});
 p.hinge(door,{on:pin,toward:'+y',opens:100});
 return p;
 }`,
    },
  });
  assert.deepEqual(issues, []);
  const fit = inspectFit(value);
  assert.deepEqual(fit.faults, []);
  assert.ok(fit.samples < 100, String(fit.samples));
});

test('a measured join survives a later cut as evidence even if the rail has other support', async () => {
  const fit = await run((s) =>
    s.replace(
      'const inFront',
      `heel.cut(box({x:[.10,.135],y:[0,1.4],z:[-.2,.2]},wood));
 const inFront`,
    ),
  );
  const gaps = fit.faults.filter((f) => f.kind === 'apart');
  assert.equal(gaps.length, 2, JSON.stringify(fit.faults));
  assert.match(gaps[0].message, /leaf.bar 1.*leaf.heel.*30 mm.*gate.js:/);
  assert.equal(fit.connections.length, 6);
  assert.equal(fit.faults.filter((f) => f.kind === 'floats').length, 0);
  assert.match(fit.summary, /1 more from the same two lines/);
});
test('a face used only as a scale does not bind a remote part', async () => {
  const fit = await run((s) =>
    s.replace(
      'gate.hinge(leaf',
      `gate.add(box({x:[-4,-3],y:[0,heel.right],z:[2,3]},wood));
 gate.hinge(leaf`,
    ),
  );
  assert.deepEqual(fit.faults, []);
  assert.equal(fit.connections.length, 8);
});
test('the summary groups repeated errors and keeps both measured gaps', async () => {
  const fit = await run((s) =>
    s.replace('hingePost.shaft.right - 0.06', 'hingePost.shaft.right + 0.02'),
  );
  assert.equal(fit.faults.filter((f) => f.kind === 'short').length, 2);
  assert.match(fit.summary, /arm.*hingePost.*20 mm.*1 more from the same two lines/);
});

test('nested construction keeps the actual line where the solid is made', async () => {
  const fit = await run((s) => s.replace('low.front + 0.01', '0'));
  const expected = files['gate.js'].split('\n').findIndex((line) => line.trim() === 'bar(') + 1;
  assert.ok(fit.summary.includes(`leaf.brace (gate.js:${expected})`), fit.summary);
});
test('an overlapping clearance set never compares a shape to itself', async () => {
  const { issues, value } = await execute({
    entry: 'apart.js',
    files: {
      'apart.js': `import {part,box} from 'kiln'
 export function apart(){
 const whole=part(),a=whole.add(box([1,1,1])),b=whole.add(box([1,1,1]),{x:1.25})
 whole.clear(a,[a,b],.1)
 return whole
 }`,
    },
  });
  assert.deepEqual(issues, []);
  const fit = inspectFit(value);
  assert.deepEqual(fit.faults, []);
  assert.equal(fit.distances[0].mm, 250);
});

test('final motion checks include every twentieth and retain adaptive samples between them', async () => {
  const { value, issues } = await execute({ entry: 'gate.js', files, draft: false });
  assert.deepEqual(issues, []);
  const fit = inspectFit(value);
  assert.equal(fit.fixedSamples, 21);
  assert(fit.samples > fit.fixedSamples);
  assert.deepEqual(fit.faults, []);
});
