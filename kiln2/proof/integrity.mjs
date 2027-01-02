import { createHash } from 'node:crypto';
import { readFileSync, realpathSync } from 'node:fs';
import { isAbsolute, join, relative } from 'node:path';

const sha = (data) => createHash('sha256').update(data).digest('hex');
const bytes = (data) => {
  const copy = Buffer.from(data);
  copy[Math.floor(copy.length / 2)] ^= 1;
  return copy;
};
const different = (value) => (value === 'left' ? 'right' : 'left');
const json = (update) => (data) => {
  const entry = JSON.parse(data);
  update(entry);
  return Buffer.from(JSON.stringify(entry));
};
// Keep each destructive trial in memory, starting with the unmodified files.
// The caller pins the original inventory separately from the work folder.
const changes = {
  configuration: json((data) => {
    const row = data.rows.find((row) => /\d/.test(row.limit));
    row.limit = row.limit.replace(/\d+/, (value) => String(Number(value) + 1));
  }),
  criteria: (data) => Buffer.from(data.toString().replace(/[a-z]+/i, 'changed')),
  glb: bytes,
  program: (data) => Buffer.concat([data, Buffer.from('\n// changed source\n')]),
  votes: json((data) => {
    data[0].vote = different(data[0].vote);
  }),
  key: json((data) => {
    data.key[0].answer = different(data.key[0].answer);
  }),
  picture: bytes,
  counts: json((data) => {
    Object.values(data)[0].build += 1;
  }),
  receipt: json((data) => {
    data.archive = (data.archive[0] === '0' ? '1' : '0') + data.archive.slice(1);
  }),
};

function within(folder, path) {
  if (
    typeof path !== 'string' ||
    isAbsolute(path) ||
    path.includes('\\') ||
    path.split('/').some((p) => !p || p === '..' || p === '.' || p.includes(':'))
  )
    throw Error('Invalid evidence path');
  const file = realpathSync(join(folder, path));
  const rel = relative(folder, file);
  if (isAbsolute(rel) || rel.split(/[\\/]/)[0] === '..') throw Error('External evidence path');
  return readFileSync(file);
}

function mismatch({ index, files }) {
  return Object.keys(changes).filter((id) => sha(files[id]) !== index[id].hash);
}
export function inspectReview(work, pin) {
  const root = realpathSync(work);
  const text = within(root, 'showcase/inventory.json');
  if (sha(text) !== pin) throw Error('Review inventory fingerprint mismatch');
  const index = JSON.parse(text);
  const files = {};
  const seen = new Set();
  for (const id of Object.keys(changes)) {
    const row = index[id];
    if (!row || seen.has(row.path)) throw Error('Missing or repeated evidence for ' + id);
    seen.add(row.path);
    files[id] = within(root, row.path);
    if (!files[id].length) throw Error('Empty evidence for ' + id);
  }
  const changed = mismatch({ index, files });
  if (changed.length) throw Error('Changed review files: ' + changed.join(', '));
  return { index, files };
}

export function spoilReview(review) {
  if (mismatch(review).length) throw Error('Start with unchanged files');
  const rejected = [];
  for (const [id, change] of Object.entries(changes)) {
    const files = { ...review.files, [id]: change(review.files[id]) };
    const failures = mismatch({ ...review, files });
    if (failures.length !== 1 || failures[0] !== id) throw Error('Missed change in ' + id);
    rejected.push(id);
  }
  return rejected;
}
