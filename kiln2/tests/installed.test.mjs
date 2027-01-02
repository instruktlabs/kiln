import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

test('a standalone distribution builds the README sample and helps an existing 1.x author upgrade', async (t) => {
  const pkg = JSON.parse(readFileSync('package.json'));
  assert.ok(pkg.bin?.kiln, 'a kiln command in the installed package');
  const cwd = mkdtempSync(join(tmpdir(), 'kiln clean '));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  const root = join(cwd, 'node_modules', pkg.name);
  mkdirSync(root, { recursive: true });
  cpSync('package.json', join(root, 'package.json'));
  cpSync('dist', join(root, 'dist'), { recursive: true });
  const cli = (...args) =>
    spawnSync(process.execPath, [join(root, pkg.bin.kiln), ...args], {
      cwd,
      encoding: 'utf8',
      env: { ...process.env, KILN_RENDER: 'cpu' },
    });
  const sample = readFileSync('README.md', 'utf8')
    .replaceAll('\r', '')
    .split('```js\n')[1]
    .split('```')[0];
  writeFileSync(join(cwd, 'post.js'), sample);
  const check = (...args) => {
    const r = cli(...args);
    assert.equal(r.status, 0, r.stderr.slice(-900));
    assert.ok(r.stdout.split('\n')[0].includes(cwd));
    assert.ok(r.stdout.startsWith('Kiln ' + pkg.version + '  '));
    return r.stdout;
  };
  assert.match(check('words', 'box'), /box\(bounds/);
  check('build', 'post.js', '--sizes', 'height=1.6');
  const bytes = readFileSync(join(cwd, '.kiln/post/post.glb'));
  const sdk = await import(pathToFileURL(join(root, pkg.exports['.'].import)));
  const job = { entry: 'post.js', files: { 'post.js': sample }, draft: true, sizes: { height: 1.6 } };
  const { glb, report, record, preview } = await sdk.build(job);
  assert.ok(record?.shapes?.length, 'the package exposes the scene record');
  const doc = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString());
  assert.equal(
    createHash('sha256').update(JSON.stringify(record)).digest('hex'),
    doc.asset.extras.recordSHA256,
  );
  assert.equal(Buffer.from(preview).subarray(1, 4).toString(), 'PNG');
  assert.deepEqual(Buffer.from(glb), bytes);
  assert.equal(report.fit.faults.length, 0);
  assert.deepEqual(Array.from((await sdk.look(glb)).slice(1, 4)), [80, 78, 71]);
  check('save', 'post.js', '--sizes', 'height=1.6');
  assert.equal((await sdk.save(job, cwd)).reused, true);
  writeFileSync(join(cwd, 'old.js'), "function build(){return createRoot('lamp')}");
  const old = cli('build', 'old.js');
  assert.equal(old.status, 1);
  assert.match(old.stderr, /rebuild.*Kiln 2.*@instruktlabs\/kiln@1/i);
});
