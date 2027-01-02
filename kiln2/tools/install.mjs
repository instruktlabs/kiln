import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const archive = resolve(process.argv[2] ?? 'instruktlabs-kiln-2.0.1.tgz');
const npm = process.argv[3] || process.env.KILN_NPM_CLI;
assert.ok(npm, 'Supply the pinned npm-cli.js path after the archive.');
const read = (path) => readFileSync(path, 'utf8');
const bytes = readFileSync(archive);
const hash = (data) => createHash('sha256').update(data).digest('hex');
assert.ok(bytes.length <= 5000000, 'The packed archive exceeds 5 MB.');
const root = mkdtempSync(join(tmpdir(), 'kiln offline '));
try {
  const attempts = join(root, 'attempts.log'),
    cache = join(root, 'cache');
  const guard = new URL('./offline.mjs', import.meta.url);
  const block = 'http://127.0.0.1:9';
  const env = {
    ...process.env,
    KILN_RENDER: 'cpu',
    KILN_ATTEMPTS: attempts,
    NODE_OPTIONS: '--import=' + guard.href,
    npm_config_cache: cache,
    npm_config_update_notifier: 'false',
    npm_config_registry: block,
    npm_config_proxy: block,
    npm_config_https_proxy: block,
    npm_config_fetch_retries: '0',
    npm_config_userconfig: join(root, 'empty.npmrc'),
    npm_config_audit: 'false',
    npm_config_fund: 'false',
    npm_config_ignore_scripts: 'true',
  };
  function run(args, negative = false) {
    const r = spawnSync(process.execPath, args, {
      cwd: root,
      encoding: 'utf8',
      windowsHide: true,
      timeout: 60000,
      env,
    });
    if (r.error) throw r.error;
    if (negative) assert.notEqual(r.status, 0);
    else assert.equal(r.status, 0, r.stderr.slice(-500) + ' ' + r.stdout.slice(-300));
    return r.stdout;
  }
  const version = run([npm, '--version']).trim();
  assert.equal(version, '12.2.0');
  run([npm, 'install', archive, '--offline', '--no-audit', '--ignore-scripts', '--no-fund']);
  const base = join(root, 'node_modules/@instruktlabs/kiln');
  const pkg = JSON.parse(read(join(base, 'package.json')));
  assert.equal(pkg.name, '@instruktlabs/kiln');
  assert.equal(pkg.version, '2.0.1');
  assert.equal(pkg.publishConfig.tag, 'latest');
  assert.deepEqual(Object.keys(pkg.dependencies ?? {}), []);
  // An interrupted bundle can leave a working CLI but no browser or type entries.
  const paths = [
    ...Object.values(pkg.exports).flatMap(({ types, import: entry }) => [types, entry]),
    'dist/viewer.js',
    'dist/dependencies.json',
  ];
  for (const path of paths)
    assert.ok(
      existsSync(join(base, path)) && readFileSync(join(base, path)).length,
      'Missing installed file ' + path,
    );
  const source = read(join(base, 'README.md')).replaceAll('\r', '').split('```js\n')[1].split('```')[0];
  writeFileSync(join(root, 'post.js'), source);
  const cli = join(base, pkg.bin.kiln);
  for (const command of ['build', 'save']) run([cli, command, 'post.js', '--sizes', 'height=1.6']);
  run([cli, 'look', 'post.js', '--from', '1,0.5,1']);
  run([cli, 'weigh', 'post.js']);
  run([cli, 'export', 'post.js', '--close', '2', '--levels', '4', '--small']);
  run([cli, 'new', 'assets', '--tools']);
  const config = JSON.parse(read(join(root, 'assets/jsconfig.json')));
  for (const [name, [path]] of Object.entries(config.compilerOptions.paths)) {
    assert.ok(read(join(root, path)).trim(), 'Missing types for ' + name);
  }
  run([cli, 'doctor']);
  assert.match(run([cli, 'words', 'chapters']), /portraits/);
  assert.match(run([cli, 'words', 'portraits']), /examples\/portraits\/pair.mjs/);
  run([join(base, 'examples/portraits/pair.mjs')]);
  const pair = readFileSync(join(root, 'pair.glb'));
  const doc = JSON.parse(pair.toString('utf8', 20, 20 + pair.readUInt32LE(12)));
  assert.equal(doc.meshes.length, 2);
  assert.equal(doc.images.length, 1);
  assert.equal(doc.skins.length, 2);
  assert.equal(doc.animations.length, 1);
  const model = readFileSync(join(root, 'saved/post/1/post.glb'));
  assert.ok(!existsSync(attempts), 'Installation or a Kiln command tried to use the network.');
  run([npm, 'view', pkg.name, '--offline=false'], true);
  assert.ok(existsSync(attempts), 'The network sentinel did not fire.');
  const count = read(attempts).trim().split('\n').length;
  assert.ok(count > 0);
  console.log(
    JSON.stringify({
      name: pkg.name,
      version: pkg.version,
      platform: process.platform,
      node: process.version,
      npm: version,
      bytes: bytes.length,
      archive: hash(bytes),
      glb: hash(model),
      connections: 0,
      sentinel: count,
    }),
  );
} finally {
  rmSync(root, { recursive: true, force: true });
}
