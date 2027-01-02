// The sources are ordinary RGB PNGs. This small reader supports only those
// inputs and our RGBA outputs. The decoder needs no native installation.
import { crc32, inflateSync } from 'node:zlib';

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
