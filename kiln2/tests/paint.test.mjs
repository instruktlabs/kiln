import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild-wasm';
import { glb } from '../lib/file/glb.js';
import { execute } from '../lib/host/node.js';
import { measure } from '../proof/measure.mjs';
import { inChrome } from './helpers/chrome.mjs';

const job = {
  entry: 'tile.js',
  draft: false,
  files: {
    'tile.js':
      "import {part,box,paint} from 'kiln';\nexport function tile(){\n const tile=part();\n const enamel=paint(({x,y})=>{\n const a=Math.abs(x),b=Math.abs(y),d=a+b;\n const ring=Math.max(a,b);\n const copper='#c6743b',teal='#1e4b4c',ivory='#efdeb3';\n const mark=(a<.045||b<.045||Math.abs(a-b)<.04)&&d<.36;\n const color=ring>.47?teal:ring>.442?copper:ring>.409?ivory:d<.078?copper:mark?ivory:Math.abs(d-.39)<.022?copper:d>.45?ivory:teal;\n return {color,rough:.36};\n });\n tile.add(box([1,1,.08],enamel),{bottom:0});\n return tile;\n}",
  },
};
test('a 512 pixel painted sheet travels inside the GLB', { timeout: 30000 }, async () => {
  const { issues, value } = await execute(job);
  assert.deepEqual(issues, []);
  const bytes = Buffer.from(await glb(value));
  const m = await measure(bytes, Buffer.from(JSON.stringify(value)));
  assert.equal(m.sheets, 1);
  const png = bytes.indexOf(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  assert.ok(png > 20);
  assert.equal(bytes.readUInt32BE(png + 16), 512);
  assert.equal(bytes.readUInt32BE(png + 20), 512);
  const packet = await build({
    stdin: {
      contents:
        "export {execute} from './lib/host/page.js';export {glb,fingerprint} from './lib/file/glb.js'",
      resolveDir: process.cwd(),
    },
    bundle: true,
    platform: 'browser',
    format: 'iife',
    globalName: 'host',
    write: false,
  });
  const other = await inChrome(
    packet.outputFiles[0].text,
    `host.execute(${JSON.stringify(job)}).then(async r=>r.value?host.fingerprint(await host.glb(r.value)):r.issues)`,
  );
  console.log('sheet', m.fingerprint, other);
  assert.equal(other, m.fingerprint);
});
test('the CPU preview samples the saved sheet without a browser', async () => {
  const { picture } = await import('../lib/picture/cpu.js');
  const { value } = await execute(job);
  const painted = await picture(await glb(value));
  assert.ok(painted.length > 9000);
});
