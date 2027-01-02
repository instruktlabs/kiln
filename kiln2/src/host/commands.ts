import { appendFileSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fingerprint, glb } from '../file/glb.js';
import type { View } from '../picture/cpu.js';
import { inspectPicture } from '../picture/inspect.js';
import type { RecordData } from '../record/data.js';
import { buildArtifact } from './artifact.js';
import { execute } from './node.js';
import { save, writeInspection } from './save.js';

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

import { find, list, words } from './library.js';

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
  let against: string | undefined;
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
    if (key === '--against') {
      against = v;
      continue;
    }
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
  if (against) {
    const { compare } = await import('./compare.js');
    const result = await compare(bytes, stem, against, pose, view);
    log({ against, view, pose, ...result });
    console.log(
      'CPU comparison at ' +
        result.path +
        '. ' +
        against +
        ' on the left and ' +
        stem +
        ' on the right. ' +
        result.different +
        ' of ' +
        result.total +
        ' pixels differ.',
    );
    return;
  }
  const { png, renderer, reason } = await inspectPicture(bytes, pose, 960, 540, view);
  const folder = join('.kiln', stem);
  mkdirSync(folder, { recursive: true });
  const output = join(folder, 'look.png');
  writeFileSync(output, png);
  log({ file: await fingerprint(Uint8Array.from(bytes)), renderer, reason, view, pose, output });
  console.log(renderer + ' inspection at ' + output + ' (' + pose + ' s).');
}
export async function main() {
  if (command === 'view') {
    const { launchView } = await import('./view.js');
    console.log(await launchView(name ?? '.'));
    return;
  }
  if (command === 'new' || command === 'doctor') {
    const { setup, doctor } = await import('./workspace.js');
    if (command === 'new' && (!name || name.startsWith('--')))
      throw Error('Use new folder [--agent claude,codex] [--check] [--tools] [--skills]');
    if (command === 'doctor' && name) {
      if (name !== '--eyes' || args.length) throw Error('Use doctor or doctor --eyes.');
      const { eyes } = await import('./compare.js');
      console.log(doctor() + '\n' + eyes());
      return;
    }
    console.log(command === 'new' ? setup(name, args) : doctor());
    return;
  }

  if (command === 'words') {
    console.log(words(name));
    return;
  }
  if (command === 'export' && name?.endsWith('.glb')) {
    const { deliver } = await import('./export.js');
    return deliver(name, args);
  }
  if (command === 'look' && name?.endsWith('.glb'))
    return look(readFileSync(name), basename(name, '.glb'));
  if (command === 'weigh' && name?.endsWith('.glb')) {
    if (args.length) throw Error('Sizes apply to programs only.');
    return costs(readFileSync(name), dirname(name));
  }
  if (
    (command !== 'export' &&
      command !== 'save' &&
      command !== 'build' &&
      command !== 'weigh' &&
      command !== 'look') ||
    !name
  )
    throw Error(
      'Use new folder, doctor, view, export file.js, mcp, build file.js, save file.js, look file.js, look file.glb, weigh file.js, weigh file.glb or words [name].',
    );
  const file = find(name),
    base = dirname(file),
    relativeFile = relative('.', file).replaceAll('\\', '/'),
    sourceRoot = relativeFile.startsWith('../') || isAbsolute(relativeFile) ? base : resolve('.'),
    entry = relative(sourceRoot, file).replaceAll('\\', '/'),
    stem = basename(file, '.js');
  if (!stem || stem === '.' || stem === '..') throw Error('Choose a file name before .js.');
  if (command === 'build') console.log(`Building ${relative('.', file).replaceAll('\\', '/')}`);
  const files = Object.fromEntries(
    list(base).map((p) => [relative(sourceRoot, p).replaceAll('\\', '/'), readFileSync(p, 'utf8')]),
  );
  const options = command === 'look' || command === 'export' ? {} : sizes(args);
  const job = { files, entry, sizes: options, draft: command === 'build' || command === 'look' };
  if (command === 'save') {
    const result = await save('.', job);
    log(result);
    console.log(
      (result.reused ? 'Already saved at ' : 'Saved at ') +
        result.dir +
        ' (' +
        result.report.renderer +
        ' preview).',
    );
    return;
  }
  if (command === 'build') {
    const artifact = await buildArtifact(job);
    const dir = writeInspection('.', stem, artifact);
    const { fit, bytes, renderer } = artifact.report;
    log(artifact.report);
    console.log(fit.summary);
    console.log(
      `Draft at ${dir} (${bytes} bytes). ${renderer} preview. GLB validation passed. ${fit.faults.length} fit faults across ${fit.samples} poses.`,
    );
    if (fit.faults.length) process.exitCode = 1;
    return;
  }
  const { issues, value } = await execute(job);
  if (issues.length) throw Error(issues.map((i) => `${i.file}:${i.line} ${i.message}`).join('\n'));
  const record = value as RecordData;
  if (!record?.shapes?.length || !record.things.length)
    throw Error('Return a part with at least one shape.');
  if (command === 'export') {
    const { deliver } = await import('./export.js');
    return deliver(file, args, record);
  }
  if (command === 'look') return look(await glb(record), stem);
  if (command === 'weigh') return costs(await glb(record));
}
export function fail(e: unknown) {
  const message = e instanceof Error ? e.message : String(e);
  console.error(message);
  process.exitCode = 1;
  log({ error: message });
}
