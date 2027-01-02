import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as T from 'three';
import { traction } from '../scenes/north-road/buggy/traction.mjs';
import { capture, mouseLook } from '../scenes/north-road/mouse.mjs';
import { canopy, frame, views } from '../scenes/north-road/oak-view.mjs';
import { choose } from '../scenes/north-road/quality.mjs';
import { stickKeys, touchDevice } from '../scenes/north-road/touch.mjs';

test('North Road look', async () => {
  const calls = [];
  const canvas = {
    requestPointerLock: async (options) => {
      calls.push(options);
      if (options) throw new DOMException('', 'NotSupportedError');
    },
  };
  assert.equal(await capture(canvas), true);
  assert.deepEqual(calls, [{ unadjustedMovement: true }, undefined]);
  assert.equal(await capture({}), false);
  let n = 0;
  assert.equal(
    await capture({
      requestPointerLock() {
        n++;
        throw new DOMException('', 'NotAllowedError');
      },
    }),
    false,
  );
  assert.equal(n, 1);
  assert.equal(await capture({ requestPointerLock() {} }), true);
});
test('North Road touch', async () => {
  assert.equal(touchDevice({ maxTouchPoints: 5 }, false, true), true);
  assert.equal(touchDevice({ maxTouchPoints: 0 }, false, false), false);
  assert.equal(touchDevice({ maxTouchPoints: 0 }, true, false), true);
  assert.deepEqual(stickKeys(0, 0, false), []);
  assert.deepEqual(stickKeys(0, -1, false), ['KeyW']);
  assert.deepEqual(stickKeys(0.8, -0.8, false), ['KeyD', 'KeyW']);
  assert.deepEqual(stickKeys(-0.6, -0.8, true), ['KeyA']);
});
test('North Road tier', async () => {
  const igpu = { vendor: 'amd', architecture: 'gcn-5' };
  const gpu = { vendor: 'nvidia', architecture: 'turing' };
  for (const [id, a, mode, budget, shadows] of [
    ['auto', gpu, 'full', 2073600, 1536],
    ['auto', igpu, 'balanced', 921600, 1024],
    ['balanced', gpu, 'balanced', 921600, 1024],
    ['full', igpu, 'full', 2073600, 1536],
    ['light', gpu, 'light', 518400, 768],
    ['wrong', {}, 'balanced', 921600, 1024],
  ]) {
    const q = choose(id, a);
    assert.equal(q.mode, mode);
    assert.equal(q.shadow, shadows);
    for (const [w, h, dpr] of [
      [1280, 720, 1],
      [1920, 1080, 1],
      [3840, 2160, 2],
      [360, 700, 3],
    ]) {
      const k = q.scale(w, h, dpr);
      assert.ok(w * h * k * k <= budget + 0.01 && k <= dpr && k > 0);
      if (w === 1280 && mode !== 'light') assert.equal(k, 1);
    }
  }
});
test('North Road explore', async () => {
  const page = readFileSync('scenes/north-road/index.html', 'utf8');
  assert.match(page, /<button [^>]*id="mode"/);
  const { explorer } = await import('../scenes/north-road/explore.mjs');
  const camera = new T.PerspectiveCamera();
  camera.position.set(0, 1, -7);
  camera.lookAt(0, 1, 0);
  const fly = explorer(camera, () => 0);
  fly.enter();
  fly.key('KeyW', true);
  fly.step(0.1);
  assert(camera.position.z > -7);
  fly.key('KeyE', true);
  fly.step(0.1);
  assert(camera.position.y > 1);
  fly.clear();
  fly.key('KeyQ', true);
  for (let i = 0; i < 100; i++) fly.step(0.1);
  assert(camera.position.y >= 0.25);
  fly.clear();
  fly.drag(100, -2000);
  fly.key('KeyW', true);
  fly.step(0.1);
  assert(camera.position.y > 0.25);
  fly.leave();
  const saved = camera.position.clone();
  fly.enter();
  fly.step(0.1);
  assert(saved.distanceTo(camera.position) < 1e-6);
});
test('North Road oct', async () => {
  for (let i = 0; i < 49; i++) {
    const camera = frame(i);
    const q = views(camera.direction);
    assert(q.find((v) => v.id === i && v.weight > 0.999));
  }
  for (let i = 0; i < 400; i++) {
    const d = new T.Vector3(Math.cos(i), i % 17, Math.sin(i)).normalize();
    const q = views(d);
    assert.equal(q.length, 3);
    assert(q.every((v) => v.id >= 0 && v.id < 49 && v.weight >= 0));
    assert(Math.abs(q.reduce((a, b) => a + b.weight, 0) - 1) < 1e-6);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute([2, 5, 2, 2, 5, 2], 3));
  g.setAttribute('normal', new T.Float32BufferAttribute([1, 0, 0, -1, 0, 0], 3));
  canopy(g);
  const a = new T.Vector3().fromBufferAttribute(g.attributes.normal, 0),
    b = new T.Vector3().fromBufferAttribute(g.attributes.normal, 1);
  assert(a.distanceTo(b) < 1e-6, 'the same leaf should be lit identically from both sides');
  assert(a.dot(b) > 0.72 && a.y > 0.38 && b.y > 0.38);
});
test('North Road traction', async () => {
  for (const mud of [false, true]) {
    let old = 0,
      next = 0;
    for (let i = 0; i < 480; i++) {
      const accel = (v) =>
        Math.max(-9.81 * (mud ? 0.42 : 1.08), Math.min(9.81 * (mud ? 0.42 : 1.08), v * 4));
      old += accel(1.65 - old * (mud ? 0.46 : 0.06) - 0.002 * old * old) / 120;
      next += accel(traction(next, next, 1, 0, mud)) / 120;
    }

    assert(next > old * 1.2);
    if (mud) assert(next < 11);
    assert(traction(next, next, 1, 1, mud) < 0);
    assert(traction(next, next, 0, 0, mud) < 0);
    assert(traction(0, 0, -1, 0, mud) < 0);
  }
});

