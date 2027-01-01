import { touchControls, touchDevice } from './touch.mjs';

const touch = touchDevice(
  navigator,
  matchMedia('(pointer:coarse)').matches,
  Math.min(innerWidth, innerHeight) < 860,
);
document.documentElement.classList.toggle('touch', touch);

import * as T from 'three';
import { explorer } from './explore.mjs';
import { loadModels } from './loading.js';
import { mouseLook } from './mouse.mjs';
import { choose } from './quality.mjs';

if (!navigator.gpu) throw Error('Open this scene in a WebGPU browser on localhost or HTTPS.');
const visuals = new URLSearchParams(location.search);
const oakMaps =
  visuals.has('bare') || visuals.has('simple') || visuals.has('field')
    ? []
    : Promise.all(
        ['oct-0', 'oct-1', 'oct-2', 'shade'].map((name) =>
          new T.TextureLoader().loadAsync(new URL(`./oaks/${name}.webp`, import.meta.url).href),
        ),
      );
const assets = loadModels(window.loading);
const clocksPending = fetch('./clocks.json').then((r) => {
  if (!r.ok) throw Error('Could not load knight motion timing.');
  return r.json();
});

import { ENV, EXPOSURE, land, skyPicture, sunLamp } from './outdoors.js';

const state = document.querySelector('output');
window.addEventListener('unhandledrejection', (e) => (state.textContent = e.reason.message));
const renderer = new T.WebGPURenderer({ antialias: true });
const [models, clocks, oakTextures] = await Promise.all([
  assets,
  clocksPending,
  oakMaps,
  renderer.init(),
]);
if (!renderer.backend.isWebGPUBackend)
  throw Error('WebGPU is unavailable. Check hardware acceleration in your browser.');
