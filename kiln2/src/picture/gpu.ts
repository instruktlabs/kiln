import { readFileSync, writeFileSync } from 'node:fs';
import * as T from 'three/webgpu';
import { loadModel } from './cpu.js';
import type { Request } from './inspect.js';
import { png } from './png.js';

async function hardware() {
  const peer = 'webgpu';
  const { create, globals } = (await import(peer)) as {
    create: (flags: string[]) => GPU;
    globals: object;
  };
  Object.assign(globalThis, globals, {
    self: globalThis,
    requestAnimationFrame: (fn: FrameRequestCallback) => setTimeout(() => fn(performance.now()), 16),
    cancelAnimationFrame: clearTimeout,
  });
  const gpu = create([]);
  Object.defineProperty(globalThis, 'navigator', { value: { gpu }, configurable: true });
  const adapter = await gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (
    !adapter ||
    adapter.info.isFallbackAdapter ||
    /swiftshader|lavapipe|llvmpipe|software|microsoft basic/i.test(
      [adapter.info.vendor, adapter.info.device, adapter.info.description].join(' '),
    )
  )
    throw Error('No hardware adapter.');
  const device = await adapter.requestDevice();
  const errors: string[] = [];
  device.addEventListener('uncapturederror', (e) => errors.push(e.error.message));
  const canvas = {
    width: 1,
    height: 1,
    style: {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {},
    getContext() {
      throw Error('Only offscreen rendering is available.');
    },
  } as unknown as HTMLCanvasElement;
  const renderer = new T.WebGPURenderer({ canvas, device });
  await renderer.init();
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  return { renderer, device, errors };
}

function studio() {
  // A broad light strip and a darker earth band keep metal legible as the camera turns.
  const w = 128,
    h = 64,
    data = new Uint16Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const v = y / h,
        u = x / w;
      const level = v < 0.46 ? 0.12 : v < 0.52 ? 0.27 : v < 0.75 ? 0.65 : 0.9;
      const strip = v > 0.53 && v < 0.85 && Math.abs(u - 0.31) < 0.048 ? 1.25 : 0;
      data.set(
        [level + strip, level + strip, level * 1.04 + strip, 1].map((x) => T.DataUtils.toHalfFloat(x)),
        (y * w + x) * 4,
      );
    }
  const sky = new T.DataTexture(data, w, h, T.RGBAFormat, T.HalfFloatType);
  sky.mapping = T.EquirectangularReflectionMapping;
  sky.needsUpdate = true;
  return sky;
}