test('the scabbard clears the coat between clips and meets the sword during transfer', async () => {
  const { carrierWeight } = await import('../scenes/north-road/garments.js');
  for (const clip of ['stand', 'walk', 'run', 'guard', 'cut', 'slash', 'walk armed', 'run armed']) {
    assert.equal(carrierWeight(clip, 0), 1);
  }
  for (const [clip, duration, take] of [
    ['to arms', 3.6, 1.1],
    ['sheathe', 2.9, 1.9],
  ]) {
    assert.equal(carrierWeight(clip, 0), 1);
    assert.equal(carrierWeight(clip, duration), 1);
    assert.equal(carrierWeight(clip, take), 0);
    for (let i = 1; i < duration * 60; i++) {
      const jump = Math.abs(carrierWeight(clip, i / 60) - carrierWeight(clip, (i - 1) / 60));
      assert(jump * 0.081 < 0.005);
    }
  }
});

test('atlas cell stays constant through perspective interpolation at every row boundary', async () => {
  const { tile } = await import('../scenes/north-road/oak-view.mjs');
  // Apply Float32 precision and the shader arithmetic to each varying.
  const scalar = (n) => ({
    n: Math.fround(n),
    round() {
      return scalar(Math.round(this.n));
    },
    floor() {
      return scalar(Math.floor(this.n));
    },
    add(v) {
      return scalar(this.n + v);
    },
    div(v) {
      return scalar(this.n / v);
    },
    mul(v) {
      return scalar(this.n * v);
    },
    sub(v) {
      return scalar(this.n - v.n);
    },
  });
  for (let id = 0; id < 49; id++) {
    for (const delta of [-0.00001, 0, 0.00001]) {
      const [x, y] = tile(scalar(id + delta));
      assert.equal(x.n, id % 7);
      assert.equal(y.n, Math.floor(id / 7));
    }
  }
});
test('the live panel is cut on an even grain, including the sword side', async () => {
  const { panel } = await import('../scenes/north-road/yoke.js');
  for (let x = 0; x <= 24; x++) {
    const hit = panel(x / 24, 1);
    const opposite = panel(1 - x / 24, 1);
    assert(Math.abs(hit.y - opposite.y) < 0.002);
    assert(Math.abs(hit.x + opposite.x) < 0.002);
    for (let y = 11; y <= 30; y++) {
      const lower = panel(x / 24, y / 30);
      assert(lower.y < panel(x / 24, (y - 1) / 30).y);
    }
  }
});

