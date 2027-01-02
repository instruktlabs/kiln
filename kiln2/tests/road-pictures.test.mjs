import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildCrowd } from '../scenes/north-road/pictures/build-crowd.mjs';
import { decodeRGB, encodePortable, encoder } from '../scenes/north-road/pictures/png.mjs';

const here = fileURLToPath(new URL('../scenes/north-road/pictures', import.meta.url));
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const approved = JSON.parse(await readFile(join(here, 'approved.json'), 'utf8'));

test('Each approved original and its generation record are preserved', async () => {
  const files = await readdir(join(here, 'inputs'));
  assert.deepEqual(files.sort(), Object.keys(approved.inputs).sort());
  for (const [name, digest] of Object.entries(approved.inputs)) {
    const bytes = await readFile(join(here, 'inputs', name));
    assert.equal(hash(bytes), digest, name);
    if (name.endsWith('.json')) {
      const { date, made_with, shows, prompt, rights, input } = JSON.parse(bytes);
      assert.ok(date && made_with && shows && prompt && rights);
      if (input) assert.ok(files.includes(input));
    }
  }
});

test('Portable PNG path preserves alpha and detects a damaged source', () => {
  const input = Buffer.from([0, 1, 2, 0, 3, 4, 5, 125, 200, 201, 202, 254, 255, 254, 253, 255]);
  const png = encodePortable(2, 2, input);
  assert.deepEqual(decodeRGB(png, 2, 2).data, input);
  assert.throws(() => decodeRGB(png, 3, 2), /Expected/);
  const corrupt = Buffer.from(png);
  corrupt[44] ^= 1;
  assert.throws(() => decodeRGB(corrupt, 2, 2), /Corrupt/);
});

test(`Clean rebuild matches the four approved outputs using ${encoder}`, async () => {
  const root = await mkdtemp(join(here, '.test-'));
  try {
    const destination = join(root, 'relocated scene', 'pictures');
    const written = await buildCrowd(pathToFileURL(destination));
    const names = Object.keys(approved.outputs).sort();
    assert.deepEqual(
      written.sort(),
      names.map((name) => join(destination, name)),
    );
    assert.deepEqual((await readdir(destination)).sort(), names);
    for (const name of names) {
      const bytes = await readFile(join(destination, name));
      const ref = approved.outputs[name];
      if (name.endsWith('.png')) {
        const { data, channels } = decodeRGB(bytes, ref.width, ref.height);
        assert.equal(channels, 4);
        assert.equal(hash(data), ref.rgba, `${name} RGBA`);
      }
      if (!ref.rgba || encoder === 'sharp 0.35.5') {
        assert.equal(hash(bytes), ref.sha256, `${name} bytes`);
      }
    }
  } finally {
    assert.equal(dirname(root), here);
    await rm(root, { recursive: true, force: true });
  }
});

test('finished portraits meet matching skin at the edges, keep light eyes and retain the living palette', async () => {
  const { finishPortrait, skinRGB, strands } = await import('../scenes/north-road/pictures/finish.mjs');
  const sample = [183, 121, 96];
  const base = skinRGB(sample, false);
  assert.ok(base[1] > base[0] && base[0] > base[2]);
  assert.deepEqual(skinRGB(sample, true), sample);
  assert.deepEqual(finishPortrait([24, 18, 8, 0], base, false), [...base, 255]);
  assert.deepEqual(finishPortrait([213, 216, 185, 255], base, true), [213, 216, 185, 255]);
  const hair = Array.from({ length: 128 }, (_, i) => strands(i / 128, 0.4));
  assert.ok(Math.max(...hair) - Math.min(...hair) > 0.4);
});

test('skin detail follows the sampled cheek, with seamless borders and no change to flat skin', async () => {
  const { skinDetail } = await import('../scenes/north-road/pictures/finish.mjs');
  const plain = skinDetail(() => [134, 109, 90]);
  const patch = skinDetail((u, v) => [131 + 8 * Math.cos(u * 3), 108 + 11 * Math.sin(v), 88]);
  const data = Array.from({ length: 100 }, (_, i) => patch(i / 100, 0.35));
  assert.ok(Math.max(...data) - Math.min(...data) > 0.09);
  assert.ok(Math.abs(patch(0, 0.5) - patch(1, 0.5)) < 1e-6);
  assert.ok(Math.abs(patch(0.25, 0) - patch(0.25, 1)) < 1e-6);
  // A subpixel step cannot jump straight to another cheek sample.
  for (let j = 1; j <= 44; j++) {
    const u = (j - 0.5) / 44;
    assert.ok(Math.abs(patch(u - 0.0001, 0.35) - patch(u + 0.0001, 0.35)) < 0.016);
  }
  assert.ok(Math.abs(plain(0.73, 0.24) - 1) < 1e-6);
});

test('undead portraits inherit the hue of the underlying skin, including warmer photos', async () => {
  const { finishPortrait } = await import('../scenes/north-road/pictures/finish.mjs');
  const [r, g, b] = finishPortrait([191, 140, 129, 255], [134, 146, 115], false, true);
  assert.ok(g > r && r > b);
});
