import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { packageFacts, paired } from './evidence.mjs';
import { galleryFacts, geometryEvidence } from './geometry.mjs';
import { inspectReview, spoilReview } from './integrity.mjs';
import { measure, sha } from './measure.mjs';
import { readback } from './readback.mjs';

const { values } = parseArgs({
  options: {
    blender: { type: 'string' },
    road: { type: 'boolean' },
    inventory: { type: 'string' },
    spoil: { type: 'boolean' },
    plan: { type: 'string' },
    examples: { type: 'boolean' },
    archive: { type: 'string' },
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
async function report(work) {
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
  const measured = new Map();
  let facts;
  if (values.blender && (!values.road || !values.examples))
    throw Error('--blender needs --road and --examples for current files');
  if (values.road) {
    const { rebuild } = await import('../tools/rebuild-road.mjs');
    const page = await rebuild();
    facts = await galleryFacts(page);
    for (const [key, result] of geometryEvidence(spec.rows, facts)) measured.set(key, result);
  }
  if (values.examples) {
    const file = join(dir, 'examples.json');
    const run = spawnSync(process.execPath, ['proof/examples.mjs', file], {
      stdio: 'inherit',
      windowsHide: true,
    });
    if (run.error) throw run.error;
    const examples = run.status === 0 ? JSON.parse(read(file)) : [];
    const pass = paired(examples);
    if (pass && values.blender) {
      const results = await readback(dir, values.blender, spec.rows, facts, examples);
      for (const [key, evidence] of results) measured.set(key, evidence);
    }
    measured.set('Node and headless Chrome', {
      pass,
      detail: pass ? '7 of 7 matching shapes, records and GLBs' : 'Examples failed to build or differed',
    });
  }
  if (values.archive) {
    const facts = await packageFacts(values.archive);
    const row = spec.rows.find((row) => row.scope === 'Engine' && row.what === 'Package');
    const limits = row?.limit.match(/at most (\d+) MB packed;.*at most (\d+) MB with brotli/i);
    if (!limits) throw Error('Missing sealed package limits');
    const pass =
      !facts.required &&
      facts.bytes <= Number(limits[1]) * 1000000 &&
      facts.page <= Number(limits[2]) * 1000000;
    measured.set('Package', { pass, detail: JSON.stringify(facts) });
  }
  let missing = 0,
    failed = 0,
    reports = 0;
  for (const { scope, what, kind } of spec.rows) {
    const mark = kind.startsWith('mark');
    const evidence = measured.get(scope + '/' + what) ?? measured.get(what);
    if (evidence) {
      console.log(
        scope +
          ' / ' +
          what +
          ' — measured now ' +
          evidence.detail +
          ' ' +
          (evidence.pass ? 'PASS' : 'FAIL'),
      );
      if (!evidence.pass) failed++;
      continue;
    }
    if (mark) missing++;
    else reports++;
    console.log(`${scope} / ${what} — nothing there${mark ? ': FAIL' : ''}`);
  }
  console.log(`${missing} missing marks, ${reports} missing reports, ${failed} measured failures`);
  console.log('NOT COMPLETE');
  process.exitCode = 1;
}
if (values.spoil || values.inventory) {
  if (!values.work || !values.inventory)
    throw Error('Provide --work and --inventory with the separately recorded SHA-256');
  const review = inspectReview(resolve(values.work), values.inventory);
  if (values.spoil) {
    const rejected = spoilReview(review);
    for (const name of rejected) console.log('Rejected changed ' + name);
    console.log(
      rejected.length +
        ' of ' +
        Object.keys(review.files).length +
        ' alterations rejected. Integrity check only.',
    );
  }
}
if (!values.spoil) {
  if (values.glb || values.record) {
    if (!values.glb || !values.record) throw Error('Pass both --glb and --record');
    console.log(
      await measure(readFileSync(values.glb), readFileSync(values.record), values.fingerprint),
    );
  } else if (values.work && existsSync(resolve(values.work, 'showcase', 'seal.json'))) {
    await report(resolve(values.work));
  } else {
    console.log('NOT COMPLETE. Supply the review folder with --work.');
    process.exitCode = 1;
  }
}
