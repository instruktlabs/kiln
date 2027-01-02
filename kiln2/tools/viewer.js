import { MeshoptDecoder } from 'meshoptimizer';
import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const $ = (s) => document.querySelector(s);
const canvas = $('canvas'),
  nav = $('nav'),
  search = $('input'),
  status = $('output'),
  clips = $('select');
const renderer = new T.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(38, 1, 0.001, 5000),
  controls = new OrbitControls(camera, canvas);
scene.background = new T.Color(0xd9d6ce);
const key = new T.DirectionalLight(0xfff1dd, 2.35);
key.position.set(3, 6, 4);
scene.add(key, new T.HemisphereLight(0xfffaff, 0x9a8576, 2));
const manager = new T.LoadingManager();
manager.setURLModifier((url) => {
  if (!/^(blob:|data:)/.test(url)) throw Error('Use a GLB with embedded textures and buffers.');
  return url;
});
const loader = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
let model,
  mixer,
  selected,
  all = [],
  ticket = 0,
  dirty = true;
const redraw = () => {
  dirty = true;
};
controls.addEventListener('change', redraw);
function frame() {
  if (!model) return;
  const box = new T.Box3().setFromObject(model.scene),
    r = Math.max(0.01, box.getSize(new T.Vector3()).length() / 2);
  box.getCenter(controls.target);
  camera.near = r / 1000;
  camera.far = r * 100;
  camera.position
    .set(0.58, 0.35, 1)
    .normalize()
    .multiplyScalar((3.3 * r) / Math.min(camera.aspect, 1))
    .add(controls.target);
  camera.updateProjectionMatrix();
  controls.update();
  redraw();
}
new ResizeObserver(() => {
  renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
  camera.aspect = canvas.clientWidth / Math.max(canvas.clientHeight, 1);
  frame();
}).observe(canvas);
$('main button').onclick = frame;
clips.onchange = () => {
  mixer.stopAllAction();
  const clip = model.animations[+clips.value];
  if (clip) {
    mixer.clipAction(clip).reset().play();
    mixer.update(0);
  }
  redraw();
};
function dispose(root) {
  const resources = new Set();
  root.traverse((o) => {
    if (o.geometry) resources.add(o.geometry);
    if (o.skeleton) resources.add(o.skeleton);
    for (const mat of [o.material].flat().filter(Boolean)) {
      resources.add(mat);
      for (const value of Object.values(mat)) if (value?.isTexture) resources.add(value);
    }
  });
  for (const thing of resources) thing.dispose();
}
function filter() {
  const visible = all.filter((m) => m.name.toLowerCase().includes(search.value.toLowerCase()));
  nav.replaceChildren(
    ...visible.map((item) => {
      const button = document.createElement('button');
      button.textContent = item.name;
      if (item.href === selected?.href) button.setAttribute('aria-current', 'true');
      button.onclick = () => show(item);
      return button;
    }),
  );
  if (!visible.length)
    nav.textContent = all.length ? 'No matches' : 'Build a model or place a GLB here.';
}
search.oninput = filter;
async function show(item) {
  const id = ++ticket;
  selected = item;
  filter();
  status.textContent = 'Loading…';
  try {
    const response = await fetch(item.href);
    if (!response.ok) throw Error('Model unavailable');
    const result = await loader.parseAsync(await response.arrayBuffer(), '');
    if (id !== ticket) {
      dispose(result.scene);
      return;
    }
    if (model) {
      mixer.stopAllAction();
      scene.remove(model.scene);
      dispose(model.scene);
    }
    model = result;
    scene.add(model.scene);
    mixer = new T.AnimationMixer(model.scene);
    clips.replaceChildren(
      new Option('Rest pose', '-1'),
      ...model.animations.map((a, i) => new Option(a.name || 'Clip ' + (i + 1), String(i))),
    );
    clips.hidden = !model.animations.length;
    if (!clips.hidden && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      clips.value = '0';
      clips.onchange();
    }
    frame();
    status.textContent = item.name;
  } catch (e) {
    if (id === ticket) status.textContent = e.message;
  }
}
async function update() {
  try {
    const next = await (await fetch('models')).json();
    if (JSON.stringify(next) !== JSON.stringify(all)) {
      all = next;
      filter();
      const match = all.find((m) => m.href === selected?.href);
      if (match && match.changed !== selected?.changed) show(match);
      if (!match && all.length) show(all[0]);
      if (!all.length && model) {
        scene.remove(model.scene);
        dispose(model.scene);
        model = undefined;
        mixer = undefined;
        selected = undefined;
        clips.hidden = true;
        status.textContent = 'No models';
        redraw();
      }
    }
  } catch {
    status.textContent = 'Viewer disconnected. Restart kiln view.';
    return;
  }
  setTimeout(update, 2500);
}
let prev = 0;
renderer.setAnimationLoop((now) => {
  if (mixer && !clips.hidden && +clips.value >= 0) {
    mixer.update(Math.min((now - prev) / 1000, 0.1));
    redraw();
  }
  prev = now;
  if (dirty) {
    renderer.render(scene, camera);
    dirty = false;
  }
});
filter();
update();
