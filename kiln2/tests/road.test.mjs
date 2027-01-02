import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { bundleRoad, planMedia } from '../tools/road.mjs';

const models = [
  'knight-full',
  'rookhaven',
  'pedals',
  'buggy-web',
  ...[0, 1, 2].flatMap((k) => [0, 1, 2, 3].map((l) => `${k}-${l}`)),
].map((id) => ({ file: `${id}.glb`, packed: 4 }));
test('the scene admits only required GLBs and shared maps into the page', () => {
  const maps = Array.from({ length: 6 }, (_, i) => ({
    file: `oak-${String(i).padStart(20, '0')}.png`,
    packed: 5,
  }));
  const source = [...models, ...maps];
  const list = planMedia(source);
  assert.equal(list.length, 19);
  assert.equal(list.filter((m) => m.file.endsWith('.glb')).length, 13);
  assert.throws(() => planMedia(source.slice(1)), /knight-full/);
  for (const file of ['../other', 'http://other', 'foo.js', 'oak-dead.png', 'knight-full.glb']) {
    assert.throws(() => planMedia([...source, { file, packed: 4 }]));
  }
  assert.throws(() => planMedia([...source.slice(1), { ...source[0], packed: -1 }]));
});
test('the built scene is relocatable and has no external module or host dependency', async () => {
  const { entry, html, inputs, notices } = await bundleRoad();
  for (const name of ['three.js authors', 'Garrett Johnson', 'Arseny Kapoulkine'])
    assert.ok(notices?.includes(name), name);
  assert.match(html, /import\(["']\.\/road.js["']\)/);
  assert.doesNotMatch(html, /importmap|\/game\/|https?:\/\//);
  assert.doesNotMatch(entry, /\/out\/clocks|\/game\/r188|file:\/\/\/|127\.0\.0\.1/);
  assert.match(entry, /\.\/clocks\.json/);
  for (const part of [
    'crowd/physics.js',
    'castle/surfaces.js',
    'buggy/driver.js',
    'impostor.js',
    'touch.mjs',
    'three.webgpu.js',
  ]) {
    assert.ok(
      inputs.some((input) => input.endsWith(part)),
      part,
    );
  }
  assert.equal(inputs.filter((input) => input.endsWith('three.core.js')).length, 1);
  assert.ok(
    readFileSync(new URL('../scenes/north-road/kernel.rs', import.meta.url), 'utf8').includes(
      'fn reserve',
    ),
  );
});

test('the hosted launch has a canonical page and a noindex hint without changing standalone output', async () => {
  const { siteLaunch } = await import('../tools/road.mjs');
  const local = readFileSync('scenes/north-road/index.html', 'utf8');
  const published = siteLaunch(local);
  assert.match(published, /<meta name="robots" content="noindex, nofollow">/);
  assert.match(published, /<meta name="description" content="[^"]+">/);
  assert.ok(published.includes('<link rel="canonical" href="https://kilnstudio.tools/north-road/">'));
  assert.equal(siteLaunch(published), published);
  assert.ok(!local.includes('kilnstudio.tools'));
});

test('the page can play the complete rig and derive its cape from the mesh', async () => {
  const { inputs, entry } = await bundleRoad();
  for (const f of ['rider/playback.js', 'rider/stride.js', 'rider/panels.js', 'stitch.mjs'])
    assert(
      inputs.some((p) => p.endsWith(f)),
      f,
    );
  assert(!entry.includes('binding.json'));
});
