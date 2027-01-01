import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { glb } from '../lib/file/glb.js';
import { execute } from '../lib/host/node.js';

const file = `import {part,box,paint} from 'kiln'
export function panel(){
 const wall=part().use({close:2,seen:12,triangles:20,megabytes:1})
 const main=wall.add(box([1,1,.1], '#ececec'))
 const pin=wall.add(box([.0001,.0001,.0001],'#df845c'),{bottom:main.top})
 return wall
}`;
const run = (code) => execute({ entry: 'panel.js', files: { 'panel.js': code }, draft: false });
test('weigh reads use and measures real triangles in both a program and its saved file', async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'kiln-weight-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  writeFileSync(join(cwd, 'panel.js'), file);
  const cli = (name) =>
    spawnSync(process.execPath, [resolve('lib/host/cli.js'), 'weigh', name], { cwd, encoding: 'utf8' });
  const r = cli('panel.js');
  assert.equal(r.status, 0, r.stderr);
  const { value } = await run(file);
  const bytes = await glb(value);
  writeFileSync(join(cwd, 'sample.glb'), bytes);
  const s = cli('sample.glb');
  assert.equal(s.status, 0, s.stderr);
  assert.equal(r.stdout, s.stdout);
  assert.match(s.stdout, /2 draws.*2 more.*24 triangles/);
  assert.match(s.stdout, /2 m.*1440/);
  assert.match(s.stdout, /100\.0%.*smaller/);
  assert.match(s.stdout, /4 triangles over/);
  const rows = readFileSync(join(cwd, '.kiln/log.jsonl'), 'utf8')
    .trim()
    .split('\n')
    .map((x) => JSON.parse(x));
  assert.deepEqual(
    rows.map((r) => r.bytes),
    [bytes.length, bytes.length],
  );
  assert.equal(
    rows[0].parts.reduce((n, p) => n + p.small, 0),
    12,
  );
});
test('weigh counts a repeated material sheet only once including all mip levels', async () => {
  const { value, issues } = await run(
    file
      .replace(/const wall=.*/, 'const wall=part()')
      .replace("'#ececec'", "paint(({x})=>({color:x>0?'#000':'#fff'}))"),
  );
  assert.deepEqual(issues, []);
  value.things.push({ ...value.things[1], name: 'other' });
  const { weigh } = await import('../lib/check/weigh.js');
  const result = await weigh(await glb(value));
  assert.equal(result.triangles, 36);
  assert.equal(result.draws, 3);
  assert.equal(result.textureBytes, ((512 * 512 * 4 - 1) / 3) * 4);
  assert.equal(
    result.parts.reduce((n, p) => n + p.triangles, 0),
    36,
  );
});
test('invalid viewing distances are refused before a measurement', async () => {
  const r = await run(file.replace('close:2', 'close:0'));
  assert.match(r.issues[0].message, /close.*positive/);
});

test('weigh reads web textures beside a GLB, never a network or parent path', async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'kiln-web-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const { png } = await import('../lib/picture/png.js');
  const img = png(2, 2, new Uint8Array(12));
  writeFileSync(join(cwd, 'wall.png'), img);
  const { value } = await run(file);
  const raw = Buffer.from(await glb(value));
  const end = 20 + raw.readUInt32LE(12);
  const doc = JSON.parse(raw.subarray(20, end));
  doc.textures = [{ source: 0 }];
  doc.materials[0].pbrMetallicRoughness.baseColorTexture = { index: 0 };
  const read = (uri) => {
    doc.images = [{ uri }];
    const header = Buffer.from(JSON.stringify(doc));
    const json = Buffer.alloc(Math.ceil(header.length / 4) * 4, 32);
    header.copy(json);
    const bytes = Buffer.concat([raw.subarray(0, 20), json, raw.subarray(end)]);
    bytes.writeUInt32LE(json.length, 12);
    bytes.writeUInt32LE(bytes.length, 8);
    writeFileSync(join(cwd, 'web.glb'), bytes);
    return spawnSync(process.execPath, [resolve('lib/host/cli.js'), 'weigh', 'web.glb'], {
      cwd,
      encoding: 'utf8',
    });
  };
  for (const bad of [
    '../wall.png',
    'https://example.invalid/image.png',
    '.env.png',
    'file:///image.png',
  ]) {
    assert.match(read(bad).stderr, /beside the GLB/);
  }
  const r = read('wall.png');
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /20 texture bytes/);
  assert.match(r.stdout, new RegExp(img.length + ' external image bytes'));
});
