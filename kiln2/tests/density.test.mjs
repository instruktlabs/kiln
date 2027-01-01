import assert from 'node:assert/strict';
import test from 'node:test';
import { glb } from '../lib/file/glb.js';
import { execute } from '../lib/host/node.js';

async function tile() {
  const { value } = await execute({
    entry: 'tile.js',
    files: {
      'tile.js':
        "import {box,paint} from 'kiln';export function tile(){return box([1,1,.1],paint(({x})=>({color:x>0?'#235':'#acf'})))}",
    },
  });
  return value;
}
test('density reads delivered texel scale and rejects collapsed or repeated charts', async () => {
  const { weigh } = await import('../lib/check/weigh.js');
  const s = await tile();
  const inspect = async () => (await weigh(await glb(s))).parts[0].paint;
  const base = await inspect();
  assert(base?.median > 245 && base?.median < 256, JSON.stringify(base));
  assert(base.tenth / base.median > 0.97);
  assert.equal(base.overlap, 0);
  assert.equal(base.stretched, 0);
  const uv = s.shapes[0].uv;
  uv.copyWithin(32, 40, 48);
  const duplicate = await inspect();
  assert(duplicate.overlap > 0.25 && duplicate.overlap <= 1);
  for (let i = 0; i < 8; i++) uv[i] = 0.2;
  assert((await inspect()).collapsed >= 2);
});
test('the worst scale counts by surface area with a separate stretch measurement', async () => {
  const { weigh } = await import('../lib/check/weigh.js');
  const s = await tile();
  const uv = s.shapes[0].uv;
  for (let i = 32; i < 40; i += 2) uv[i] *= 0.1;
  const result = (await weigh(await glb(s))).parts[0].paint;
  assert(result.tenth < result.median * 0.5);
  assert(result.stretched > 0.4 && result.stretched < 0.43, String(result.stretched));
});
