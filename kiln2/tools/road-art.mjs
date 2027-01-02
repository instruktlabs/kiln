import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from '../dist/host/sdk.js';
import { buildBuggy } from '../scenes/north-road/buggy/build-buggy.mjs';
import { buildCastle } from '../scenes/north-road/castle/build-castle.mjs';
import { settlement } from '../scenes/north-road/castle/settlement.mjs';
import { buildCrowd } from '../scenes/north-road/pictures/build-crowd.mjs';

const examples = fileURLToPath(new URL('../examples/', import.meta.url));
export async function model(subject, name, sizes = {}, root = examples) {
  const dir = join(root, subject);
  const files = Object.fromEntries(
    readdirSync(dir)
      .filter((f) => f.endsWith('.js'))
      .sort()
      .map((f) => [f, readFileSync(join(dir, f), 'utf8')]),
  );
  const { glb: fileBytes, ...artifact } = await build({
    files,
    entry: `${name}.js`,
    sizes,
    draft: false,
  });
  const { fit } = artifact.report;
  if (fit.faults.length)
    throw Error(
      `${subject}/${name} has ${fit.faults.length} fit faults. ${JSON.stringify(fit.faults[0])}`,
    );
  return { fileBytes, ...artifact };
}
export async function crowdMeshes() {
  const meshes = [];
  for (let level = 0; level < 3; level++) {
    const { record } = await model('zombies', 'zombie', { level });
    const body = record.things.find((t) => t.name === 'wayfarer');
    if (!body || record.shapes.length !== 1 || !record.shapes[body.shape])
      throw Error('Expected one rigged crowd surface');
    meshes.push(record.shapes[body.shape]);
  }
  return meshes;
}
export async function town(media) {
  const pieces = new Map();
  for (const name of new Set(settlement().map((p) => p.name))) {
    const { fileBytes } = await model('castle', name);
    pieces.set(name, Buffer.from(fileBytes));
  }
  await buildCastle(pieces, join(media, 'castle'));
  const meshes = await crowdMeshes();
  await buildCrowd(join(media, 'crowd', 'pictures'), { fitted: true });
  return meshes;
}

export async function vehicle(destination, root = examples) {
  const parts = new Map();
  for (const name of ['buggy', 'pedals']) {
    const { fileBytes } = await model('buggy', name, {}, root);
    parts.set(name, Buffer.from(fileBytes));
  }
  return buildBuggy(parts, destination);
}
