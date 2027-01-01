import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { link } from '../lib/link/index.js';

test('all authored modules link using the same words as the editor', () => {
  for (const dir of readdirSync('examples')) {
    const files = Object.fromEntries(
      readdirSync(`examples/${dir}`)
        .filter((f) => f.endsWith('.js'))
        .map((f) => [f, readFileSync(`examples/${dir}/${f}`, 'utf8')]),
    );
    for (const entry of Object.keys(files)) {
      const { issues, order } = link(files, entry);
      assert.deepEqual(issues, [], `${dir}/${entry} ${JSON.stringify(issues.slice(0, 5))}`);
      assert.equal(order.at(-1), entry);
      assert.equal(new Set(order).size, order.length);
    }
  }
});

test('link reports file and line for independent errors before any build runs', () => {
  const { issues, order } = link(
    {
      'gate.js':
        "import {bxo} from 'kiln'\nimport {post} from './post.js'\nexport function gate(){const hingePost=1;return hingePst+Math.random()}",
      'post.js': "import {WebGLRenderer} from 'three'\nexport function post(){return Date.now()}",
      'unused.js': 'export const x=fetch("no")',
    },
    'gate.js',
  );
  assert.equal(order.length, 0);
  for (const [file, line, word] of [
    ['gate.js', 1, 'box'],
    ['gate.js', 3, 'hingePost'],
    ['gate.js', 3, 'random'],
    ['post.js', 1, 'WebGLRenderer'],
    ['post.js', 2, 'Date'],
    ['unused.js', 1, 'fetch'],
  ]) {
    assert.ok(
      issues.some((v) => v.file === file && v.line === line && v.message.includes(word)),
      JSON.stringify(issues),
    );
  }
});
test('nested bindings, relative aliases, typo in imported name and cycles', () => {
  const files = {
    'kit/a.js':
      "import {beam as rod} from '../b.js'; export function gate({z=3}={}){return [z].map(x=>rod(x))}",
    'b.js': 'export const beam=n=>n+1',
  };
  assert.deepEqual(link(files, 'kit/a.js').order, ['b.js', 'kit/a.js']);
  files['b.js'] = 'export const beak=3';
  assert.match(link(files, 'kit/a.js').issues[0].message, /beam/);
  files['b.js'] = "import {gate} from './kit/a.js';export const beam=gate";
  assert.ok(link(files, 'kit/a.js').issues.some((i) => i.code === 'cycle'));
});
test('invalid paths, unsupported imports and host capabilities never enter the graph', () => {
  for (const text of [
    "import './other.js'",
    "import '../b.js'",
    "import 'node:fs'",
    "import('kiln')",
    'export async function run(){}',
    "eval('1')",
    'globalThis',
    'let x=;',
    'function a(){let x=1} x',
    "Math['random']()",
    'const f=setTimeout',
    'const x=performance.now()',
  ]) {
    const result = link({ 'a.js': text }, 'a.js');
    assert.ok(
      result.issues.some((i) => i.file === 'a.js' && i.line === 1 && i.message.length > 4),
      text,
    );
    assert.equal(result.order.length, 0);
  }
});
test('all public runtime values, including re-exports, are available', async () => {
  const { catalog } = await import('../lib/link/catalog.js');
  const dir = mkdtempSync(join(tmpdir(), 'kiln-words-'));
  try {
    const file = join(dir, 'parity.mts');
    const lines = Object.entries(catalog).map(([pkg, keys], i) => {
      const base = pkg === 'kiln' ? 'index' : pkg.replace('kiln/', '');
      const src = JSON.stringify(resolve('src/words', `${base}.js`).replaceAll('\\', '/'));
      return `const names${i}:Record<keyof typeof import(${src}),true>=${JSON.stringify(Object.fromEntries(keys.map((k) => [k, true])))};`;
    });
    writeFileSync(file, lines.join('\n'));
    const result = spawnSync(
      process.execPath,
      [
        resolve('node_modules/typescript/bin/tsc'),
        '--ignoreConfig',
        '--noEmit',
        '--strict',
        '--module',
        'nodenext',
        file,
      ],
      { encoding: 'utf8' },
    );
    assert.equal(result.status, 0, result.stdout + result.stderr);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
test('scope boundaries, package namespaces, default exports and dangerous aliases', () => {
  const valid = {
    'a.js': "import * as t from 'three'; import f from './lib.js'; export const p=f(new t.Vector3(2))",
    'lib.js': 'export default x=>x',
  };
  assert.deepEqual(link(valid, 'a.js').issues, []);
  for (const s of [
    'for(let i=0;i<5;i++){} i',
    'const {random}=Math',
    'const mm=Math;mm.random()',
    'let k=1; {let m=1;} m',
    'let a;({a:missing}={})',
    'const x={};x.constructor',
    'import * as T from "three";T.WebGLRenderer',
    'const a = import.meta.url',
    'function f(){return Promise.resolve(3)}',
  ]) {
    assert.ok(link({ 'a.js': s }, 'a.js').issues.length, s);
  }
});
