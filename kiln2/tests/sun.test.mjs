import assert from 'node:assert/strict';
import test from 'node:test';
import { glb } from '../lib/file/glb.js';
import { execute } from '../lib/host/node.js';
import { inspectPicture } from '../lib/picture/inspect.js';
import { readSheet } from '../lib/picture/png.js';

async function patch(color = '#c0362c', rough = 0.74, metal = 0) {
  const { value, issues } = await execute({
    entry: 'tile.js',
    files: {
      'tile.js':
        "import {box,paint} from 'kiln';export function tile(){return box([1,1,.1],paint('" +
        color +
        "',{rough:" +
        rough +
        ',metal:' +
        metal +
        '}))}',
    },
  });
  assert.deepEqual(issues, []);
  return glb(value);
}
test('a failed lamp process falls back with a reason and a real PNG', async () => {
  const bytes = await patch();
  const p = await inspectPicture(bytes, 0, 205, 137, {}, () => {
    throw Error('No hardware adapter');
  });
  assert.equal(p.renderer, 'CPU');
  assert.match(p.reason, /No hardware/);
  const image = readSheet(Uint8Array.from(p.png).buffer);
  assert.equal(image.width, 205);
  assert.equal(image.height, 137);
  await assert.rejects(
    inspectPicture(new Uint8Array(), 0, 51, 43, {}, () => {
      throw Error('lost');
    }),
    /binary GLB/,
  );
});
test('a diagnostic cut always uses the exact section renderer', async () => {
  const p = await inspectPicture(await patch(), 0, 201, 101, { cut: { axis: 'x', at: 0 } }, () =>
    assert.fail('unexpected GPU'),
  );
  assert.equal(p.renderer, 'CPU');
  assert.match(p.reason, /section/);
});
if (process.env.KILN_TEST_GPU === '1') {
  test('the calibrated GPU sun and sky preserve a matte patch within five code values', async () => {
    const p = await inspectPicture(await patch(), 0, 321, 217, { from: [0, 0, 1] });
    assert.equal(p.renderer, 'WebGPU', p.reason);
    const image = readSheet(Uint8Array.from(p.png).buffer);
    const i = (108 * 321 + 160) * 3;
    const rgb = Array.from(image.data.slice(i, i + 3));
    console.log('GPU centre', rgb);
    const samples = [];
    for (const [color, rough, metal] of [
      ['#131313', 0.74, 0],
      ['#414141', 0.74, 0],
      ['#cccccc', 0.74, 0],
      ['#cccccc', 0.32, 1],
    ]) {
      const q = await inspectPicture(await patch(color, rough, metal), 0, 321, 217, { from: [0, 0, 1] });
      assert.equal(q.renderer, 'WebGPU', q.reason);
      const pixel = readSheet(q.png.buffer).data.slice(i, i + 3);
      console.log(color, rough, metal, Array.from(pixel));
      samples.push(pixel[0]);
    }
    assert(samples[0] > 0 && samples[0] < samples[1] && samples[1] < samples[2]);
    assert(samples[3] > 0 && samples[3] < 255 && samples[3] !== samples[2]);
    assert(rgb.every((c, j) => Math.abs(c - [192, 54, 44][j]) <= 5));
  });
}

if (process.env.KILN_TEST_GPU === '1') {
  test('a sampled colour reaches the GPU with its normal and roughness maps', async () => {
    const { value, issues } = await execute({
      entry: 'board.js',
      files: {
        'board.js':
          "import {box,paint} from 'kiln';export function board(){return box([1,1,.1],paint(()=>({color:'#c0362c',rough:.74,height:.001}))) }",
      },
    });
    assert.deepEqual(issues, []);
    const p = await inspectPicture(await glb(value), 0, 321, 217, { from: [0, 0, 1] });
    assert.equal(p.renderer, 'WebGPU', p.reason);
    const i = (108 * 321 + 160) * 3;
    const rgb = Array.from(readSheet(p.png.buffer).data.slice(i, i + 3));
    console.log('textured', rgb);
    assert(rgb.every((c, j) => Math.abs(c - [192, 54, 44][j]) <= 5));
  });
}
