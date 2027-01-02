import assert from 'node:assert/strict';
import test from 'node:test';
import { validateBytes } from 'gltf-validator';
import { glb } from '../lib/file/glb.js';
import { execute } from '../lib/host/node.js';
import { loadModel } from '../lib/picture/cpu.js';

test('head has an editable nose, matching eyes, groomed hair and named expressions in the saved GLB', async () => {
  const { issues, value } = await execute({
    files: {
      'portrait.js': `import {head,hair} from 'kiln/people';
export function portrait(){
 const f=head({age:44, iris:'#597237',nose:{tip:.022,bridge:.014}});
 f.add(hair(f.brows,'#543121',{long:.008,comb:'+x'}),{as:'brows'});
 f.add(hair(f.scalp,'#402d1d',{long:.055,comb:'-z'}),{as:'hair'});
 f.add(hair(f.beard,'#543a29',{long:.012}),{as:'beard'});
 f.shows({blink:f.looks.blink,smile:f.looks.smile,stern:f.looks.stern});
 return f;
}`,
    },
    entry: 'portrait.js',
    draft: true,
  });
  assert.deepEqual(issues, []);
  const file = await glb(value),
    { issues: report } = await validateBytes(file);
  assert.equal(report.numErrors + report.numWarnings, 0, JSON.stringify(report.messages.slice(0, 5)));
  const scene = await loadModel(file, 0);
  for (const name of ['hair', 'brows', 'beard', 'left_iris', 'right_iris'])
    assert.ok(scene.getObjectByName(name), name);
  const face = scene.getObjectByName('face');
  assert.deepEqual(Object.keys(face.morphTargetDictionary), ['blink', 'smile', 'stern']);
  for (const shape of face.geometry.morphAttributes.position)
    assert.ok(shape.array.some((n) => Math.abs(n) > 0.001));
});

test('untextured vertex tint reaches the CPU portrait', async () => {
  const { picture } = await import('../lib/picture/cpu.js');
  const { readSheet } = await import('../lib/picture/png.js');
  const { value } = await execute({
    files: {
      'patch.js': "import {box} from 'kiln';export function patch(){return box([1,1,1],'#ffffff')}",
    },
    entry: 'patch.js',
    draft: true,
  });
  const g = value.shapes[0];
  g.colors = g.positions.map((_, i) => (i % 3 === 0 ? 1 : 0));
  const bytes = await picture(await glb(value), 0, 128, 128, { from: [0, 0, 1] });
  const { data } = readSheet(bytes.buffer);
  const i = (64 * 128 + 64) * 3;
  assert.ok(data[i] > 80 && data[i + 1] === 0, JSON.stringify(Array.from(data.slice(i, i + 3))));
});
test('an unused animation does not turn a joint in the rest pose', async () => {
  const { value } = await execute({
    files: {
      'bar.js':
        "import {box,part} from 'kiln';export function bar(){const p=part();const a=p.add(box([.1,.2,.3]),{as:'door'});p.clip('shut',[[0,a.to(90)],[1,a.to(0)]]);return p}",
    },
    entry: 'bar.js',
    draft: true,
  });
  const file = await glb(value),
    json = JSON.parse(
      Buffer.from(file)
        .subarray(20, 20 + Buffer.from(file).readUInt32LE(12))
        .toString(),
    );
  assert.deepEqual(json.nodes.find((t) => t.name === 'door').rotation ?? [0, 0, 0, 1], [0, 0, 0, 1]);
});
