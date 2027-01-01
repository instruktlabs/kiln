import assert from 'node:assert/strict';
import test from 'node:test';
import { glb } from '../lib/file/glb.js';
import { execute } from '../lib/host/node.js';
import { measure } from '../proof/measure.mjs';

const text = `import {limb,egg,blend,soft,wrap,outermost,box,part} from 'kiln';
export function load(){
 const p=part();
 const form=blend(.015,limb([0,.16,-.18],[0,.16,.18],.12,.12),egg([0,.17,.15],[.13,.14,.12]));
 const skin=p.add(soft(form,'#864',{detail:.018}));
 const strap=p.add(wrap(skin,{along:[[0,.16,-.08],[0,.16,.025]],thick:.01,off:-.001},'#511'));
 const at=outermost(strap,[0,.16,0],'+x');
 p.add(box([.04,.04,.04],'#ffe'),{against:at,as:'buckle'});
 return p;
}`;
test('a band follows a blended form and supports a buckle at the outer surface', async () => {
  const r = await execute({ entry: 'load.js', files: { 'load.js': text }, draft: false });
  assert.deepEqual(r.issues, []);
  const buckle = r.value.things.find((t) => t.name === 'buckle');
  assert.ok(Math.abs(buckle.matrix[12] - 0.149) < 0.002, String(buckle.matrix[12]));
  const bytes = await glb(r.value);
  const m = await measure(Buffer.from(bytes), Buffer.from(JSON.stringify(r.value)));
  assert.ok(m.triangles > 500);
  assert.equal(m.draws, 3);
});
test('very fine detail fails at the soft call before allocating a large grid', async () => {
  const r = await execute({ entry: 'load.js', files: { 'load.js': text.replace('.018', '.00001') } });
  assert.match(r.issues[0].message, /detail/);
  assert.equal(r.issues[0].line, 5);
});

test('the surface that supports a wrap or clasp is named and measured', async () => {
  const { inspectFit } = await import('../lib/check/fit.js');
  const run = async (s) => {
    const { issues, value } = await execute({ entry: 'load.js', files: { 'load.js': s } });
    assert.deepEqual(issues, []);
    return inspectFit(value);
  };
  const good = await run(text);
  assert.deepEqual(good.faults, []);
  assert.deepEqual(
    good.connections.map((c) => c.message),
    ['strap meets skin', 'buckle meets strap'],
  );
  const loose = await run(text.replace('against:at', 'against:at.out(.03)'));
  assert.deepEqual(
    loose.connections.map((c) => c.message),
    ['strap meets skin'],
  );
  assert.equal(loose.faults[0].kind, 'floats');
  assert.match(loose.faults[0].message, /buckle.*strap/);
});
