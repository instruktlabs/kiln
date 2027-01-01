#!/usr/bin/env node
import {
  appendFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { validateBytes } from 'gltf-validator';
import { inspectFit } from '../check/fit.js';
import { fingerprint, glb } from '../file/glb.js';
import { catalog } from '../link/catalog.js';
import { suggest } from '../link/diagnostics.js';
import type { View } from '../picture/cpu.js';
import { inspectPicture } from '../picture/inspect.js';
import type { RecordData } from '../record/data.js';
import { execute } from './node.js';

function list(dir: string): string[] {
  const files: string[] = [];
  for (const f of readdirSync(dir, { withFileTypes: true })) {
    if (
      f.name.startsWith('.') ||
      ['node_modules', 'saved', 'export', 'dist', 'lib'].includes(f.name) ||
      f.isSymbolicLink()
    )
      continue;
    const p = join(dir, f.name);
    if (f.isDirectory()) files.push(...list(p));
    else if (f.isFile() && p.endsWith('.js')) files.push(p);
  }
  return files;
}
function find(name: string) {
  const direct = resolve(name);
  if (name.endsWith('.js') && existsSync(direct) && lstatSync(direct).isFile()) return direct;
  const files = list('.').filter((f) => basename(f) === name);
  if (files.length !== 1)
    throw Error(files.length ? `Choose one of ${files.join(', ')}` : `No file called ${name}`);
  return resolve(files[0]);
}
function sizes(args: string[]) {
  const values: Record<string, number> = {};
  if (!args.length) return values;
  if (args.length !== 2 || args[0] !== '--sizes') throw Error('Use --sizes width=2.4,rails=3.');
  for (const item of args[1].split(',')) {
    const [k, v, ...extra] = item.split('=');
    if (!/^[$A-Za-z_][$\w]*$/.test(k) || !v || !Number.isFinite(Number(v)) || extra.length)
      throw Error(`Expected a size and a number, got ${item}`);
    values[k] = Number(v);
  }
  return values;
}
function words(name?: string) {
  if (!name)
    return Object.entries(catalog)
      .map(([key, names]) => `${key}\n  ${names.join(' ')}`)
      .join('\n');
  for (const [pkg, keys] of Object.entries(catalog)) {
    if (!keys.includes(name)) continue;
    const mod = pkg === 'kiln' ? 'index' : pkg.replace('kiln/', '');
    const dts = readFileSync(new URL(`../words/${mod}.d.ts`, import.meta.url), 'utf8');
    const line = dts
      .split(/^export /m)
      .find(
        (part) =>
          part.startsWith(`function ${name}(`) ||
          part.startsWith(`function ${name}<`) ||
          part.startsWith(`class ${name} `),
      );
    return `${pkg}\n${line?.trim() ?? name}`;
  }
  throw Error(`Unknown word ${name}.${suggest(name, Object.values(catalog).flat())}`);
}
const [command, name, ...args] = process.argv.slice(2);
const log = (event: object) => {
  mkdirSync('.kiln', { recursive: true });
  appendFileSync('.kiln/log.jsonl', `${JSON.stringify({ command, name, ...event })}\n`);
};
async function costs(bytes: Uint8Array, folder?: string) {
  const { weigh, describeWeight } = await import('../check/weigh.js');
  const report = await weigh(
    bytes,
    folder === undefined
      ? undefined
      : (uri) => {
          const p = join(folder, uri);
          const stat = lstatSync(p);
          if (!stat.isFile() || stat.size > 128 * 1024 * 1024)
            throw Error('Expected a regular image file up to 128 MiB beside the GLB.');
          return Uint8Array.from(readFileSync(p)).buffer;
        },
  );
  log(report);
  console.log(describeWeight(report));
}

async function look(bytes: Uint8Array, stem: string) {
  if (!stem || stem === '.' || stem === '..') throw Error('Choose a filename for the model.');
  let pose = 0;
  const view: View = {};
  for (let i = 0; i < args.length; i++) {
    const key = args[i];
    if (key === '--clay') {
      view.clay = true;
      continue;
    }
    if (key === '--squares') {
      view.squares = true;
      continue;
    }
    const v = args[++i];
    if (!v) throw Error('Missing value for ' + key);
    if (key === '--from') {
      const xyz = v.split(',').map((x) => (x.trim() ? Number(x) : NaN));
      if (xyz.length !== 3 || !xyz.every(Number.isFinite))
        throw Error('Choose a direction like --from 1,0,1.');
      view.from = [xyz[0], xyz[1], xyz[2]];
    } else if (key === '--pose' && Number.isFinite(+v) && +v >= 0) pose = +v;
    else if (key === '--light' && (v === 'flat' || v === 'stripes' || v === 'side' || v === 'sun'))
      view.light = v;
    else if (key === '--ground' && (v === 'dark' || v === 'light')) view.ground = v;
    else if (key === '--cut' && /^[xyz]=.+$/.test(v) && Number.isFinite(+v.slice(2)))
      view.cut = { axis: v[0] as 'x' | 'y' | 'z', at: +v.slice(2) };
    else throw Error('Invalid ' + key + ' ' + v);
  }
  const { png, renderer, reason } = await inspectPicture(bytes, pose, 960, 540, view);
  const folder = join('.kiln', stem);
  mkdirSync(folder, { recursive: true });
  const output = join(folder, 'look.png');
  writeFileSync(output, png);
  log({ file: await fingerprint(Uint8Array.from(bytes)), renderer, reason, view, pose, output });
  console.log(renderer + ' inspection at ' + output + ' (' + pose + ' s).');
}
async function main() {
  if (command === 'words') {
    console.log(words(name));
    return;
  }
  if (command === 'look' && name?.endsWith('.glb'))
    return look(readFileSync(name), basename(name, '.glb'));
  if (command === 'weigh' && name?.endsWith('.glb')) {
    if (args.length) throw Error('Sizes apply to programs only.');
    return costs(readFileSync(name), dirname(name));
  }
  if ((command !== 'build' && command !== 'weigh' && command !== 'look') || !name)
    throw Error(
      'Use build file.js, look file.js, look file.glb, weigh file.js, weigh file.glb or words [name].',
    );
  const file = find(name),
    base = dirname(file),
    entry = basename(file),
    stem = basename(file, '.js');
  if (!stem || stem === '.' || stem === '..') throw Error('Choose a file name before .js.');
  if (command === 'build') console.log(`Building ${relative('.', file).replaceAll('\\', '/')}`);
  const files = Object.fromEntries(
    list(base).map((p) => [relative(base, p).replaceAll('\\', '/'), readFileSync(p, 'utf8')]),
  );
  const options = command === 'look' ? {} : sizes(args);
  const { issues, value } = await execute({ files, entry, sizes: options, draft: command !== 'weigh' });
  if (issues.length) throw Error(issues.map((i) => `${i.file}:${i.line} ${i.message}`).join('\n'));
  const record = value as RecordData;
  if (!record?.shapes?.length || !record.things.length)
    throw Error('Return a part with at least one shape.');
  if (command === 'look') return look(await glb(record), stem);
  if (command === 'weigh') return costs(await glb(record));
  const fit = inspectFit(record);
  const fileBytes = await glb(record);
  const validation = await validateBytes(fileBytes, {
    maxIssues: 20,
    externalResourceFunction: async () => {
      throw Error('External asset in a self-contained model.');
    },
  });
  if (validation.issues.numErrors || validation.issues.numWarnings)
    throw Error(validation.issues.messages.map((m) => m.message).join('\n'));
  const { png: preview, renderer, reason } = await inspectPicture(fileBytes);
  const dir = join('.kiln', stem);
  mkdirSync(dir, { recursive: true });
  const report = {
    renderer,
    reason,
    draft: true,
    file: await fingerprint(fileBytes),
    sizes: options,
    bytes: fileBytes.length,
    shapes: record.shapes.length,
    issues: validation.issues,
    fit,
  };
  writeFileSync(join(dir, `${stem}.glb`), fileBytes);
  writeFileSync(join(dir, 'record.json'), JSON.stringify(record));
  writeFileSync(join(dir, 'report.json'), JSON.stringify(report, null, 2));
  writeFileSync(join(dir, 'front.png'), preview);
  log(report);
  console.log(fit.summary);
  console.log(
    `Draft at ${dir} (${fileBytes.length} bytes). ${renderer} preview. GLB validation passed. ${fit.faults.length} fit faults across ${fit.samples} poses.`,
  );
  if (fit.faults.length) process.exitCode = 1;
}
main().catch((e) => {
  const message = e instanceof Error ? e.message : String(e);
  console.error(message);
  process.exitCode = 1;
  log({ error: message });
});
