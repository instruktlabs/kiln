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
