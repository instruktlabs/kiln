import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { brotliCompressSync } from 'node:zlib';
import { editorPage, projects } from '../tools/editor.mjs';
import { sha } from './measure.mjs';

export function paired(rows) {
  const names = new Set(['gate', 'chest', 'pony', 'house', 'knight', 'buggy', 'oak']);
  return (
    Array.isArray(rows) &&
    rows.length === names.size &&
    rows.every((row) => {
      const model = row.node;
      return (
        names.delete(row.key) &&
        !row.error &&
        Number.isSafeInteger(model?.bytes) &&
        model.bytes > 0 &&
        [model.shapes, model.glb, model.record].every(
          (value) => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value),
        ) &&
        isDeepStrictEqual(model, row.browser?.model)
      );
    })
  );
}

export async function packageFacts(path) {
  const archive = resolve(path);
  const read = (mode, ...args) =>
    execFileSync('tar', [mode, archive, ...args], {
      windowsHide: true,
      timeout: 30000,
      maxBuffer: 32 * 1024 * 1024,
    });
  const members = read('-tzf').toString().trim().split(/\r?\n/);
  const member = (file) => {
    const entry = 'package/' + file;
    if (members.filter((name) => name === entry).length !== 1)
      throw Error('Missing distribution member ' + entry);
    const data = read('-xOzf', entry);
    if (!data.length || !data.equals(readFileSync(file)))
      throw Error('Mismatched distribution member ' + entry);
    return data;
  };
  const pkg = JSON.parse(member('package.json'));
  const page = member('dist/page.js'),
    viewer = member('dist/viewer.js');
  member('dist/host/cli.js');
  member('dist/host/sdk.js');
  const exampleFiles = Object.entries(await projects()).flatMap(([key, { files }]) =>
    Object.keys(files).map((name) => 'examples/' + (key === 'house' ? 'castle' : key) + '/' + name),
  );
  for (const file of exampleFiles)
    if (!members.includes('package/' + file)) throw Error('Missing example ' + file);
  const examples = Buffer.concat(exampleFiles.map(member));
  const bytes = readFileSync(archive);
  return {
    archive: sha(bytes),
    bytes: bytes.length,
    required: Object.keys(pkg.dependencies ?? {}).length,
    page: brotliCompressSync(page).length,
    viewer: brotliCompressSync(viewer).length,
    editor: brotliCompressSync(await editorPage()).length,
    examples: brotliCompressSync(examples).length,
  };
}
