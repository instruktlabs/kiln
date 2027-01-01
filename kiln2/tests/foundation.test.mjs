import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

test('the package does not force optional peers on a user', () => {
  const pkg = JSON.parse(readFileSync('package.json'));
  assert.deepEqual(Object.keys(pkg.dependencies ?? {}), []);
  for (const peer of ['sharp', 'webgpu', '@techstark/opencv-js'])
    assert.equal(pkg.peerDependenciesMeta[peer].optional, true);
  assert(!pkg.mcpName);
});
test('imports stay local in source, resolved modules and bundle', async (t) => {
  const { audit } = await import('../proof/imports.mjs');
  const tmp = mkdtempSync(join(tmpdir(), 'kiln-imports-'));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const dir = join(tmp, 'kiln2');
  mkdirSync(dir);
  const entry = join(dir, 'entry.ts');
  const old = join(tmp, 'old.ts');
  writeFileSync(old, 'export const former = true');
  writeFileSync(entry, 'export const current = true');
  assert.deepEqual(await audit(dir, [entry]), []);
  writeFileSync(entry, "export {former} from '../old.js'");
  const errors = await audit(dir, [entry]);
  for (const kind of ['source', 'resolution', 'bundle'])
    assert.ok(
      errors.some((e) => e.startsWith(kind) && e.includes('old')),
      errors.join('\n'),
    );
  writeFileSync(entry, "export const load = () => import('../old.js')");
  assert.ok((await audit(dir, [entry])).some((e) => e.startsWith('source')));
});
test('saved file must carry the hash of the exact record', async () => {
  const { measure, sha } = await import('../proof/measure.mjs');
  const record = Buffer.from('{"draft":false,"shapes":[{}]}');
  function pack(count) {
    const doc = {
      asset: { version: '2.0', extras: { recordSHA256: sha(record) } },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ mesh: 0 }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
      accessors: [
        { componentType: 5126, type: 'VEC3', count, bufferView: 0, min: [0, 0, 0], max: [1, 1, 0] },
      ],
      bufferViews: [{ buffer: 0, byteLength: 36 }],
      buffers: [{ byteLength: 36 }],
    };
    const s = JSON.stringify(doc);
    const json = Buffer.from(s.padEnd(Math.ceil(s.length / 4) * 4));
    const glb = Buffer.alloc(28 + json.length + 36);
    [0x46546c67, 2, glb.length, json.length, 0x4e4f534a].forEach((n, i) => {
      glb.writeUInt32LE(n, i * 4);
    });
    json.copy(glb, 20);
    glb.writeUInt32LE(36, 20 + json.length);
    glb.writeUInt32LE(0x004e4942, 24 + json.length);
    glb.writeFloatLE(1, 40 + json.length);
    glb.writeFloatLE(1, 56 + json.length);
    return glb;
  }
  const file = pack(3);
  assert.equal((await measure(file, record)).triangles, 1);
  await assert.rejects(measure(file, Buffer.from('{}')), /record/);
  await assert.rejects(measure(pack(0), record));
  const changed = Buffer.from(file);
  changed[changed.length - 1] ^= 1;
  await assert.rejects(measure(changed, record, sha(file)), /fingerprint/);
});
