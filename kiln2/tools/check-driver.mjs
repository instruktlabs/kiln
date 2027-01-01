import { strict as assert } from 'node:assert';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { MeshoptDecoder } from 'meshoptimizer';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createBuggy } from '../scenes/north-road/buggy/index.js';

const [dir, rider] = process.argv.slice(2);
globalThis.self = globalThis;
globalThis.createImageBitmap = async () => ({ width: 1, height: 1, close() {} });
const load = async (f) =>
  new GLTFLoader()
    .setMeshoptDecoder(MeshoptDecoder)
    .parseAsync(Uint8Array.from(await readFile(f)).buffer, '');
const model = await load(join(dir, 'buggy-web.glb')),
  pedals = await load(join(dir, 'pedals.glb'));
const knight = await load(rider);
const body = knight.scene;
const scene = new T.Scene(),
  keys = new Set();
scene.add(body);
const ctx = { body, scene, keys, surface: () => 'mud', ground: () => 0 };
const mixer = new T.AnimationMixer(model.scene);
const v = new T.Vector3();
const object = (n) => model.scene.getObjectByName(n);
for (const clip of model.animations) {
  const act = mixer.clipAction(clip);
  act.setLoop(T.LoopOnce, 1);
  act.clampWhenFinished = true;
  act.reset().play();
  mixer.setTime(0.75);
  model.scene.updateMatrixWorld(true);
  if (clip.name === 'steer') {
    assert(Math.abs(object('rack_front').position.x + 0.0275) < 0.0001);
    assert(Math.abs(object('wheel_front_right').quaternion.angleTo(new T.Quaternion()) - 0.42) < 0.0001);
  } else if (clip.name.startsWith('bump ')) {
    const tag = clip.name.slice(5).replace(' ', '_');
    assert(Math.abs(object(`one_${tag}`).getWorldPosition(v).y - 0.4175) < 0.00002);
    assert(object(`spring_damper_${tag}`).morphTargetInfluences[0] > 0.1);
  } else if (clip.name === 'roll') {
    for (const tag of ['front_right', 'front_left', 'rear_right', 'rear_left']) {
      assert(
        Math.abs(object(`one_${tag}`).quaternion.angleTo(new T.Quaternion()) - Math.PI / 2) < 0.0001,
      );
    }
  } else assert.fail(clip.name);
  act.stop();
}
const car = await createBuggy(ctx, model, pedals);
const rest = new T.AnimationMixer(body);
const stand = rest.clipAction(knight.animations.find((c) => c.name === 'stand'));
let ankle = 0,
  wrist = 0,
  sleeve = 0,
  samples = 0;
const head = new T.Quaternion(),
  grip = new T.Vector3(),
  rim = object('wheel_front_right');
const coat = body.getObjectByName('coat');
assert(coat?.isSkinnedMesh);
const driving = [];
function run(ticks, ...codes) {
  keys.clear();
  for (const code of codes) keys.add(code);
  for (let i = 0; i < ticks; i++) {
    car.update(1 / 60);
    rest.stopAllAction();
    stand.reset().play();
    rest.update(0);
    car.pose(body, 1 / 60);
    if (!car.riding || car.transitioning) continue;
    samples++;
    for (const [s, prefix] of [
      [1, ''],
      [-1, 'right_'],
    ]) {
      const get = (n) => body.getObjectByName(prefix + n);
      const pad = car.pedals.foot(s);
      ankle = Math.max(ankle, get('foot').getWorldPosition(v).distanceTo(pad.ankle));
      const dir = new T.Vector3(-s * 0.16, 0.18, 1).normalize().applyQuaternion(car.scene.quaternion);
      rim.localToWorld(grip.set(s * 0.165, 0, 0));
      grip
        .addScaledVector(dir, -0.086)
        .add(new T.Vector3(0.025 * s, 0, 0).applyQuaternion(car.scene.quaternion));
      wrist = Math.max(wrist, get('palm').getWorldPosition(v).distanceTo(grip));
      for (const name of ['upper', 'fore', 'palm']) {
        const half = get(`${name}_half`);
        assert(coat.skeleton.bones.includes(half), `missing coat helper ${half.name}`);
        sleeve = Math.max(
          sleeve,
          head.identity().slerp(get(name).quaternion, 0.5).angleTo(half.quaternion),
        );
      }
    }
  }
  driving.push({
    codes,
    status: car.riding,
    speed: car.speed,
    yaw: car.yaw,
    spray: car.mud.flecks.count,
  });
}
car.enter();
run(90);
assert(car.riding && !car.transitioning);
run(90, 'KeyW');
assert(car.speed > 2 && car.mud.flecks.count > 0);
run(50, 'KeyW', 'KeyA');
assert(car.yaw > 0);
run(120, 'Space');
assert(Math.abs(car.speed) < 0.01);
run(100, 'KeyS');
assert(car.speed < -2);
run(120, 'Space');
assert(Math.abs(car.speed) < 0.01);
car.exit();
run(90);
assert(!car.riding && !car.transitioning);
console.log({
  rider,
  driving,
  samples,
  ankleMM: ankle * 1000,
  wristMM: wrist * 1000,
  sleeveHelperRadians: sleeve,
});
assert(ankle < 0.0005 && wrist < 0.0005 && sleeve < 0.00001);
