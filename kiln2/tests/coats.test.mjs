import assert from 'node:assert/strict';
import test from 'node:test';
import { glb } from '../lib/file/glb.js';
import { execute } from '../lib/host/node.js';
import { measure } from '../proof/measure.mjs';

const run = (code) =>
  execute(
    {
      entry: 'panel.js',
      draft: false,
      files: { 'panel.js': "import {part,box,paint} from 'kiln';export function panel(){" + code + '}' },
    },
    30000,
  );
function pixel(value, face, u, v, channel, map = 'rgb') {
  const { uv } = value.shapes[0];
  const sheet = value.surfaces[0].sheet;
  const address = (k, t, step) =>
    Math.floor(sheet.size * ((1 - t) * uv[face * 8 + k] + t * uv[face * 8 + k + step]));
  return sheet[map][3 * (address(0, u, 2) + sheet.size * address(1, v, 4)) + channel];
}
test('coats see the colour underneath in order, with edge measured in metres', async () => {
  const { value, issues } = await run(`
 const board=box([2,1,.05],paint('#255',{rough:.6}))
 board.paint(({edge},under)=>({...under,color:edge<.15?'#fc8':under.color}))
 board.paint((at,under)=>({...under,color:under.color==='#fc8'?'#a60':'#319'}))
 return board
 `);
  assert.deepEqual(issues, []);
  assert.equal(pixel(value, 4, 0.03, 0.5, 0), 170);
  assert.equal(pixel(value, 4, 0.1, 0.5, 0), 51);
  assert.equal(value.surfaces[0].rough, 0.6);
});
test('openness is measured against the placed neighbour and packed in red', async () => {
  const { value, issues } = await run(`
 const p=part()
 const wall=p.add(box([1,1,.06],paint(({open})=>({color:open<.4?'#722':'#ddc'}))))
 p.add(box([.52,.7,.06],'#a54'),{back:wall.front+.008})
 return p
 `);
  assert.deepEqual(issues, []);
  assert.equal(pixel(value, 4, 0.5, 0.5, 0), 119);
  assert.equal(pixel(value, 5, 0.5, 0.5, 0), 221);
  assert(pixel(value, 4, 0.5, 0.5, 0, 'orm') < 102);
  assert.equal(pixel(value, 5, 0.5, 0.5, 0, 'orm'), 255);
  const file = Buffer.from(await glb(value));
  const doc = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)));
  assert.equal(
    doc.materials[0].occlusionTexture.index,
    doc.materials[0].pbrMetallicRoughness.metallicRoughnessTexture.index,
  );
  assert.equal((await measure(file, Buffer.from(JSON.stringify(value)))).sheets, 2);
});
test('plain finishes keep clear coat, opacity and sheen strength through delivery', async () => {
  const { value, issues } = await run(
    "return box([1,1,.05],paint('#fff',{coat:.6,seeThrough:.15,fuzz:.25}))",
  );
  assert.deepEqual(issues, []);
  const file = Buffer.from(await glb(value));
  const doc = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)));
  const mat = doc.materials[0];
  assert.equal(mat.extensions.KHR_materials_clearcoat.clearcoatFactor, 0.6);
  assert.deepEqual(mat.extensions.KHR_materials_sheen.sheenColorFactor, [0.25, 0.25, 0.25]);
  assert.equal(mat.alphaMode, 'BLEND');
  assert.equal(mat.pbrMetallicRoughness.baseColorFactor[3], 0.85);
  await measure(file, Buffer.from(JSON.stringify(value)));
});
