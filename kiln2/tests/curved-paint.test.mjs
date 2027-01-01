import assert from 'node:assert/strict';
import test from 'node:test';
import { glb } from '../lib/file/glb.js';
import { execute } from '../lib/host/node.js';
import { measure } from '../proof/measure.mjs';

const build = (body) =>
  execute(
    {
      entry: 'metal.js',
      draft: false,
      files: {
        'metal.js': `import {rod,ball,paint} from 'kiln'
export function metal(){
 const paintwork=paint(({round,up,x,y,z})=>({color:Math.abs(up)>.9?'#acf':round<180?'#964':'#467',rough:.3,metal:.7,height:.001*Math.sin(52*y+12*x+4*z)}))
 ${body}
}`,
      },
    },
    30000,
  );
async function inspect(body) {
  const { value, issues } = await build(body);
  assert.deepEqual(issues, []);
  const s = value.shapes[0];
  assert.equal(s.uv.length, (s.positions.length * 2) / 3);
  assert(s.uv.every((t) => t > 0 && t < 1));
  assert.equal(s.tangents.length, (s.positions.length * 4) / 3);
  for (let i = 0; i < s.positions.length / 3; i++) {
    const d = [0, 1, 2].reduce((n, j) => n + s.tangents[4 * i + j] * s.normals[3 * i + j], 0);
    assert(Math.abs(d) < 0.00001, String(d));
  }
  const m = await measure(Buffer.from(await glb(value)), Buffer.from(JSON.stringify(value)));
  assert.equal(m.sheets, 2);
  const sheet = value.surfaces[0].sheet;
  const red = (i) =>
    sheet.rgb[3 * (Math.floor(s.uv[2 * i] * 512) + 512 * Math.floor(s.uv[2 * i + 1] * 512))];
  return { s, red };
}
test('paint follows the circumference of a rod with independent caps', async () => {
  const { s, red } = await inspect('return rod([0,0,0],[1,0,0],.12,paintwork)');
  assert.equal(red(5), 153);
  assert.equal(red(16), 68);
  assert.equal(red(51), 170);
  assert.equal(red(s.positions.length / 3 - 1), 170);
  const density = (a, b) =>
    (512 * Math.hypot(s.uv[2 * a] - s.uv[2 * b], s.uv[2 * a + 1] - s.uv[2 * b + 1])) /
    Math.hypot(...[0, 1, 2].map((j) => s.positions[3 * a + j] - s.positions[3 * b + j]));
  assert(Math.abs(density(0, 1) / density(0, 25) - 1) < 0.02);
});
test('painted balls keep complete caps and split the shared rim', async () => {
  const { s } = await inspect('return ball([0,0,0],.3,paintwork)');
  assert.equal(s.indices.length, 24 * 30 * 3);
  for (let i = 0; i < s.indices.length; i += 3) {
    const [a, b, c] = s.indices.slice(i, i + 3).map((j) => s.uv[j * 2]);
    assert(Math.max(a, b, c) - Math.min(a, b, c) < 0.2);
  }
});

test('the CPU view interpolates normals across the centre of curved faces', async () => {
  const { picture } = await import('../lib/picture/cpu.js');
  const { readSheet } = await import('../lib/picture/png.js');
  const { value } = await execute({
    entry: 'smooth.js',
    files: {
      'smooth.js':
        "import {ball,paint} from 'kiln';export function smooth(){return ball([0,0,0],.25,paint(({y})=>({color:'#aaa',rough:.5+.1*y}))) }",
    },
  });
  const pic = await picture(await glb(value), 0, 400, 400, { from: [0, 0, 1] });
  const { data } = readSheet(pic.buffer);
  const row = Array.from({ length: 120 }, (_, i) => data[3 * (400 * 192 + 140 + i)]);
  const biggest = Math.max(...row.slice(1).map((v, i) => Math.abs(v - row[i])));
  assert(biggest < 5, String(biggest));
});

test('a painted post against a base keeps the same exposure and tangent bytes across hosts', async () => {
  const { build } = await import('esbuild-wasm');
  const { inChrome } = await import('./helpers/chrome.mjs');
  const { fingerprint } = await import('../lib/file/glb.js');
  const job = {
    entry: 'post.js',
    draft: false,
    files: {
      'post.js': `import {part,rod,paint} from 'kiln'
 export function post(){
  const root=part()
  root.add(rod([0,0,0],[0,.085,0],.246,'#862'))
  root.add(rod([0,.085,0],[0,.42,0],.124,paint(({y})=>({color:'#624',height:y*.03}))))
  root.add(rod([0,.42,0],[0,.469,0],.167,'#996'))
  return root
 }`,
    },
  };
  const { value, issues } = await execute(job);
  assert.deepEqual(issues, []);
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
    'host.execute(' +
      JSON.stringify(job) +
      ').then(async r=>r.value?host.fingerprint(await host.glb(r.value)):r.issues)',
  );
  assert.equal(other, await fingerprint(await glb(value)));
});
