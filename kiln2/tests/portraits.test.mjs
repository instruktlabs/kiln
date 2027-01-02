import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { buildRig } from '../dist/host/sdk.js';
import { words } from '../lib/host/library.js';

test('the chapter list and task search lead to the packaged portrait workflow', () => {
  const index = words('chapters');
  assert.ok(words().includes(index));
  for (const topic of ['people', 'surfaces', 'portraits']) assert.ok(index.includes(topic));
  assert.match(words('face texture'), /portraits.md/);
  assert.match(words('people'), /words portraits/);
  assert.match(words('portraits'), /examples\/portraits\/pair.mjs/);
  assert.match(readFileSync('skills/kiln-author/SKILL.md', 'utf8'), /references\/portraits.md/);
});
test('the installed portrait recipe makes a living and undead pair with one texture and a head turn', async () => {
  const { pair } = await import('../examples/portraits/model.mjs');
  const record = pair();
  // Front eye in the first tile, bright undead eye in the second.
  const { rgb, size } = record.surfaces[0].sheet;
  const bytes = Buffer.from(rgb, 'base64');
  function pixel(row, x, y) {
    const i = ((row * 240 + y) * size + x) * 3;
    return Array.from(bytes.subarray(i, i + 3));
  }
  const [r, g] = pixel(0, 91, 116);
  assert.ok(r < 145 && g < 145);
  assert.deepEqual(pixel(1, 91, 116), [213, 216, 185]);
  const { shape } = await import('../examples/zombies/body.js');
  const { ink } = shape(0);
  for (const [index, mesh] of record.shapes.entries()) {
    let eyes = 0,
      lips = 0;
    for (let i = 0; i < ink.length; i += 4) {
      if (ink[i + 2] <= 0.01) continue;
      const v = mesh.uv[i / 2 + 1] * 5 - index;
      assert.ok(v > 0 && v < 1);
      if (ink[i + 1] > 0.45 && ink[i + 1] < 0.58) {
        assert.ok(v < 0.55);
        eyes++;
      }
      if (ink[i + 1] < 0.3) {
        assert.ok(v > 0.69);
        lips++;
      }
    }
    assert.ok(eyes && lips);
  }
  const { glb, report } = await buildRig(record, 'model.mjs');
  assert.equal(report.issues.numWarnings, 0);
  const file = Buffer.from(glb);
  const doc = JSON.parse(file.toString('utf8', 20, 20 + file.readUInt32LE(12)));
  assert.equal(doc.meshes.length, 2);
  assert.equal(doc.images.length, 1);
  assert.equal(doc.skins.length, 2);
  assert.equal(doc.animations.length, 1);
  assert.ok(doc.images[0].bufferView >= 0);
  for (const m of doc.meshes) assert.ok(m.primitives[0].attributes.TEXCOORD_0 >= 0);
});

test('the included portrait is the original source crop with no resampling', async () => {
  const { firstPortrait } = await import('../tools/portrait-input.mjs');
  const { decodeRGB } = await import('../examples/portraits/decode.mjs');
  const read = (b) => decodeRGB(b, 314, 314).data;
  assert.deepEqual(read(readFileSync('examples/portraits/face.png')), read(firstPortrait()));
});

test('a linked example directory still writes the GLB in the caller directory', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'kiln-portrait-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const link = join(dir, 'linked');
  symlinkSync(resolve('examples/portraits'), link, process.platform === 'win32' ? 'junction' : 'dir');
  execFileSync(process.execPath, [join(link, 'pair.mjs')], { cwd: dir, windowsHide: true });
  assert.equal(readFileSync(join(dir, 'pair.glb')).toString('ascii', 0, 4), 'glTF');
});
