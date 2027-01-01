// Store large image planes as base64. A million boxed integers, their
// deduplication key and the final JSON otherwise compete for the child heap.
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
export function packPixels(bytes: Uint8Array) {
  const chunks: string[] = [];
  let chunk = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const v = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    chunk +=
      alphabet[v >>> 18] +
      alphabet[(v >>> 12) & 63] +
      (i + 1 < bytes.length ? alphabet[(v >>> 6) & 63] : '=') +
      (i + 2 < bytes.length ? alphabet[v & 63] : '=');
    if (chunk.length === 4096) {
      chunks.push(chunk);
      chunk = '';
    }
  }
  chunks.push(chunk);
  return chunks.join('');
}
export function storePixels(data: Uint8Array) {
  return data.length > 128 * 1024 ? packPixels(data) : Array.from(data);
}
export function pixels(data: string | number[]) {
  if (typeof data !== 'string') return Uint8Array.from(data);
  if (data.length % 4) throw Error('Incomplete paint samples.');
  const bytes = new Uint8Array(
    (data.length / 4) * 3 - (data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0),
  );
  let offset = 0;
  for (let i = 0; i < data.length; i += 4) {
    let v = 0;
    for (let j = 0; j < 4; j++) {
      const digit = alphabet.indexOf(data[i + j]);
      if (digit < 0 && (data[i + j] !== '=' || offset + Math.max(0, j - 1) < bytes.length))
        throw Error('Invalid paint samples.');
      v = (v << 6) | Math.max(0, digit);
    }
    bytes[offset++] = v >>> 16;
    bytes[offset++] = v >>> 8;
    bytes[offset++] = v;
  }
  return bytes;
}
