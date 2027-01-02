import { createHash } from 'node:crypto';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import type { Job } from '../link/compile.js';
import { link } from '../link/index.js';
import { buildArtifact } from './artifact.js';

type Artifact = Awaited<ReturnType<typeof buildArtifact>>;
const sha = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex');
function folder(path: string) {
  if (!existsSync(path)) mkdirSync(path);
  if (!lstatSync(path).isDirectory()) throw Error('Expected a regular directory at ' + path);
}
function files(stem: string, { fileBytes, record, report, preview }: Artifact) {
  return new Map<string, string | Uint8Array>([
    [stem + '.glb', fileBytes],
    ['record.json', JSON.stringify(record)],
    ['front.png', preview],
    ['report.json', JSON.stringify(report, null, 2)],
  ]);
}
export function writeInspection(root: string, stem: string, artifact: Artifact) {
  const parent = join(root, '.kiln'),
    dir = join(parent, stem);
  folder(parent);
  folder(dir);
  for (const [name, contents] of files(stem, artifact)) {
    const file = join(dir, name);
    const stat = lstatSync(file, { throwIfNoEntry: false });
    if (stat && (!stat.isFile() || stat.nlink !== 1)) throw Error('Expected a regular inspection file.');
    writeFileSync(file, contents);
  }
  return dir;
}
export function verify(dir: string, hashes: Record<string, string>) {
  if (!Object.keys(hashes).length) throw Error('Missing revision fingerprints.');
  for (const [key, expected] of Object.entries(hashes)) {
    let file = dir;
    for (const part of key.split('/')) {
      if (!part || part === '.' || part === '..' || /[\\:]/.test(part))
        throw Error('Invalid fingerprint path.');
      file = join(file, part);
      if (lstatSync(file).isSymbolicLink()) throw Error('Unexpected link in a saved revision.');
    }
    if (!lstatSync(file).isFile() || sha(readFileSync(file)) !== expected)
      throw Error('Changed revision fingerprint for ' + file);
  }
}
export async function save(root: string, job: Job) {
  const segments = job.entry.split('/');
  const filename = segments.at(-1) ?? '';
  if (
    segments.some((s) => !s || s === '.' || s === '..' || /[\\:]/.test(s)) ||
    !filename.endsWith('.js') ||
    filename.startsWith('.')
  )
    throw Error('Choose a workspace-relative program path.');
  const stem = filename.slice(0, -3);
  const artifact = await buildArtifact({ ...job, draft: false });
  const { report } = artifact;
  if (report.draft || report.fit.faults.length || artifact.record.stated.length) {
    const preview = writeInspection(root, stem, artifact);
    throw Error('A fit fault or unresolved statement prevents saving. Inspect ' + preview);
  }
  const { order, issues } = link(job.files, job.entry);
  if (issues.length || !order.includes(job.entry))
    throw Error('Could not identify the program to save.');
  const data = files(stem, artifact);
  for (const name of order) data.set('program/' + name, job.files[name]);
  const hashes = Object.fromEntries(Array.from(data, ([k, v]) => [k, sha(v)]));
  const parent = join(root, 'saved'),
    base = join(parent, stem),
    lock = join(base, '.saving');
  folder(parent);
  folder(base);
  mkdirSync(lock);
  try {
    const revisions = readdirSync(base)
      .filter((name) => /^[1-9]\d*$/.test(name))
      .map(Number)
      .sort((a, b) => b - a);
    for (const revision of revisions) {
      const dir = join(base, String(revision));
      const file = join(dir, 'fingerprints.json');
      if (!lstatSync(dir).isDirectory() || !lstatSync(file).isFile())
        throw Error('Expected revision fingerprints.');
      const old = JSON.parse(readFileSync(file, 'utf8'));
      if (
        old[stem + '.glb'] !== report.file ||
        order.some((name) => old['program/' + name] !== hashes['program/' + name])
      )
        continue;
      if (Object.keys(hashes).some((key) => !Object.hasOwn(old, key)))
        throw Error('Incomplete revision fingerprints.');
      verify(dir, old);
      return {
        dir,
        report: JSON.parse(readFileSync(join(dir, 'report.json'), 'utf8')) as Artifact['report'],
        reused: true,
      };
    }
    const next = (revisions[0] ?? 0) + 1;
    if (!Number.isSafeInteger(next)) throw Error('Unexpected revision number.');
    const dir = join(base, String(next));
    const staging = mkdtempSync(join(base, '.pending-'));
    try {
      for (const [name, contents] of data) {
        const segments = name.split('/');
        for (let i = 1; i < segments.length; i++) folder(join(staging, ...segments.slice(0, i)));
        writeFileSync(join(staging, name), contents, { flag: 'wx' });
      }
      verify(staging, hashes);
      writeFileSync(join(staging, 'fingerprints.json'), JSON.stringify(hashes, null, 2), { flag: 'wx' });
      if (existsSync(dir)) throw Error('A revision already occupies ' + dir);
      renameSync(staging, dir);
    } catch (error) {
      rmSync(staging, { recursive: true, force: true });
      throw error;
    }
    return { dir, report, reused: false };
  } finally {
    rmdirSync(lock);
  }
}
