import assert from 'node:assert/strict';
import test from 'node:test';
import { execute } from '../lib/host/node.js';

test('the permission child runs linked files in order with only plain data coming back', async () => {
  const files = {
    'gate.js':
      "import value,{area as measure} from './size.js'; export function gate({width=3}={}){return {width,value,area:measure(width)}}",
    'size.js': 'const v=2;export {v as default}; export const area=x=>x*x',
  };
  const result = await execute({ files, entry: 'gate.js', sizes: { width: 4 } });
  assert.deepEqual(result.issues, []);
  assert.deepEqual(result.value, { width: 4, value: 2, area: 16 });
  const bad = await execute({ files, entry: 'gate.js', sizes: { widt: 4 } });
  assert.match(bad.issues[0].message, /width/);
});
test('line of an exhausted loop, hidden property and throw survive isolation', async () => {
  for (const [code, expected] of [
    ['while(true){}', /step/i],
    [
      'const k=["con","structor"].join(""); return (()=>3)[k]("return 1")()',
      /code|constructor|property/i,
    ],
    ['throw Error("bad axle")', /bad axle/],
    ['Error.prepareStackTrace = () => 3', /trace|read only|frozen|extensible/i],
  ]) {
    const res = await execute({
      entry: 'axle.js',
      files: { 'axle.js': `export function axle(){\n const x=1;\n ${code}\n}` },
      steps: 250,
    });
    assert.equal(res.issues[0]?.file, 'axle.js', JSON.stringify(res));
    assert.equal(res.issues[0]?.line, 3, JSON.stringify(res));
    assert.match(res.issues[0].message, expected);
  }
});
test('invalid input is reported without executing any module', async () => {
  const res = await execute({
    entry: 'a.js',
    files: {
      'a.js': 'throw Error("ran a"); export function a(){}',
      'b.js': 'export const x = Date.now()',
    },
  });
  assert.equal(res.issues[0].file, 'b.js');
  assert.match(res.issues[0].message, /Date/);
});
