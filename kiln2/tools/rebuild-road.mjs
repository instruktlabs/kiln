import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, renameSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { writeEditor } from './editor.mjs';
import { grove } from './grove.mjs';
import { gallery, posters } from './posters.mjs';
import { makeRoad } from './road.mjs';
import { town, vehicle } from './road-art.mjs';
import { roadKnight as knight } from './road-knight.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
export function physics(media, compile = execFileSync) {
  mkdirSync(media, { recursive: true });
  compile(
    'rustc',
    [
      '--target',
      'wasm32-unknown-unknown',
      '--crate-type=cdylib',
      '-C',
      'opt-level=3',
      '-C',
      'panic=abort',
      '-C',
      'strip=symbols',
      'scenes/north-road/kernel.rs',
      '-o',
      resolve(media, 'pose.wasm'),
    ],
    { cwd: root, windowsHide: true, stdio: 'inherit' },
  );
}
export async function recipe(steps, media, page) {
  await steps.physics(media);
  const meshes = await steps.town(media);
  await steps.vehicle(join(media, 'buggy'));
  await steps.grove(join(media, 'oaks'));
  const { clock, path } = await steps.knight(media);
  await steps.makeRoad(media, clock, page, path, meshes, { hosted: true, poster: false });
  await steps.posters(page);
  await steps.gallery(media, page, meshes);
  await steps.writeEditor(join(page, 'editor.html'));
}

export async function rebuild() {
  const parent = join(root, '.kiln');
  mkdirSync(parent, { recursive: true });
  const stage = mkdtempSync(join(parent, 'north-road-'));
  console.log('New build', stage);
  const steps = { physics, town, vehicle, grove, knight, makeRoad, posters, gallery, writeEditor };
  for (const [name, step] of Object.entries(steps)) {
    steps[name] = async (...args) => {
      console.time(name);
      const result = await step(...args);
      console.timeEnd(name);
      return result;
    };
  }
  const page = join(stage, 'north-road');
  await recipe(steps, join(stage, 'media'), page);
  const site = join(parent, 'site'),
    destination = join(site, 'north-road');
  mkdirSync(site, { recursive: true });
  const backup = join(stage, 'previous');
  if (existsSync(destination)) renameSync(destination, backup);
  try {
    renameSync(page, destination);
  } catch (e) {
    if (existsSync(backup)) renameSync(backup, destination);
    throw e;
  }
  console.log('Local site files', destination);
  return destination;
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) await rebuild();
