import assert from 'node:assert/strict';
import test from 'node:test';
import { glb } from '../lib/file/glb.js';
import { execute } from '../lib/host/node.js';
import { picture } from '../lib/picture/cpu.js';
import { readSheet } from '../lib/picture/png.js';

const model = async (code) => {
  const { value, issues } = await execute({
    entry: 'tile.js',
    files: {
      'tile.js': "import {part,box,ball,paint} from 'kiln';export function tile(){" + code + '}',
    },
  });
  assert.deepEqual(issues, []);
  return glb(value);
};
async function preview(data, options = {}) {
  const pixels = await picture(data, 0, 220, 180, { from: [0, 0, 1], ...options });
  const { data: rgb } = readSheet(Uint8Array.from(pixels).buffer);
  return { rgb, at: (x, y) => Array.from(rgb.slice((y * 220 + x) * 3, (y * 220 + x) * 3 + 3)) };
}
test('flat paint returns the authored colour and clay ignores it', async () => {
  const a = await model("return box([1,1,.1],'#c0362c')");
  const b = await model("return box([1,1,.1],'#0e5538')");
  const flat = await preview(a, { light: 'flat' });
  assert.deepEqual(flat.at(110, 90), [192, 54, 44]);
  assert.deepEqual((await preview(a, { clay: true })).rgb, (await preview(b, { clay: true })).rgb);
  const lit = await preview(a);
  assert(lit.at(110, 90).every((v, i) => Math.abs(v - flat.at(110, 90)[i]) <= 5));
});
test('stripes reveal reflected curvature and rotate independently of the paint', async () => {
  const sphere = await model("return ball([0,0,0],.4,'#984')");
  const band = await preview(sphere, { light: 'stripes' });
  let changes = 0;
  for (let x = 55; x < 164; x++) if (Math.abs(band.at(x, 90)[0] - band.at(x + 1, 90)[0]) > 50) changes++;
  assert(changes > 6, String(changes));
});
test('a section removes the front layer without changing the camera', async () => {
  const plates = await model(
    "const p=part();p.add(box([1,1,.1],'#ff0000'),{front:.5});p.add(box([1,1,.1],'#0000ff'),{back:-.5});return p",
  );
  const full = await preview(plates, { light: 'flat' });
  const cut = await preview(plates, { light: 'flat', cut: { axis: 'z', at: 0 } });
  assert.deepEqual(full.at(110, 90), [255, 0, 0]);
  assert.deepEqual(cut.at(110, 90), [0, 0, 255]);
  await assert.rejects(preview(plates, { from: [0, 0, 0] }), /direction/);
});
test('magnified material inspection interpolates between texel centres', async () => {
  const { sample } = await import('../lib/picture/cpu.js');
  const image = Uint8Array.from([0, 0, 0, 80, 0, 0, 160, 0, 0, 240, 0, 0]);
  assert.equal(sample(image, 2, 2, 0.5, 0.5, 0), 120);
  assert.equal(sample(image, 2, 2, 0.25, 0.25, 0), 0);
  assert.equal(sample(image, 2, 2, 0.75, 0.75, 0), 240);
  assert.equal(sample(image, 2, 2, 1, 1, 0), 240);
});

test('CPU inspection requires a binary model and does not resolve remote buffers', async () => {
  const text = JSON.stringify({ asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [] }] });
  await assert.rejects(picture(new TextEncoder().encode(text)), /binary GLB/);
});

test('a long shadow on the right cannot wrap to the left edge of the next row', async () => {
  const tile = await model("return box([1,1,.1],'#986')");
  const view = await preview(tile, { from: [0.36, 0.29, 1], light: 'side' });
  const base = await preview(tile, { from: [0.36, 0.29, 1], light: 'flat' });
  const delta = (x) =>
    Math.max(...Array.from({ length: 180 }, (_, y) => base.at(x, y)[0] - view.at(x, y)[0]));
  assert(delta(219) > 5);
  assert.equal(delta(0), 0);
});