const quality = choose(
  new URLSearchParams(location.search).get('quality') ?? (touch ? 'light' : null),
  renderer.backend.device.adapterInfo,
);
document.body.prepend(renderer.domElement);
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = EXPOSURE;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(39, 1, 0.04, 340);
function fit() {
  renderer.setPixelRatio(quality.scale(innerWidth, innerHeight, devicePixelRatio));
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
fit();
addEventListener('resize', fit);
const asset = models.get('knight-full.glb');
window.loading('Fitting armour and cloth', 83);
const direction = new T.Vector3(0.46, 0.74, -0.55).normalize(),
  sun = sunLamp(T);
sun.shadow.mapSize.set(quality.shadow, quality.shadow);
sun.shadow.radius = 1.7;
Object.assign(sun.shadow.camera, { left: -14, right: 14, bottom: -14, top: 14, far: 85 });
sun.shadow.camera.updateProjectionMatrix();
sun.shadow.bias = -0.00008;
scene.background = scene.environment = skyPicture(T, direction, 512, 256);
scene.environmentIntensity = ENV;
scene.fog = new T.Fog(0xb6c3ce, 36, 169);
const field = land(T, 512);
field.children.slice(1).forEach((m) => {
  field.remove(m);
});
scene.add(sun, sun.target, field);
const { scene: body, animations } = asset;
scene.add(body);
body.traverse((m) => {
  if (m.isMesh) {
    m.castShadow = !m.material.transmission;
    m.receiveShadow = true;
    m.frustumCulled = false;
    m.visible = !/under_?cloth/i.test(m.name);
  }
});
const mixer = new T.AnimationMixer(body),
  clips = new Map(animations.map((c) => [c.name, c]));
const get = (n) => body.getObjectByName(n),
  hips = get('hips'),
  hook = get('hook'),
  blade = get('held_1'),
  palm = get('right_palm');

import { clothes } from './fast.js';
import { footing } from './feet.js';
import { carrier } from './garments.js';

const fitCarrier = carrier(body);
const feet = footing(body);
const cloth = await clothes(body);
const relative = (a, b) => a.matrixWorld.clone().invert().multiply(b.matrixWorld);
function sample(name, time) {
  mixer.stopAllAction();
  const a = mixer.clipAction(clips.get(name));
  a.reset().play();
  a.paused = true;
  a.time = Math.min(time, a.getClip().duration - 0.000001);
  mixer.update(0);
  body.updateMatrixWorld(true);
}
sample('stand', 0);
const stowed = relative(hook, blade);
sample('to arms', 1.1);
const held = relative(palm, blade);

import { bladePoints, world } from './world.js';

const endpoints = bladePoints(body, blade, palm);
const local = new T.Matrix4();
function constrain(hand) {
  const anchor = hand ? palm : hook;
  local
    .copy(blade.parent.matrixWorld)
    .invert()
    .multiply(anchor.matrixWorld)
    .multiply(hand ? held : stowed);
  local.decompose(blade.position, blade.quaternion, blade.scale);
  blade.updateMatrixWorld(true);
}
let yaw = 0.012,
  pitch = 0.085,
  radius = 7.35,
  armed = false,
  clip = 'stand',
  time = 0,
  distance = 0,
  phase = 0,
  queue = [],
  busy = false;
const keys = new Set(),
  canvas = renderer.domElement;
state.textContent = 'Opening the gate';
window.loading('Placing the town and the crowd', 86);
const env = await world(
  { models, scene, camera, renderer, body, keys, oakMaps: oakTextures, sun },
  field,
);
const { castle, buggy, crowd } = env;
const isSeated = () => !!(buggy?.riding || buggy?.transitioning);
const slider = document.querySelector('#population input');
if (!crowd) slider.parentNode.remove();
else {
  slider.value = String(crowd.stats().count);
  slider.oninput = () => {
    crowd.setCount(slider.valueAsNumber);
    document.getElementById('total').textContent = slider.value;
  };
  slider.onchange = () => slider.blur();
  slider.onpointerup = () => slider.blur();
}
const pad = touch
  ? touchControls((code, held) => {
      if (fly.active) fly.key(code, held);
      else if (held) keys.add(code);
      else keys.delete(code);
    }, order)
  : null;
const help = document.getElementById('help');
const fly = explorer(camera, env.ctx.ground);
const mode = document.getElementById('mode'),
  footer = document.querySelector('footer'),
  normalHelp = footer.innerHTML;
const exploreHelp =
  '<span><b>WASD</b> Fly</span><span><b>Q / E</b> Down / up</span><span><b>Shift</b> Faster</span><span><b>Mouse</b> Click to capture · drag to look</span><span><b>Wheel</b> Speed</span><span><b>P</b> Stats</span>';
function changeMode() {
  if (mode.disabled) return;
  pad?.clear();
  mouse.cancel();
  keys.clear();
  queue.length = 0;
  mounting = false;
  if (fly.active) fly.leave();
  else {
    fly.enter();
    body.visible = true;
  }
  env.ctx.exploring = fly.active;
  mode.querySelector('span').textContent = fly.active ? 'Control knight' : 'Explore scene';
  updateHelp();
  mode.blur();
  aim();
}
mode.onclick = changeMode;
let exiting = false,
  mounting = false,
  carCamera = 0;
const captureButton = document.getElementById('capture');
function clearInput() {
  pad?.clear();
  fly.clear();
  keys.clear();
  queue.length = 0;
}
const mouse = mouseLook(
  canvas,
  captureButton,
  (dx, dy) => {
    if (fly.active) fly.drag(dx, dy);
    else {
      yaw -= dx * 0.004;
      pitch = T.MathUtils.clamp(pitch + dy * 0.004, -0.05, 1.32);
    }
  },
  () => {
    if (!fly.active) order('cut');
  },
  clearInput,
);
function updateHelp() {
  footer.innerHTML = fly.active ? exploreHelp : normalHelp;
  if (mouse.locked()) {
    const hint = [...footer.children].find((x) => x.textContent.startsWith('Mouse'));
    if (hint)
      hint.innerHTML = fly.active
        ? '<b>Mouse</b> Look around · Esc releases'
        : '<b>Mouse</b> Look · click to cut · Esc releases';
  }
}
document.addEventListener('pointerlockchange', updateHelp);
canvas.onwheel = (e) => {
  if (fly.active) fly.wheel(e.deltaY);
  else radius = T.MathUtils.clamp(radius + e.deltaY * 0.003, 1.2, 9);
};
function order(action) {
  if (action === 'use') {
    if (buggy?.transitioning || mounting) return;
    if (buggy?.riding) {
      exiting = true;
      return;
    }
    if (env.near()) {
      mounting = true;
      queue = [];
      return;
    }
    castle?.interact(body.position);
    return;
  }
  if (!isSeated() && !mounting && queue.length < 3) queue.push(action);
}
addEventListener('keydown', (e) => {
  if (e.target === slider && e.code.startsWith('Arrow')) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.code === 'Escape' && mouse.locked()) {
    document.exitPointerLock();
    return;
  }
  if (e.code === 'KeyV' || (fly.active && e.code === 'Escape')) {
    if (!e.repeat) changeMode();
    return;
  }
  if ((e.target === mode || e.target === captureButton) && ['Enter', 'Space'].includes(e.code)) return;
  if (fly.active) {
    fly.key(e.code, true);
    return;
  }
  keys.add(e.code);
  if (e.repeat) return;
  const k = { KeyE: 'use', KeyR: 'toggle', KeyJ: 'cut', KeyK: 'slash' }[e.code];
  if (k) order(k);
});
addEventListener('keyup', (e) => {
  fly.key(e.code, false);
  keys.delete(e.code);
});

