import { unzlibSync, zlibSync } from 'fflate';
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
  const channels = rgb.length === width * height * 4 ? 4 : 3;
  if (rgb.length !== width * height * channels) throw Error('Wrong number of picture samples.');
  const header = concat([word(width), word(height), Uint8Array.of(8, channels === 4 ? 6 : 2, 0, 0, 0)]);
  const stride = width * channels,
    scan = new Uint8Array((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const start = y * (stride + 1);
    scan[start] = 1;
    for (let x = 0; x < stride; x++)
      scan[start + 1 + x] = rgb[y * stride + x] - (x < channels ? 0 : rgb[y * stride + x - channels]);
  }
  return concat([
    Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10),
    chunk('IHDR', header),
    chunk('IDAT', zlibSync(scan, { level: 6 })),
    chunk('IEND', new Uint8Array()),
  ]);
}

// Decode the RGB or RGBA horizontal-difference profile written by png() above.
export function readSheet(bytes: ArrayBuffer) {
  const view = new DataView(bytes);
  const channels = view.getUint16(24) === 0x0806 ? 4 : 3;
  const width = view.getUint32(16),
    height = view.getUint32(20);
  if (
    view.getUint32(0) !== 0x89504e47 ||
    (channels === 3 && view.getUint16(24) !== 0x0802) ||
    view.getUint32(37) !== 0x49444154 ||
    width > 4096 ||
    height > 4096
  )
    throw Error('Expected a Kiln RGB sheet.');
  const stride = channels * width;
  const scan = unzlibSync(new Uint8Array(bytes, 41, view.getUint32(33)), {
    out: new Uint8Array((stride + 1) * height),
  });
  const data = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const offset = y * (stride + 1);
    if (scan[offset] !== 1) throw Error('Unknown row filter.');
    for (let i = 0; i < stride; i++)
      data[y * stride + i] = scan[offset + 1 + i] + (i < channels ? 0 : data[y * stride + i - channels]);
  }
  return { width, height, data };
}
