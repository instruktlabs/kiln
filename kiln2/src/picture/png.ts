import { zlibSync } from 'fflate';
import { concat } from './util.js';

function word(n: number) {
  return Uint8Array.of(n >>> 24, n >>> 16, n >>> 8, n);
}
const table = Uint32Array.from({ length: 256 }, (_, i) => {
  let c = i;
  for (let j = 0; j < 8; j++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
function chunk(type: string, bytes: Uint8Array) {
  const payload = concat([new TextEncoder().encode(type), bytes]);
  let c = 0xffffffff;
  for (const b of payload) c = table[(c ^ b) & 255] ^ (c >>> 8);
  return concat([word(bytes.length), payload, word(c ^ 0xffffffff)]);
}
export function png(width: number, height: number, rgb: Uint8Array) {
  if (rgb.length !== width * height * 3) throw Error('Wrong number of picture samples.');
  const header = concat([word(width), word(height), Uint8Array.of(8, 2, 0, 0, 0)]);
  const stride = width * 3,
    scan = new Uint8Array((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const start = y * (stride + 1);
    scan[start] = 1;
    for (let x = 0; x < stride; x++)
      scan[start + 1 + x] = rgb[y * stride + x] - (x < 3 ? 0 : rgb[y * stride + x - 3]);
  }
  return concat([
    Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10),
    chunk('IHDR', header),
    chunk('IDAT', zlibSync(scan, { level: 6 })),
    chunk('IEND', new Uint8Array()),
  ]);
}