const down = (...codes) => +codes.some((k) => keys.has(k));
const vec = new T.Vector3(),
  target = new T.Vector3(),
  up = new T.Vector3(0, 1, 0);
const joints = [];
body.traverse((b) => {
  if (b.isBone && b !== blade) joints.push({ b, q: new T.Quaternion(), p: new T.Vector3() });
});
let fade = 0;
function start(name, lock = false) {
  if (name !== clip || lock) {
    for (const j of joints) {
      j.q.copy(j.b.quaternion);
      j.p.copy(j.b.position);
    }
    fade = 0.19;
    clip = name;
    time = 0;
    busy = lock;
    state.textContent = name;
  }
}
function step(dt) {
  if (fly.active) fly.step(dt);
  if (busy && time >= clips.get(clip).duration - 1e-6) {
    if (clip === 'to arms') armed = true;
    if (clip === 'sheathe') armed = false;
    busy = false;
  }
  if (mounting && !busy) {
    if (armed) start('sheathe', true);
    else {
      mounting = false;
      if (env.near()) buggy.enter();
    }
  }
  const riding = isSeated();
  castle?.update(dt, { position: body.position });
  if (exiting) {
    keys.delete('KeyW');
    keys.delete('KeyS');
    keys.delete('ArrowUp');
    keys.delete('ArrowDown');
  }
  const auto = (exiting || (fly.active && riding)) && !keys.has('Space');
  if (auto) keys.add('Space');
  buggy?.update(dt, { position: body.position });
  if (auto) keys.delete('Space');
  if (exiting && Math.abs(buggy.speed) < 0.12) {
    exiting = false;
    buggy.exit();
  }
  if (!busy && !riding && queue.length) {
    const action = queue.shift();
    if (action === 'toggle') start(armed ? 'sheathe' : 'to arms', true);
    else if (!armed) {
      queue.unshift(action);
      start('to arms', true);
    } else start(action, true);
  }
  const x = down('KeyA', 'ArrowLeft') - down('KeyD', 'ArrowRight'),
    z = down('KeyW', 'ArrowUp') - down('KeyS', 'ArrowDown');
  const moving = !riding && !busy && (x || z),
    run = !!down('ShiftLeft', 'ShiftRight');
  if (!busy)
    start(moving ? (run ? 'run' : 'walk') + (armed ? ' armed' : '') : armed ? 'guard' : 'stand');
  const clock = clocks[clip],
    duration = clips.get(clip).duration;
  let travel = 0;
  if (moving) {
    vec.set(x, 0, z).normalize().applyAxisAngle(up, yaw);
    const angle = Math.atan2(vec.x, vec.z) - body.rotation.y;
    body.rotation.y += T.MathUtils.clamp(Math.atan2(Math.sin(angle), Math.cos(angle)), -8 * dt, 8 * dt);
    const stride = run ? 2.31 : 1.431;
    const before = phase;
    const s = phase * (clock.seconds.length - 1),
      i = Math.floor(s);
    time = T.MathUtils.lerp(clock.seconds[i], clock.seconds[i + 1], s - i);
    const lap = (time + dt) / duration;
    time = (time + dt) % duration;
    const index = Math.max(
      0,
      clock.seconds.findLastIndex((t) => t <= time),
    );
    phase =
      (index + (time - clock.seconds[index]) / (clock.seconds[index + 1] - clock.seconds[index])) /
      (clock.seconds.length - 1);
    travel = stride * phase;
    const covered = stride * (phase - before + Math.floor(lap));
    const to = env.travel(body.position, body.position.clone().addScaledVector(vec, covered));
    const actual = Math.hypot(to.x - body.position.x, to.z - body.position.z);
    if (actual < covered && covered > 1e-7) {
      phase = (before + actual / stride) % 1;
      const f = phase * (clock.seconds.length - 1),
        j = Math.floor(f);
      time = T.MathUtils.lerp(clock.seconds[j], clock.seconds[j + 1], f - j);
      travel = stride * phase;
    }
    distance += actual;
    body.position.copy(to);
  } else time = busy ? Math.min(duration, time + dt) : (time + dt) % duration;
  feet.reset();
  sample(clip, time);
  hips.position.z -= travel;
  if (fade > 0) {
    fade = Math.max(0, fade - dt);
    const w = T.MathUtils.smoothstep(fade, 0, 0.19);
    for (const j of joints) {
      j.b.quaternion.slerp(j.q, w);
      if (j.b === hips) hips.position.lerp(j.p, w);
    }
  }
  body.updateMatrixWorld(true);
  if (riding) buggy.pose(body, dt);
  else fitCarrier(clip, time);
  constrain(clip === 'to arms' ? time >= 1.1 : clip === 'sheathe' ? time < 1.9 : armed);
  if (!riding) feet.fix(dt || 1 / 60);
  cloth.update(dt, moving ? (run ? 2.97 : 1.35) : 0, riding && buggy.folds);
  if (riding) buggy.cloth?.(cloth);
  if (riding && !mouse.aiming) {
    const a = buggy.yaw - yaw;
    yaw += Math.atan2(Math.sin(a), Math.cos(a)) * (1 - Math.exp(-dt * 3));
  }
  carCamera = T.MathUtils.damp(carCamera, riding ? 1 : 0, 4, dt);
  const hit = clock.marks.hit;
  const frame = {
    position: body.position,
    yaw: body.rotation.y,
    clip,
    time,
    armed,
    hit: !!hit && time >= hit[0] && time <= hit[1],
    blade: endpoints(),
    riding,
    buggy,
  };
  aim();
  if (dt) {
    crowd?.update(dt, frame);
    env.ctx.terrain?.update(dt, frame);
  }
  pad?.update(fly.active, riding, armed, env.near() ? 'Drive' : env.crossing() ? 'Bridge' : 'Use');
  if (fly.active) {
    state.textContent = `Free camera · ${fly.speed.toFixed(1)} m/s`;
    help.textContent = '';
    return;
  }
  help.textContent = riding
    ? 'W  Gas    ·    S  Reverse    ·    A/D  Steer    ·    Space  Brake    ·    F  Recover    ·    E  Stop and exit'
    : env.near()
      ? 'E   Drive buggy'
      : env.crossing()
        ? castle?.bridgeOpen
          ? 'E   Raise bridge'
          : 'E   Lower bridge'
        : '';
  state.textContent = riding
    ? exiting
      ? 'Braking'
      : `${Math.round(Math.abs(buggy.speed) * 3.6)} km/h`
    : clip;
}
function aim() {
  if (fly.active) {
    body.visible = true;
    camera.getWorldDirection(vec);
    target.copy(camera.position).addScaledVector(vec, 9);
    sun.target.position.copy(target);
    sun.position.copy(target).addScaledVector(direction, 45);
    return;
  }
  target.copy(body.position);
  if (buggy) target.lerp(buggy.position, carCamera);
  target.y += 1.02;
  camera.position
    .set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch))
    .multiplyScalar(radius + 2 * carCamera)
    .add(target);
  camera.position.y += 0.9 * carCamera;
  env.shorten(target, camera.position);
  const room = camera.position.distanceTo(target);
  const blocked = room + 0.01 < radius + carCamera * 2;
  const close = blocked && room < 1.92 && carCamera < 0.12;
  body.visible = !close;
  if (close) {
    camera.position.copy(target);
    camera.position.y += 0.62;
    target
      .copy(camera.position)
      .add(vec.set(Math.sin(yaw), -Math.tan(Math.min(pitch, 0.95)), Math.cos(yaw)));
  }
  const fov = close ? 68 : blocked ? 39 + 24 * (1 - T.MathUtils.smoothstep(room, 1.92, 3.7)) : 39;
  if (camera.fov !== fov) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }
  camera.lookAt(target);
  camera.updateMatrixWorld();
  sun.target.position.copy(body.position);
  sun.position.copy(target).addScaledVector(direction, 45);
}

