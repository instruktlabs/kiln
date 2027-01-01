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
  await sameInChrome(job, m);
});
async function sameInChrome(job, m) {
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
}
test('the CPU preview samples the saved sheet without a browser', async () => {
  const { picture } = await import('../lib/picture/cpu.js');
  const { value } = await execute(job);
  const painted = await picture(await glb(value));
  assert.ok(painted.length > 9000);
});

const relief = {
  ...job,
  files: {
    'tile.js': `import {box,paint} from 'kiln'
export function tile(){
 const brass=paint(({x,y})=>({color:'#ac773f',metal:x>0?.98:.14,rough:y>0?.25:.84,height:.002*Math.sin(70*x)}))
 return box([.8,.8,.08],brass)
}`,
  },
};
test('a change of relief, metal or roughness is visible in the file and in the CPU picture', async () => {
  const { value, issues } = await execute(relief);
  assert.deepEqual(issues, []);
  const bytes = Buffer.from(await glb(value));
  const report = await measure(bytes, Buffer.from(JSON.stringify(value)));
  assert.equal(report.sheets, 3);
  const doc = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)));
  const mat = doc.materials[0],
    g = doc.meshes[0].primitives[0];
  assert(Number.isInteger(g.attributes.TANGENT));
  assert(Number.isInteger(mat.normalTexture.index));
  assert(Number.isInteger(mat.pbrMetallicRoughness.metallicRoughnessTexture.index));
  assert.equal(mat.pbrMetallicRoughness.metallicFactor, 1);
  const { picture } = await import('../lib/picture/cpu.js');
  const { readSheet } = await import('../lib/picture/png.js');
  const shown = async (s) => {
    const pixels = await picture(await glb(s), 0, 320, 240);
    return readSheet(Uint8Array.from(pixels).buffer).data;
  };
  const painted = await shown(value);
  for (const key of ['normal', 'orm']) {
    const sheet = value.surfaces[0].sheet;
    const copy = { ...sheet };
    delete copy[key];
    const plain = await shown({ ...value, surfaces: [{ ...value.surfaces[0], sheet: copy }] });
    const changed = painted.filter((n, i) => Math.abs(n - plain[i]) > 6).length;
    assert(changed > painted.length * 0.013, `${key} ${changed}`);
  }
});
test('one material with a constant height needs no normal map', async () => {
  const { value } = await execute({
    ...relief,
    files: { 'tile.js': relief.files['tile.js'].replace('.002*Math.sin(70*x)', '.003') },
  });
  assert.equal(value.surfaces[0].sheet.normal, undefined);
  assert(value.surfaces[0].sheet.orm);
});

test('thin edges and broad faces share one physical texel scale without overlapping', async () => {
  const { value } = await execute(job);
  const { positions: p, uv } = value.shapes[0],
    density = [],
    charts = [];
  for (let f = 0; f < 6; f++) {
    const i = 12 * f,
      t = 8 * f;
    for (const a of [1, 2]) {
      const length = Math.hypot(...[0, 1, 2].map((k) => p[i + k + 3 * a] - p[i + k]));
      density.push((512 * Math.hypot(uv[t + a * 2] - uv[t], uv[t + a * 2 + 1] - uv[t + 1])) / length);
    }
    const region = { x: uv[t], y: uv[t + 1], right: uv[t + 6], bottom: uv[t + 7] };
    assert(region.x > 0 && region.y > 0 && region.right < 1 && region.bottom < 1);
    for (const r of charts)
      assert(region.x >= r.right || r.x >= region.right || region.y >= r.bottom || r.y >= region.bottom);
    charts.push(region);
  }
  assert(Math.min(...density) > 240, String(density));
  assert(Math.max(...density) / Math.min(...density) < 1.06, String(density));
});

test('angular paint boundaries keep the same side of a diagonal in both hosts', async () => {
  const fixture = {
    ...job,
    files: {
      'tile.js': `import {box,paint} from 'kiln'
 export function tile(){
   return box([1,1,.079],paint(({x,y})=>{
    const angle=Math.atan2(y,x)
    const bright=Math.sin(8*angle)>0
    return {color:bright?'#ffeac2':'#bc5840',metal:bright?.1:.75}
   }))
 }`,
    },
  };
  const { value, issues } = await execute(fixture);
  assert.deepEqual(issues, []);
  const bytes = Buffer.from(await glb(value));
  await sameInChrome(fixture, await measure(bytes, Buffer.from(JSON.stringify(value))));
});

test('the shared angle preserves quadrants, precision and signed zeros', async () => {
  const { polarAngle } = await import('../lib/host/angle.js');
  const values = [-Infinity, -1e308, -1, -0.1, -0, 0, 1e-200, 0.35, 1, 1e308, Infinity, NaN];
  for (const x of values)
    for (const y of values) {
      const ref = Math.atan2(y, x),
        got = polarAngle(y, x);
      if (!ref) assert(Object.is(ref, got));
      else assert(Math.abs(ref - got) < 1e-15);
    }
  for (let i = -5000; i <= 5000; i++)
    assert(Math.abs(polarAngle(i, 1743) - Math.atan2(i, 1743)) < 1e-15);
});
