import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';

function sandbox(t) {
  const dir = mkdtempSync(join(tmpdir(), 'kiln new '));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
const cli = resolve('dist/host/cli.js');
function run(cwd, ...args) {
  const out = spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8' });
  assert.equal(out.status, 0, out.stderr);
  return out.stdout;
}
test('setup plans without writing, installs both sets of instructions and leaves custom edits alone', (t) => {
  const cwd = sandbox(t),
    path = join(cwd, 'my assets');
  const args = ['new', 'my assets', '--agent', 'claude,codex', '--tools'];
  assert.match(run(cwd, ...args, '--check'), /kiln.mjs/);
  assert.ok(!existsSync(path));
  run(cwd, ...args);
  const read = (f) => readFileSync(join(path, f), 'utf8');
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.dependencies['@instruktlabs/kiln'], '2.0.1');
  assert.equal(pkg.optionalDependencies.webgpu, '0.6.2');
  assert.match(read('jsconfig.json'), /words\/people/);
  assert.match(read('.mcp.json'), /kiln.mjs/);
  assert.match(read('.codex/config.toml'), /kiln.mjs/);
  assert.match(read('AGENTS.md'), /node kiln.mjs/);
  assert.match(read('CLAUDE.md'), /node kiln.mjs/);
  const skill = '.agents/skills/kiln-author/SKILL.md';
  assert.equal(read(skill), read('.claude/skills/kiln-author/SKILL.md'));
  writeFileSync(join(path, skill), 'mine');
  writeFileSync(join(path, 'AGENTS.md'), 'instructions');
  run(cwd, ...args, '--skills');
  assert.equal(read(skill), 'mine');
  assert.equal(read('AGENTS.md'), 'instructions');
  const mod = join(path, 'node_modules/@instruktlabs/kiln');
  mkdirSync(mod, { recursive: true });
  for (const item of ['dist', 'package.json']) cpSync(item, join(mod, item), { recursive: true });
  const out = spawnSync(process.execPath, ['kiln.mjs', 'words', 'box'], { cwd: path, encoding: 'utf8' });
  assert.equal(out.status, 0, out.stderr);
  assert.match(out.stdout, /box\(bounds/);
});
test('legacy project stays untouched and an existing config stays intact', (t) => {
  const cwd = sandbox(t);
  const pkg = join(cwd, 'package.json');
  writeFileSync(pkg, JSON.stringify({ dependencies: { '@instruktlabs/kiln': '^1.9.0' } }));
  assert.match(run(cwd, 'new', '.'), /separate folder/);
  assert.ok(!existsSync(join(cwd, 'kiln.mjs')));
  writeFileSync(pkg, '{"private":true}');
  writeFileSync(join(cwd, 'jsconfig.json'), '{}');
  const result = run(cwd, 'new', '.');
  assert.match(result, /npm install/);
  assert.equal(readFileSync(pkg, 'utf8'), '{"private":true}');
  assert.equal(readFileSync(join(cwd, 'jsconfig.json'), 'utf8'), '{}');
});
test('doctor reports the active version, engine and optional packages without installation', (t) => {
  const cwd = sandbox(t);
  const text = run(cwd, 'doctor');
  for (const part of ['Kiln 2.0.1', cwd, process.version, 'webgpu', 'sharp', '@techstark/opencv-js'])
    assert.ok(text.includes(part), part);
  assert.ok(!existsSync(join(cwd, 'node_modules')));
});
test('the instructions always invoke the installed Kiln binary', () => {
  assert.doesNotMatch(readFileSync('README.md', 'utf8'), /npx kiln\b/);
});

test('scene styles belong to its explicit document head', () => {
  const page = readFileSync('scenes/north-road/index.html', 'utf8');
  assert.ok(page.includes('<head>') && page.includes('<body>') && page.includes('</body>'));
  assert.ok(page.lastIndexOf('</style>') < page.indexOf('</head>'));
});

test('every installed author chapter is available to a workspace through words', (t) => {
  const dir = sandbox(t);
  for (const name of [
    'bodywork',
    'buildings',
    'clothes',
    'delivery',
    'looking',
    'moving',
    'people',
    'photos',
    'plants',
    'portraits',
    'sizes',
    'soft',
    'solid',
    'surfaces',
  ]) {
    const text = readFileSync('skills/kiln-author/references/' + name + '.md', 'utf8');
    assert.equal(run(dir, 'words', name).trim().endsWith(text.trim()), true, name);
  }
});
