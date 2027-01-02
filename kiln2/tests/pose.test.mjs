import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { validateBytes } from 'gltf-validator';
import { AnimationMixer, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { glb } from '../lib/file/glb.js';
import { execute } from '../lib/host/node.js';

test('the knight exports every action, with a mirrored travelling cycle and rigid limb lengths', async () => {
  const files = Object.fromEntries(
    ['knight.js', 'motion.js'].map((name) => [name, readFileSync('examples/knight/' + name, 'utf8')]),
  );
  const { value, issues } = await execute({ files, entry: 'knight.js', draft: true }, 60000);
  assert.deepEqual(issues, []);
  const file = await glb(value);
  const { issues: report } = await validateBytes(file);
  assert.equal(report.numErrors + report.numWarnings, 0, JSON.stringify(report.messages.slice(0, 4)));
  const { scene, animations } = await new GLTFLoader().parseAsync(file.buffer, '');
  assert.deepEqual(
    animations.map((c) => c.name),
    ['stand', 'to arms', 'sheathe', 'guard', 'walk', 'run', 'walk armed', 'run armed', 'cut', 'slash'],
  );
  for (const name of [
    'helmet',
    'left_sole',
    'right_sole',
    'left_pauldron',
    'right_pauldron',
    'hook',
    'held_1',
  ]) {
    assert.ok(scene.getObjectByName(name), name);
  }
  const mixer = new AnimationMixer(scene),
    get = (n) => scene.getObjectByName(n),
    point = (n) => get(n).getWorldPosition(new Vector3());
  for (const [name, side] of [
    ['left_hose', 1],
    ['right_hose', -1],
  ]) {
    const p = get(name).geometry.attributes.position;
    for (let i = 0; i < p.count; i++)
      assert.ok(side * p.getX(i) > 0, name + ' crossed the other thigh at vertex ' + i);
  }
  const sample = (clip, seconds) => {
    mixer.stopAllAction();
    const a = mixer.clipAction(clip);
    a.reset().play();
    a.time = seconds;
    a.paused = true;
    mixer.update(0);
    scene.updateMatrixWorld(true);
  };
  const walk = animations[4];
  assert.ok(Math.abs(walk.duration - 1.06) < 1e-6);
  sample(walk, 0);
  const start = point('hips'),
    left = point('foot');
  sample(walk, 0.53);
  assert.ok(Math.abs(point('hips').z - start.z - 1.431 / 2) < 0.001);
  assert.ok(Math.abs(left.z + 1.431 / 2 - point('right_foot').z) < 0.01);
  for (const clip of animations) {
    for (let i = 0; i < 10; i++) {
      sample(clip, (clip.duration * i) / 10);
      for (const prefix of ['', 'right_']) {
        const len = point(prefix + 'fore').distanceTo(point(prefix + 'palm'));
        assert.ok(Math.abs(len - 0.256) < 0.002, clip.name + ' forearm ' + len);
        const shin = point(prefix + 'shin').distanceTo(point(prefix + 'foot'));
        assert.ok(Math.abs(shin - 0.42) < 0.002, clip.name + ' shin ' + shin);
      }
    }
  }
  sample(animations[3], 0.4);
  assert.ok(point('right_palm').z > 0.28);
});