import { meter as startMeter } from './stats.js';

const meter = startMeter(renderer, env);
function draw() {
  renderer.info.reset();
  aim();
  env.ctx.wood?.update();
  renderer.render(scene, camera);
}
const arrival = new URLSearchParams(location.search).get('start');
if (arrival === 'market') {
  body.position.set(0, 0, 48);
  pitch = 0.17;
  radius = 6.4;
}
if (arrival === 'bridge') {
  body.position.set(0, 0, 23.5);
  pitch = 0.2;
}
if (arrival === 'wood') {
  body.position.set(6, env.ctx.ground(6, 4), 4);
  pitch = 0.23;
  yaw = 1.2;
}
state.textContent = 'stand';
let last = performance.now();
step(0);
aim();
env.ctx.wood?.update();
performance.mark('placed');
window.loading('Warming shaders', 91);
await renderer.compileAsync(scene, camera);
performance.mark('compiled');
window.loading('Lighting the road', 98);
draw();
await renderer.backend.device.queue.onSubmittedWorkDone();
await new Promise(requestAnimationFrame);
draw();
await renderer.backend.device.queue.onSubmittedWorkDone();
performance.mark('playable');
slider.disabled = captureButton.disabled = mode.disabled = false;
if (new URLSearchParams(location.search).has('explore')) changeMode();
window.arrive();
last = performance.now();
window.game = {
  version: T.REVISION,
  quality: quality.mode,
  meter,
  env,
  view: (a, p, r) => {
    yaw = a;
    pitch = p;
    radius = r;
  },
  status: () => ({
    exploring: fly.active,
    clip,
    time,
    armed,
    distance,
    position: body.position.toArray(),
    riding: isSeated(),
    bridge: castle?.bridgeOpen,
    gpu: renderer.backend.isWebGPUBackend === true,
  }),
  body,
  renderer,
  step,
  draw,
  cloth,
  orbit: (d) => (yaw += d),
};
renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.1, Math.max(0, (now - last) * 0.001));
  last = now;
  const t = performance.now();
  step(dt);
  const u = performance.now();
  draw();
  meter.tick(now, u - t, performance.now() - u);
});
