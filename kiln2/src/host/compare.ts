import { randomInt } from 'node:crypto';
import { lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';
import { Box3 } from 'three';
import { glb } from '../file/glb.js';
import { loadModel, picture, type View } from '../picture/cpu.js';
import { png, readSheet } from '../picture/png.js';
import type { RecordData } from '../record/data.js';
import { find, list } from './library.js';
import { execute } from './node.js';
import { verify } from './save.js';

function output(parts: string[], name: string, data: Uint8Array) {
  let base = '.';
  for (const part of ['.kiln', ...parts]) {
    base = join(base, part);
    if (!lstatSync(base, { throwIfNoEntry: false })) mkdirSync(base);
    if (!lstatSync(base).isDirectory()) throw Error('Expected a regular directory at ' + base);
  }
  const path = join(base, name);
  const file = lstatSync(path, { throwIfNoEntry: false });
  if (file && (!file.isFile() || file.nlink !== 1)) throw Error('Expected an ordinary picture path.');
  writeFileSync(path, data);
  return path;
}

export function eyes() {
  const pixels = new Uint8Array(320 * 112 * 3).fill(244);
  const digits = String(randomInt(1000, 10000));
  const segments = [119, 36, 93, 109, 46, 107, 123, 37, 127, 111];
  for (let i = 0; i < digits.length; i++) {
    const bits = segments[Number(digits[i])];
    for (let j = 0; j < 7; j++) {
      if (!(bits & (1 << j))) continue;
      const across = j % 3 === 0,
        x0 = 24 + i * 72 + (j % 3 === 2 ? 40 : 0),
        y0 = 12 + Math.floor(j / 3) * 40;
      for (let y = y0; y < y0 + (across ? 8 : 48); y++) {
        const start = (y * 320 + x0) * 3;
        pixels.fill(32, start, start + (across ? 48 : 8) * 3);
      }
    }
  }
  const path = output([], 'eyes.png', png(320, 112, pixels));
  return 'Open ' + path + ' and read the four digits back to the person checking your setup.';
}

async function reference(stem: string, against: string) {
  if (against.endsWith('.glb')) return readFileSync(against);
  if (against.endsWith('.js')) {
    const file = find(against),
      dir = dirname(file);
    const files = Object.fromEntries(
      list(dir).map((p) => [relative(dir, p).replaceAll('\\', '/'), readFileSync(p, 'utf8')]),
    );
    const { issues, value } = await execute({ entry: basename(file), files, draft: true });
    if (issues.length) throw Error(issues.map((i) => i.message).join('\n'));
    return glb(value as RecordData);
  }
  const base = join('saved', stem);
  if (against !== 'last' && !/^[1-9]\d*$/.test(against))
    throw Error('Use a GLB, program, last or a revision number.');
  for (const dir of ['saved', base])
    if (!lstatSync(dir, { throwIfNoEntry: false })?.isDirectory())
      throw Error('No saved revisions for ' + stem);
  const latest = () =>
    readdirSync(base)
      .filter((n) => /^[1-9]\d*$/.test(n))
      .sort((a, b) => Number(b) - Number(a))[0];
  const revision = against === 'last' ? latest() : against;
  if (!revision) throw Error('No saved revisions for ' + stem);
  const dir = join(base, revision),
    path = join(dir, 'fingerprints.json');
  if (!lstatSync(dir).isDirectory() || !lstatSync(path).isFile())
    throw Error('Missing revision fingerprints.');
  const hashes = JSON.parse(readFileSync(path, 'utf8'));
  const name = stem + '.glb';
  if (!Object.hasOwn(hashes, name)) throw Error('Missing GLB fingerprint.');
  verify(dir, hashes);
  return readFileSync(join(dir, name));
}

export async function compare(
  bytes: Uint8Array,
  stem: string,
  against: string,
  seconds: number,
  view: View,
) {
  const old = await reference(stem, against);
  const frame = new Box3();
  for (const input of [old, bytes]) frame.expandByObject(await loadModel(input, seconds), true);
  const width = 960,
    height = 540,
    stride = width * 3;
  const pixels = new Uint8Array(stride * height * 2);
  let different = 0;
  for (const [index, input] of [old, bytes].entries()) {
    const encoded = await picture(input, seconds, width, height, view, frame);
    const { data } = readSheet(Uint8Array.from(encoded).buffer);
    for (let y = 0; y < height; y++) {
      const start = y * stride;
      pixels.set(data.subarray(start, start + stride), start * 2 + index * stride);
      if (index)
        for (let x = 0; x < stride; x += 3) {
          const a = start * 2 + x,
            b = start + x;
          if (pixels[a] !== data[b] || pixels[a + 1] !== data[b + 1] || pixels[a + 2] !== data[b + 2])
            different++;
        }
    }
  }
  const path = output([stem], 'compare.png', png(width * 2, height, pixels));
  return { path, different, total: width * height };
}
