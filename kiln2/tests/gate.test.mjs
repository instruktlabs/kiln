import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { build } from 'esbuild-wasm';
import { execute } from '../lib/host/node.js';
import { inChrome } from './helpers/chrome.mjs';

const files = Object.fromEntries(
  readdirSync('examples/gate')
    .filter((k) => k.endsWith('.js'))
    .map((k) => [k, readFileSync(`examples/gate/${k}`, 'utf8')]),
);
const job = { entry: 'gate.js', files };
test('farm gate has two posts and a moving leaf, shared shapes and two paints', async () => {
  const { value, issues } = await execute(job);
  assert.deepEqual(issues, []);
  assert.equal(value.things.filter((t) => t.shape !== undefined).length, 15);
  assert.ok(value.shapes.length < 15);
  assert.equal(value.surfaces.length, 2);
  assert.equal(value.moves.length, 1);
  assert.equal(value.moves[0].degrees, -90);
  assert.equal(value.clears.length, 1);
  assert.equal(value.intos.length, 4);
  assert.ok(value.things.some((t) => t.name === 'brace'));
  assert.ok(value.things.some((t) => t.name === 'hingePost'));
  const narrow = await execute({ ...job, sizes: { width: 1.6 } });
  assert.deepEqual(narrow.issues, []);
  assert.notDeepEqual(narrow.value.shapes, value.shapes);
});
test('Chrome and Node agree on all gate coordinates and names', { timeout: 30000 }, async () => {
  const packet = await build({
    entryPoints: ['lib/host/page.js'],
    bundle: true,
    platform: 'browser',
    format: 'iife',
    globalName: 'host',
    write: false,
  });
  const actual = await inChrome(packet.outputFiles[0].text, `host.execute(${JSON.stringify(job)})`);
  assert.deepEqual(actual.issues, []);
  assert.deepEqual(actual, await execute(job));
});
test('the gate file validates, plays and has identical bytes in Chrome', {
  timeout: 30000,
}, async () => {
  const { glb } = await import('../lib/file/glb.js');
  const { measure, sha } = await import('../proof/measure.mjs');
  const final = { ...job, draft: false };
  const { value, issues } = await execute(final);
  assert.deepEqual(issues, []);
  const file = Buffer.from(await glb(value));
  const m = await measure(file, Buffer.from(JSON.stringify(value)));
  assert.equal(m.draws, 15);
  assert.deepEqual(m.clips, ['moves']);
  assert.equal(m.materials, 2);
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const { AnimationMixer, Vector3 } = await import('three');
  const scene = await new GLTFLoader().parseAsync(Uint8Array.from(file).buffer, '');
  const mixer = new AnimationMixer(scene.scene);
  const pos = () => scene.scene.getObjectByName('brace').getWorldPosition(new Vector3());
  const rest = pos();
  mixer.clipAction(scene.animations[0]).play();
  mixer.setTime(1);
  assert.ok(rest.x > 1.5 && pos().z > 1.5 && Math.abs(pos().x) < 0.05, JSON.stringify([rest, pos()]));
  const packet = await build({
    stdin: {
      contents: "export {execute} from './lib/host/page.js'; export {glb} from './lib/file/glb.js'",
      resolveDir: process.cwd(),
    },
    bundle: true,
    platform: 'browser',
    format: 'iife',
    globalName: 'host',
    write: false,
  });
  const bytes = await inChrome(
    packet.outputFiles[0].text,
    `host.execute(${JSON.stringify(final)}).then(async r=>Array.from(await host.glb(r.value)))`,
  );
  assert.equal(sha(Buffer.from(bytes)), sha(file));
  console.log(JSON.stringify(m));
});
