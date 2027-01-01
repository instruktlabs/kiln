import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { measure, sha } from './measure.mjs';

const { values } = parseArgs({
  options: {
    plan: { type: 'string' },
    work: { type: 'string' },
    glb: { type: 'string' },
    record: { type: 'string' },
    fingerprint: { type: 'string' },
  },
});
const read = (p) => readFileSync(p, 'utf8').replaceAll('\r\n', '\n');
function excerpt(text, a, b) {
  const i = text.indexOf(a),
    j = text.indexOf(b, i);
  if (i < 0 || j <= i) throw Error(`Missing section ${a}`);
  return text.slice(i, j).trim();
}
function report(work) {
  // Owner-supplied acceptance criteria belong to a particular review.
  // They never set defaults for an authored asset.
  const dir = join(work, 'showcase');
  const raw = read(join(dir, 'BAR.md'));
  const seal = JSON.parse(read(join(dir, 'seal.json')));
  const json = read(join(dir, 'bar.json')),
    spec = JSON.parse(json);
  console.log(`BAR.md SHA-256 ${sha(raw)}`);
  if (sha(raw) !== seal.bar || sha(raw) !== spec.bar || seal.config !== sha(json))
    throw Error('Changed review criteria');
  const table = spec.rows.map(({ what, limit, kind }) => `| ${what} | ${limit} | ${kind} |`);
  const inText = raw
    .split('\n')
    .filter((line) => line.startsWith('| ') && !line.startsWith('| ---') && !line.startsWith('| What'));
  if (!table.length || JSON.stringify(inText) !== JSON.stringify(table) || !raw.endsWith(spec.rules))
    throw Error('Criteria disagree');
  if (values.plan) {
    const plan = read(values.plan);
    const expected = `${[
      excerpt(plan, '**All assets**', '## The proof'),
      excerpt(plan, '## Blind rounds', 'A passed round'),
      excerpt(plan, '## Strangers', '## The climb'),
    ].join('\n\n')}\n`;
    if (raw !== expected) throw Error('Criteria do not match the plan');
    console.log('bar equals plan');
  }
  let missing = 0;
  for (const { scope, what, kind } of spec.rows) {
    const mark = kind.startsWith('mark');
    if (mark) missing++;
    console.log(`${scope} / ${what} — nothing there${mark ? ': FAIL' : ''}`);
  }
  console.log(`${missing} missing marks, ${spec.rows.length - missing} missing reports`);
  console.log('NOT COMPLETE');
  process.exitCode = 1;
}
if (values.glb || values.record) {
  if (!values.glb || !values.record) throw Error('Pass both --glb and --record');
  console.log(await measure(readFileSync(values.glb), readFileSync(values.record), values.fingerprint));
} else if (values.work && existsSync(resolve(values.work, 'showcase', 'seal.json'))) {
  report(resolve(values.work));
} else {
  console.log('NOT COMPLETE. Supply the review folder with --work.');
  process.exitCode = 1;
}
