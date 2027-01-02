import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateBytes } from 'gltf-validator';
import sharp from 'sharp';
import { countScene } from './geometry.mjs';
import { sha } from './measure.mjs';

// Each count has to match the bytes Blender actually opened. The names and
// import version for the current review come from the owner's sealed rows.
export function checkReadback(rows, files, imports) {
  const result = new Map();
  for (const row of rows) {
    if (!row.applies?.length) continue;
    const key = row.scope + '/' + row.what;
    const models = row.applies.map((name) => files.find((f) => f.name === name.toLowerCase()));
    const complete = models.every(Boolean) && new Set(models).size === row.applies.length;
    if (row.what === 'File') {
      const version = row.limit.match(/Blender (\d+\.\d+) /)?.[1];
      if (!version) continue;
      const pass =
        complete &&
        imports.length === models.length &&
        models.every((f) => {
          const match = imports.filter((r) => r.name === f.name);
          if (match.length !== 1) return false;
          const [r] = match;
          return (
            r.version.startsWith(version + '.') &&
            r.hash === f.sha256 &&
            JSON.stringify(r.found) === JSON.stringify([f.triangles, f.sheets, f.bones, f.clips])
          );
        });
      result.set(key, { pass, detail: JSON.stringify(imports.map((r) => [r.name, r.found])) });
    }
    if (row.what === 'Sheets and size') {
      const limit = row.limit.match(/^sides at most (\d+); GLB at most (\d+) MB in full$/);
      if (!limit) continue;
      const pass =
        complete &&
        models.every((f) => f.largestImage <= Number(limit[1]) && f.bytes <= Number(limit[2]) * 1000000);
      result.set(key, {
        pass,
        detail: JSON.stringify(models.map((f) => f && [f.name, f.largestImage, f.bytes])),
      });
    }
  }
  return result;
}

async function inspect(file, name) {
  const { issues } = await validateBytes(file);
  if (issues.numErrors || issues.numWarnings)
    throw Error(name + ' ' + JSON.stringify(issues.messages.slice(0, 2)));
  const root = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)));
  const data = file.subarray(28 + file.readUInt32LE(12));
  let largestImage = 0;
  for (const image of root.images ?? []) {
    const v = root.bufferViews[image.bufferView];
    if (v?.buffer !== 0) throw Error('Expected embedded image');
    const start = v.byteOffset ?? 0;
    const { width, height } = await sharp(data.subarray(start, start + v.byteLength)).metadata();
    largestImage = Math.max(largestImage, width, height);
  }
  const bones = new Set((root.skins ?? []).flatMap((s) => s.joints)).size;
  return {
    name,
    sha256: sha(file),
    bytes: file.length,
    triangles: countScene(root).triangles,
    sheets: root.images?.length ?? 0,
    bones,
    clips: root.animations?.length ?? 0,
    largestImage,
  };
}

export async function readback(folder, blender, rows, gallery, examples) {
  const { build } = await import('../dist/host/sdk.js');
  const { projects } = await import('../tools/editor.mjs');
  const dir = mkdtempSync(join(folder, 'imports-'));
  console.log('Blender readback', dir);
  const sources = await projects(),
    files = [];
  for (const [key, result] of gallery) {
    const name = key.toLowerCase(),
      file = readFileSync(join('.kiln/site/north-road', name + '.glb'));
    if (sha(file) !== result.sha256) throw Error('Changed gallery file ' + name);
    files.push(await inspect(file, name));
    writeFileSync(join(dir, name + '.glb'), file);
  }
  for (const name of ['gate', 'house', 'chest', 'pony']) {
    const { glb } = await build({ entry: name + '.js', files: sources[name].files, draft: false });
    const file = Buffer.from(glb);
    if (sha(file) !== examples.find((e) => e.key === name)?.node?.glb)
      throw Error('Changed example ' + name);
    files.push(await inspect(file, name));
    writeFileSync(join(dir, name + '.glb'), file);
  }
  writeFileSync(join(dir, 'models.json'), JSON.stringify(files));
  const script = fileURLToPath(new URL('import-gallery.py', import.meta.url));
  const output = join(dir, 'imported.json');
  execFileSync(
    blender,
    [
      '--background',
      '--factory-startup',
      '--disable-autoexec',
      '-t',
      '3',
      '--python-exit-code',
      '1',
      '--python',
      script,
      '--',
      dir,
      output,
    ],
    { windowsHide: true, timeout: 180000, stdio: 'inherit' },
  );
  return checkReadback(rows, files, JSON.parse(readFileSync(output, 'utf8')));
}
