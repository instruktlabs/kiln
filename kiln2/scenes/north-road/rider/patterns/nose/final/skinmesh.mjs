// The head as an even skin, kept on disk until the sculpt changes.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { even } from './even.mjs';
import { skin } from './mesh.mjs';

const here = (f) => new URL(f, import.meta.url),
  pick = (f) => readFileSync(here(f));
export function skinOf(
  head,
  { edge = 3, least = 0.45, most = 7, angle = 20, rounds = 3, key = '', log = console.log } = {},
) {
  const id = createHash('sha1')
      .update(pick('./head.mjs'))
      .update(pick('./field.mjs'))
      .update(pick('./mesh.mjs'))
      .update(pick('./even.mjs'))
      .update(JSON.stringify([edge, least, most, angle, rounds, key]))
      .digest('hex')
      .slice(0, 12),
    file = here(`./cache/${id}.bin`);
  if (existsSync(file)) {
    const b = readFileSync(file),
      [n, t] = new Uint32Array(b.buffer.slice(b.byteOffset, b.byteOffset + 8)),
      at = b.byteOffset + 8;
    log(`skin from the cache: ${t / 3} triangles`);
    return {
      positions: new Float32Array(b.buffer.slice(at, at + n * 4)),
      normals: new Float32Array(b.buffer.slice(at + n * 4, at + n * 8)),
      indices: new Uint32Array(b.buffer.slice(at + n * 8, at + n * 8 + t * 4)),
      id,
    };
  }
  const s = even(head.field, skin(head.field, head.box, edge, head.boxes, log), {
    least,
    most,
    angle,
    rounds,
    joins: head.boxes,
    log,
  });
  log(JSON.stringify(s.judged));
  mkdirSync(here('./cache/'), { recursive: true });
  writeFileSync(
    file,
    Buffer.concat([
      Buffer.from(new Uint32Array([s.positions.length, s.indices.length]).buffer),
      ...[s.positions, s.normals, s.indices].map((a) =>
        Buffer.from(a.buffer, a.byteOffset, a.byteLength),
      ),
    ]),
  );
  return { ...s, id };
}