test('the resting hand turns around its contact on the scabbard without stretching the arm', async () => {
  const { restGrip } = await import('../scenes/north-road/garments.js');
  const hand = new T.Quaternion().setFromUnitVectors(
    new T.Vector3(1, 0, 0),
    new T.Vector3(-0.21, 0.13, 0.97).normalize(),
  );
  const wrist = new T.Vector3(0.31, 0.015, 0.055),
    elbow = new T.Vector3(0.281, 0.155, -0.156);
  const hold = new T.Vector3(0.258, 0.026, 0.107);
  const local = hold.clone().sub(wrist).applyQuaternion(hand.clone().invert());
  const angle = () => new T.Vector3(1, 0, 0).applyQuaternion(hand).angleTo(wrist.clone().sub(elbow));
  const old = angle();
  restGrip(hand, wrist, elbow, hold, 0);
  assert(Math.abs(old - angle()) < 1e-6);
  restGrip(hand, wrist, elbow, hold, 1);
  assert(angle() < 0.4);
  assert(local.applyQuaternion(hand).add(wrist).distanceTo(hold) < 1e-6);
});

test('travel follows the camera while the knight is still turning', async () => {
  const { travelDirection } = await import('../scenes/north-road/rider/playback.js');
  const v = new T.Vector3(),
    body = new T.Group();
  for (const angle of [Math.PI / 2, Math.PI, -1.2]) {
    const forward = new T.Vector3(Math.sin(angle), 0, Math.cos(angle));
    const left = new T.Vector3(Math.cos(angle), 0, -Math.sin(angle));
    for (const [x, z] of [
      [0, 1],
      [1, 0],
      [-1, 1],
      [0, -1],
    ]) {
      body.rotation.y = 0;
      const expected = forward.clone().multiplyScalar(z).addScaledVector(left, x).normalize();
      travelDirection(v, body, x, z, angle, 1 / 60);
      assert(v.distanceTo(expected) < 1e-6);
      assert(Math.abs(body.rotation.y) <= 8 / 60 + 1e-6);
    }
  }
});
test('the original knight cape hangs close behind the hips, with a free moving hem', async () => {
  const { panel, fall } = await import('../scenes/north-road/rider/yoke.js');
  const rest = panel(0.5, 1),
    update = fall([{ i: 0, v: 1, rest }]),
    out = new Float32Array(3),
    p = new T.Vector3();
  let min = 0,
    max = -1;
  for (let i = 0; i < 180; i++) {
    update.tick(1 / 60, 0);
    update(out, p, p);
    min = Math.min(min, out[2]);
    max = Math.max(max, out[2]);
  }
  assert(min > -0.315 && max < -0.185, [min, max].join(' '));
  assert(max - min > 0.025);
});

test('capturing the mouse preserves held movement, leaving capture clears it', () => {
  const doc = new EventTarget(),
    canvas = new EventTarget(),
    button = new EventTarget();
  canvas.ownerDocument = doc;
  button.setAttribute = () => {};
  const old = globalThis.window;
  globalThis.window = new EventTarget();
  let clears = 0;
  try {
    mouseLook(
      canvas,
      button,
      () => {},
      () => {},
      () => clears++,
    );
    doc.pointerLockElement = canvas;
    doc.dispatchEvent(new Event('pointerlockchange'));
    assert.equal(clears, 0);
    doc.pointerLockElement = null;
    doc.dispatchEvent(new Event('pointerlockchange'));
    assert.equal(clears, 1);
  } finally {
    if (old === undefined) delete globalThis.window;
    else globalThis.window = old;
  }
});

test('garment posing drops only inactive trailing morphs without discarding a late influence', async () => {
  const { activeMorphs } = await import('../scenes/north-road/kernels.js');
  assert.equal(activeMorphs([0, 0, 0]), 0);
  assert.equal(activeMorphs([0.2, 0, -0.1, 0, 0]), 3);
  assert.equal(activeMorphs([0, 0, 1e-9]), 3);
});
