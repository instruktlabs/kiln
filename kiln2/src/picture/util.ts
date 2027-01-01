export function concat(parts: Uint8Array[]) {
  const bytes = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  let index = 0;
  for (const part of parts) {
    bytes.set(part, index);
    index += part.length;
  }
  return bytes;
}
