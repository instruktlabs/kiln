// The sources are ordinary RGB PNGs. This small reader supports only those
// inputs and our RGBA outputs. The decoder needs no native installation.
import { crc32, deflateSync, inflateSync } from 'node:zlib';

const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function paeth(a, b, c) {
  const x = Math.abs(b - c),
    y = Math.abs(a - c),
    z = Math.abs(a + b - 2 * c);
  return x <= y && x <= z ? a : y <= z ? b : c;
}

export function decodeRGB(bytes, width, height) {
  if (!bytes.subarray(0, 8).equals(signature)) throw Error('Invalid PNG signature');
  const parts = [];
  let channels,
    complete = false;
  for (let pos = 8; pos + 12 <= bytes.length; ) {
    const length = bytes.readUInt32BE(pos);
    const name = bytes.toString('ascii', pos + 4, pos + 8);
    const end = pos + 8 + length;
    if (end + 4 > bytes.length || crc32(bytes.subarray(pos + 4, end)) !== bytes.readUInt32BE(end))
      throw Error(`Corrupt PNG chunk ${name}`);
    const payload = bytes.subarray(pos + 8, end);
    if (name === 'IHDR') {
      channels = payload[9] === 2 ? 3 : payload[9] === 6 ? 4 : 0;
      if (
        length !== 13 ||
        pos !== 8 ||
        payload.readUInt32BE(0) !== width ||
        payload.readUInt32BE(4) !== height ||
        !channels ||
        payload[8] !== 8 ||
        payload[10] ||
        payload[11] ||
        payload[12]
      )
        throw Error(`Expected ${width} × ${height} noninterlaced RGB or RGBA`);
    } else if (name === 'IDAT') parts.push(payload);
    else if (name === 'IEND') {
      complete = true;
      break;
    }
    pos = end + 4;
  }
  if (!complete || !channels || !parts.length) throw Error('Incomplete PNG');
  const stride = channels * width;
  const size = (stride + 1) * height;
  const raw = inflateSync(Buffer.concat(parts), { maxOutputLength: size });
  if (raw.length !== size) throw Error('Truncated PNG scanline');
  const data = Buffer.alloc(stride * height);
  for (let y = 0; y < height; ++y) {
    const start = y * stride,
      src = y * (stride + 1);
    const filter = raw[src];
    if (filter > 4) throw Error('Unsupported PNG filter');
    for (let i = start; i < start + stride; ++i) {
      const a = i >= start + channels ? data[i - channels] : 0;
      const b = y ? data[i - stride] : 0;
      const c = y && i >= start + channels ? data[i - stride - channels] : 0;
      const prediction =
        filter === 0
          ? 0
          : filter === 1
            ? a
            : filter === 2
              ? b
              : filter === 3
                ? (a + b) >> 1
                : paeth(a, b, c);
      data[i] = raw[i + y + 1] + prediction;
    }
  }
  return { channels, data };
}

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
