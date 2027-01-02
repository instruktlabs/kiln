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

test('the published scene builds the original articulated knight through the checked SDK', async () => {
  const { roadKnight, authorStages } = await import('../tools/road-knight.mjs');
  const calls = [];
  const result = await roadKnight('out', async (name, argv, env) => calls.push({ name, argv, env }));
  assert.equal(calls.length, authorStages.length);
  assert.equal(calls.find((s) => s.argv.includes('skin')).env.SHOW, 'bare');
  assert(calls.some((s) => s.argv.includes('engine/fit.mjs')));
  assert(calls.some((s) => s.argv.includes('engine/native.mjs') && s.env.KILN_SDK.endsWith('sdk.js')));
  assert(result.path.endsWith('knight-full.glb'));
  assert(result.clock.endsWith('clocks.json'));
});

test('a missing normal-map tangent frame is restored without reindexing a skinned primitive', async () => {
  const { addMissingTangents } = await import('../tools/rider-tangents.mjs');
  const { glb, unpack } = await import('../tools/scene-maps.mjs');
  const attrs = { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 };
  const a = [
    [0, 0, 0, 1, 0, 0, 0, 1, 0],
    [0, 0, 1, 0, 0, 1, 0, 0, 1],
    [0, 0, 1, 0, 0, 1],
    [0, 1, 2],
  ].map((x) => Buffer.from(Float32Array.from(x).buffer));
  a[3] = Buffer.from(Uint32Array.from([0, 1, 2]).buffer);
  const data = Buffer.concat(a);
  let offset = 0;
  const source = glb(
    {
      buffers: [{ byteLength: data.length }],
      bufferViews: a.map((b) => {
        const byteOffset = offset;
        offset += b.length;
        return { buffer: 0, byteOffset, byteLength: b.length };
      }),
      accessors: a.map((_, i) => ({
        bufferView: i,
        type: ['VEC3', 'VEC3', 'VEC2', 'SCALAR'][i],
        count: 3,
        componentType: i === 3 ? 5125 : 5126,
      })),
      materials: [{ normalTexture: { index: 0 } }],
      meshes: [{ primitives: [{ indices: 3, material: 0, attributes: attrs }] }],
    },
    data,
  );
  const result = addMissingTangents(source);
  const { json, data: bin } = unpack(result);
  assert.deepEqual(bin.subarray(0, data.length), data);
  assert.equal(json.meshes[0].primitives[0].attributes.TANGENT, 4);
  assert.equal(bin.readFloatLE(data.length), 1);
  assert.deepEqual(addMissingTangents(result), result);
});
