import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

test('one offline command rebuilds the scene with no prebuilt media path', async () => {
  const pkg = JSON.parse(readFileSync('package.json'));
  assert.equal(pkg.scripts['build:road'], 'bun run bundle && node tools/rebuild-road.mjs');
  const { recipe } = await import('../tools/rebuild-road.mjs');
  const calls = [];
  const source = new Proxy(
    {},
    {
      get:
        (_, key) =>
        async (...args) => {
          calls.push([key, ...args]);
          if (key === 'town') return ['crowd'];
          if (key === 'knight') return { clock: 'clock', path: 'hero' };
        },
    },
  );
  await recipe(source, 'scratch', 'page');
  assert.deepEqual(
    calls.map((c) => c[0]),
    ['physics', 'town', 'vehicle', 'grove', 'knight', 'makeRoad', 'posters', 'gallery', 'writeEditor'],
  );
  assert.deepEqual(calls[5].slice(1), [
    'scratch',
    'clock',
    'page',
    'hero',
    ['crowd'],
    { hosted: true, poster: false },
  ]);
});
test('only build outputs can be served while capturing the loading picture', async () => {
  const { servedFile } = await import('../tools/posters.mjs');
  assert.equal(servedFile('/web/knight-full.glb'), 'web/knight-full.glb');
  assert.equal(servedFile('/?start=bridge'), 'index.html');
  for (const path of [
    '/%2e%2e/package.json',
    '/%2fetc/passwd',
    '/..\\secret',
    '/.env',
    '/nested/.private.png',
    '/bad%00.png',
    '/bad%',
  ])
    assert.equal(servedFile(path), null);
});
test('gallery crowd uses the same joints and weights with the supplied walk', async () => {
  const { ensemble } = await import('../tools/company.mjs');
  const { shape } = await import('../examples/zombies/body.js');
  const g = shape(0);
  const record = ensemble({ positions: g.positions, normals: g.normals, indices: g.triangles });
  const { glb } = await import('../lib/file/glb.js');
  const { validateBytes } = await import('gltf-validator');
  const { issues } = await validateBytes(await glb(record));
  assert.equal(issues.numErrors + issues.numWarnings, 0, JSON.stringify(issues.messages.slice(0, 3)));
  assert.equal(record.clips[0].tracks.length, 48);
  assert.equal(record.shapes.length, 3);
  const boot = g.ink.findIndex((v, i) => i % 4 === 3 && v === 3.4);
  const i = Math.floor(boot / 4) * 3;
  const [red, green] = record.shapes[0].colors.slice(i, i + 2);
  assert.ok(red > green, 'boot leather is a different dye from the skin');
});

test('coplanar gable braces reach their supports regardless of BVH traversal order', async () => {
  const { execute } = await import('../lib/host/node.js');
  const { inspectFit } = await import('../lib/check/fit.js');
  const files = Object.fromEntries(
    ['house', 'works', 'cottage'].map((n) => [
      n + '.js',
      readFileSync('examples/castle/' + n + '.js', 'utf8'),
    ]),
  );
  const { value, issues } = await execute({ files, entry: 'house.js', draft: false });
  assert.deepEqual(issues, []);
  assert.deepEqual(inspectFit(value).faults, []);
});

test('the capture page stops playback before the first browser frame', async () => {
  const { freezeAtStart } = await import('../tools/posters.mjs');
  const page = {};
  const events = [];
  freezeAtStart(page);
  const scene = { renderer: { setAnimationLoop: async (fn) => events.push(fn) } };
  page.game = scene;
  events.push('started');
  await page.readyForPoster;
  assert.equal(page.game, scene);
  assert.deepEqual(events, ['started', null]);
});

test('motion kernel compiles from a project-relative path, even from a different working directory', async () => {
  const { physics } = await import('../tools/rebuild-road.mjs');
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { join } = await import('node:path');
  const { tmpdir } = await import('node:os');
  const dir = mkdtempSync(join(tmpdir(), 'kiln-physics-'));
  try {
    let invocation;
    physics(dir, (...args) => {
      invocation = args;
    });
    const [compiler, args, options] = invocation;
    assert.equal(compiler, 'rustc');
    assert.equal(
      args.find((arg) => arg.endsWith('.rs')),
      'scenes/north-road/kernel.rs',
    );
    assert.equal(args[args.indexOf('-o') + 1], join(dir, 'pose.wasm'));
    assert.ok(
      readFileSync(
        join(
          options.cwd,
          args.find((arg) => arg.endsWith('.rs')),
        ),
      ).length > 0,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
