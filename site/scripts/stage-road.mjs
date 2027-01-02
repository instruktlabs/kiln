import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const site = fileURLToPath(new URL('../', import.meta.url));
const models = ['knight', 'buggy', 'oak', 'castle', 'zombies'];
const downloads = models.map(name => name + '.glb');

export function inspectRoad(root) {
  const entries = [];
  function scan(folder) {
    for (const file of readdirSync(join(root,folder), { withFileTypes: true })) {
      const path = folder + file.name;
      if (file.isDirectory()) { scan(path + '/'); continue; }
      if (!file.isFile() || file.name.startsWith('.')) throw Error('Unexpected North Road input ' + path);
      const bytes = readFileSync(join(root,path));
      const limit = downloads.includes(path) ? 15_000_000 : 25 * 1024 ** 2;
      if (!bytes.length || bytes.length > limit) throw Error('Invalid file size for ' + path);
      entries.push({path, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex')});
    }
  }
  scan('');
  for (const name of ['index.html','editor.html','road.webp','road-poster.webp','road.js','pose.wasm','licenses.txt','controls.css', ...downloads, ...models.map(n => n + '.webp')]) {
    if (!entries.some(entry => entry.path === name)) throw Error('Missing North Road output ' + name);
  }
  return entries.sort((a,b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
}

export function stageRoad() {
  const engine = resolve(site, '../kiln2');
  execFileSync('bun', ['run','build:road'], { cwd: engine, stdio: 'inherit', windowsHide: true });
  const source = join(engine,'.kiln/site/north-road');
  const manifest = inspectRoad(source);
  const cache = join(site,'.cache');
  mkdirSync(cache, {recursive:true});
  const stage = mkdtempSync(join(cache,'road-'));
  const next = join(stage,'new'), previous = join(stage,'old');
  const target = join(site,'public/north-road');
  cpSync(source, next, {recursive:true});
  if (JSON.stringify(inspectRoad(next)) !== JSON.stringify(manifest)) throw Error('Staged North Road files changed');
  if (existsSync(target)) renameSync(target,previous);
  try { renameSync(next,target); }
  catch (error) {
    if (existsSync(previous)) renameSync(previous,target);
    throw error;
  }
  writeFileSync(join(cache,'north-road.json'),JSON.stringify(manifest,null,2)+'\n');
  rmSync(stage,{recursive:true,force:true});
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) stageRoad();
