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
