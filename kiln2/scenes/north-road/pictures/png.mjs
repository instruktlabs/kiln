import { crc32, deflateSync } from 'node:zlib';

export { decodeRGB } from '../../../examples/portraits/decode.mjs';

const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function chunk(type, data) {
  const bytes = Buffer.alloc(12 + data.length);
  bytes.writeUInt32BE(data.length);
  bytes.write(type, 4, 'ascii');
  data.copy(bytes, 8);
  bytes.writeUInt32BE(crc32(bytes.subarray(4, -4)), 8 + data.length);
  return bytes;
}

export function encodePortable(width, height, rgba) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; ++y) rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  return Buffer.concat([
    signature,
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// Match the original encoder when installed. The node:zlib path has precisely
// the same colour and alpha samples with different compressed bytes.
const sharp = await import('sharp').then(
  (m) => m.default,
  (error) => {
    if (error.code === 'ERR_MODULE_NOT_FOUND' || /Could not load the "sharp" module/.test(error.message))
      return null;
    throw error;
  },
);
export const encoder = sharp ? `sharp ${sharp.versions.sharp}` : 'node:zlib';
export async function encodeRGBA(width, height, rgba) {
  if (rgba.length !== width * height * 4) throw Error('Incomplete RGBA');
  if (!sharp) return encodePortable(width, height, rgba);
  return sharp(rgba, { raw: { width, height, channels: 4 } })
    .png()
    .toBuffer();
}
