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

test('gallery GLB reads upright undead faces and damaged tunics from bottom-origin crowd sheets', async () => {
  const { ensemble } = await import('../tools/company.mjs');
  const { shape } = await import('../examples/zombies/body.js');
  const g = shape(0);
  const { shapes } = ensemble(
    { positions: g.positions, normals: g.normals, indices: g.triangles },
    { size: 1, rgb: [255, 255, 255] },
  );
  for (const [k, { uv }] of shapes.entries()) {
    const face = [0, 9, 3][k];
    const row = 7 - Math.floor(face / 4);
    let eyes = 0,
      chin = 0,
      back = 0;
    const cloth = [];
    for (let i = 0; i < uv.length / 2; i++) {
      const [u, v, mask, dye] = g.ink.slice(4 * i, 4 * i + 4);
      const x = uv[i * 2] * 4,
        y = uv[i * 2 + 1] * 16;
      if (mask === 1) {
        assert.equal(Math.floor(x), face % 4);
        assert.equal(Math.floor(y), row, 'must use undead rows, not village portraits');
        if (Math.abs(v - 0.515) < 0.001 && Math.abs(u - 0.5) < 0.1) {
          assert.ok(Math.abs(y - row - 0.485) < 0.001);
          eyes++;
        }
        if (v < 0.05) {
          assert.ok(y - row > 0.95, 'chin belongs below the eyes');
          chin++;
        }
      } else if (g.weights[i * 4] === 3 && dye === 0 && mask === 0) {
        assert.ok(y - row >= 0 && y - row < 0.15, 'rear scalp samples plain skin');
        back++;
      } else if (dye === 1 && v > 0.05 && v < 0.95) {
        cloth.push(y + v);
      }
    }
    assert.ok(eyes && chin && back && cloth.length);
    assert.ok(
      cloth.every((n) => Math.abs(n - 12) < 1e-6),
      'damaged tunic, neckline above waist',
    );
  }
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

test('gallery hair has a dedicated strand texture and matching skin around each portrait', async () => {
  const { ensemble } = await import('../tools/company.mjs');
  const { shape } = await import('../examples/zombies/body.js');
  const g = shape(0);
  const shades = Array.from({ length: 16 }, (_, i) => ({
    skin: [151 + i, 115 + i, 104 + i],
    hair: '46312b',
  }));
  const { shapes } = ensemble(
    { positions: g.positions, normals: g.normals, indices: g.triangles },
    { size: 1, rgb: [255, 255, 255] },
    shades,
  );
  const arm = g.ink.findIndex((d, i) => i % 4 === 3 && d === 0 && g.weights[i - 3] === 6) >> 2;
  assert.ok(arm >= 0);
  assert.notEqual(shapes[0].colors[3 * arm], shapes[1].colors[3 * arm]);
  for (const { uv } of shapes) {
    const hair = [];
    for (let i = 0; i < uv.length / 2; i++)
      if (g.ink[4 * i + 3] === 4) {
        assert.equal(Math.floor(uv[2 * i + 1] * 16), 12);
        hair.push(uv[2 * i]);
      } else if ([0.08, 0.18].includes(g.ink[4 * i + 3]))
        assert.equal(
          Math.floor(uv[2 * i + 1] * 16),
          13,
          'ears and fingers need the same grain as the arms',
        );
    assert.ok(Math.max(...hair) - Math.min(...hair) > 0.15);
  }
});

test('hair follows the temples with a swept fringe while bare heads keep their shape', async () => {
  const { comb } = await import('../scenes/north-road/pictures/finish.mjs');
  const { shape } = await import('../examples/zombies/body.js');
  const { cut } = await import('../examples/zombies/builds.js');
  const output = cut(shape(0));
  const before = output.positions.slice();
  comb(output);
  const changes = [];
  for (let i = 0; i < output.ink.length / 4; i++) {
    const delta = output.positions[i * 3 + 1] - before[i * 3 + 1];
    if (output.ink[i * 4 + 3] === 4) changes.push(delta);
    else assert.equal(delta, 0);
  }
  assert.ok(Math.min(...changes) < -0.006 && Math.max(...changes) > 0.003);
});

test('portraits wrap around the temples without moving the centre line or clipping either ear', async () => {
  const { comb } = await import('../scenes/north-road/pictures/finish.mjs');
  const { shape } = await import('../examples/zombies/body.js');
  const g = shape(0),
    before = g.ink.slice();
  comb(g);
  let sides = 0;
  for (let j = 0; j < before.length; j += 4) {
    if (before[j + 2] !== 1) continue;
    const original = before[j] - 0.5,
      wrapped = g.ink[j] - 0.5;
    if (Math.abs(original) < 0.001) assert.ok(Math.abs(wrapped) < 0.001);
    if (Math.abs(original) > 0.2) {
      assert.equal(Math.sign(original), Math.sign(wrapped));
      assert.ok(Math.abs(wrapped) < 0.83 * Math.abs(original));
      sides++;
    }
  }
  assert.ok(sides > 10);
});

test('the chin follows both jaw normals without a dark vertical stripe from the cap fan', async () => {
  const { comb } = await import('../scenes/north-road/pictures/finish.mjs');
  const { shape } = await import('../examples/zombies/body.js');
  for (let level = 0; level < 3; level++) {
    const g = comb(shape(level));
    const i =
      g.positions.findIndex(
        (v, i) => i % 3 === 1 && Math.abs(v - 1.546) < 0.0001 && g.positions[i + 1] > 0.12,
      ) - 1;
    assert.ok(i >= 0);
    const [x, y, z] = g.normals.slice(i, i + 3);
    assert.ok(z > 0.55 && Math.abs(x) < 0.15 && y < 0);
    assert.ok(Math.abs(Math.hypot(x, y, z) - 1) < 0.0001);
  }
});

test('the scalp stays under the hair from the temples to the crown on both body profiles', async () => {
  const { Ray, Vector3 } = await import('three');
  const { comb } = await import('../scenes/north-road/pictures/finish.mjs');
  const { shape } = await import('../examples/zombies/body.js');
  const { cut } = await import('../examples/zombies/builds.js');
  for (let level = 0; level < 3; level++) {
    const g = comb(cut(shape(level)));
    for (const [build, style] of [
      [0, 0.09],
      [0, 0.54],
      [1, 0.21],
      [1, 1],
    ]) {
      const pts = Array.from(
        { length: g.positions.length / 3 },
        (_, i) =>
          new Vector3(
            ...[0, 1, 2].map(
              (j) => g.positions[3 * i + j] + g.build[3 * i + j] * build + g.cut[3 * i + j] * style,
            ),
          ),
      );
      const cap = [];
      for (let j = 0; j < g.triangles.length; j += 3) {
        const ids = g.triangles.slice(j, j + 3);
        if (ids.every((i) => g.weights[4 * i + 3] === 2)) cap.push(ids.map((i) => pts[i]));
      }
      let checked = 0;
      for (const [i, p] of pts.entries()) {
        if (
          g.weights[4 * i] !== 3 ||
          g.ink[4 * i + 3] !== 0 ||
          p.y < 1.707 ||
          (p.z > 0.06 && p.y < 1.759)
        )
          continue;
        const ray = new Ray(p, new Vector3(p.x, 0, p.z - 0.022).normalize());
        assert.ok(
          cap.some(([a, b, c]) => ray.intersectTriangle(a, b, c, false, new Vector3())),
          JSON.stringify({ level, build, style, p }),
        );
        checked++;
      }
      assert.ok(checked > 6);
    }
  }
});