async function render(bytes: Uint8Array, { seconds, width, height, view, detail }: Request) {
  const model = await loadModel(bytes, seconds, true);
  const bounds = new T.Box3().setFromObject(model, true);
  if (bounds.isEmpty()) throw Error('No visible geometry.');
  const center = detail ? new T.Vector3(...detail.center) : bounds.getCenter(new T.Vector3()),
    size = bounds.getSize(new T.Vector3());
  const radius = size.length();
  const eye = new T.Vector3(...(view.from ?? [0.36, 0.29, 1])).normalize();
  if (!(eye.lengthSq() > 0.9)) throw Error('Choose a nonzero viewing direction.');
  const pole = Math.abs(eye.y) > 0.9999 ? new T.Vector3(0, 0, -1) : new T.Vector3(0, 1, 0);
  const right = new T.Vector3().crossVectors(pole, eye).normalize(),
    up = new T.Vector3().crossVectors(eye, right);
  const span = (v: T.Vector3) =>
    Math.abs(v.x) * size.x + Math.abs(v.y) * size.y + Math.abs(v.z) * size.z;
  const scale = detail ? 1000 : 0.82 * Math.min(width / span(right), height / span(up));
  const camera = new T.OrthographicCamera(
    (-0.5 * width) / scale,
    (0.5 * width) / scale,
    ((detail ? 0.5 : 0.48) * height) / scale,
    ((detail ? -0.5 : -0.52) * height) / scale,
    0.01 * radius,
    6 * radius,
  );
  camera.position.copy(center).addScaledVector(eye, 2 * radius);
  camera.up.copy(pole);
  camera.lookAt(center);
  const scene = new T.Scene();
  const dark = view.ground === 'dark';
  scene.background = new T.Color(dark ? 0x272b33 : 0xd2d8de);
  scene.environment = studio();
  scene.environmentIntensity = 0.58;
  const clay = new T.MeshStandardMaterial({ color: 0xb7b1a7, roughness: 0.83, side: T.DoubleSide });
  let order = 0;
  model.traverseVisible((m) => {
    if (!(m instanceof T.Mesh)) return;
    if (detail) {
      if (order++ !== detail.id) {
        m.visible = false;
        return;
      }
      if (detail.without === 'height') m.material.normalMap = null;
      if (detail.without === 'roughness') m.material.roughnessMap = null;
    }
    m.castShadow = !m.material.transparent;
    m.receiveShadow = true;
    if (view.clay) m.material = clay;
  });
  scene.add(model);
  const side = view.light === 'side';
  const sun = new T.DirectionalLight(0xffffff, side ? 4 : 3.7);
  const dir = (
    side
      ? right.clone().negate().addScaledVector(up, 0.18).addScaledVector(eye, 0.13)
      : right.clone().multiplyScalar(-0.65).addScaledVector(up, 0.9).addScaledVector(eye, 0.61)
  ).normalize();
  sun.target.position.copy(center);
  sun.position.copy(center).addScaledVector(dir, 2 * radius);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.normalBias = radius * 0.0009;
  sun.shadow.bias = -0.00015;
  sun.shadow.radius = 2;
  const extent = 0.58 * radius;
  Object.assign(sun.shadow.camera, {
    left: -extent,
    right: extent,
    top: extent,
    bottom: -extent,
    near: radius,
    far: 4 * radius,
  });
  sun.shadow.camera.updateProjectionMatrix();
  scene.add(sun, sun.target, new T.HemisphereLight(0xffffff, 0xfff8ef, 0.82));
  if (!detail && eye.y >= 0) {
    const plane = new T.Mesh(
      new T.PlaneGeometry(20 * radius, 20 * radius),
      new T.MeshStandardMaterial({ color: dark ? 0x37383d : 0xb5b3ae, roughness: 1 }),
    );
    plane.rotation.x = -Math.PI / 2;
    plane.position.set(center.x, bounds.min.y - radius * 0.0002, center.z);
    plane.receiveShadow = true;
    scene.add(plane);
  }
  const { renderer, device, errors } = await hardware();
  const target = new T.RenderTarget(width, height, { type: T.HalfFloatType, samples: 4 });
  renderer.setRenderTarget(target);
  renderer.render(scene, camera);
  const raw = await renderer.readRenderTargetPixelsAsync(target, 0, 0, width, height);
  await device.queue.onSubmittedWorkDone();
  if (errors.length) throw Error(errors.join(' '));
  const linear = new Uint16Array(raw.buffer, raw.byteOffset, width * height * 4);
  const rgb = new Uint8ClampedArray(width * height * 3);
  for (let i = 0; i < width * height; i++)
    for (let c = 0; c < 3; c++) {
      // The front-facing neutral swatches give a 0.025 reflection floor
      // and 1.025 slope in linear light. Roll into both ends without clipping.
      const x = Math.max(0, T.DataUtils.fromHalfFloat(linear[4 * i + c]));
      const y = (x < 0.04 ? 0.015 * (x / 0.04) ** (8 / 3) : x - 0.025) / 1.025;
      const v = y < 0.84 ? y : 1 - 0.16 / (1 + (y - 0.84) / 0.16);
      rgb[3 * i + c] = 255 * (v < 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
    }
  return png(width, height, new Uint8Array(rgb.buffer));
}

try {
  const image = await render(readFileSync(0), JSON.parse(process.argv[2]));
  writeFileSync(1, image);
  process.exit(0);
} catch (e) {
  writeFileSync(2, e instanceof Error ? e.message : String(e));
  process.exit(1);
}
