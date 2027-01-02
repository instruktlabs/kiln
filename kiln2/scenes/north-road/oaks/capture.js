import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { groves, height } from '../layout.mjs';
import { canopy, frame } from '../oak-view.mjs';
import { ENV, skyPicture } from '../outdoors.js';
export async function capture(inputs, snapshot = (renderer) => renderer.domElement) {
  const ctx = { trees: groves(), ground: height };
  const renderer = new T.WebGPURenderer({ alpha: true, antialias: true });
  await renderer.init();
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = T.ACESFilmicToneMapping;
  const scene = new T.Scene();
  scene.environment = skyPicture(T, new T.Vector3(0.46, 0.74, -0.55).normalize(), 512, 256);
  scene.environmentIntensity = ENV;
  const sun = new T.DirectionalLight('#ffe2b8', 4.6);
  sun.position.set(0.46, 0.74, -0.55);
  scene.add(sun, sun.target);
  const cam = new T.OrthographicCamera(-9, 9, 9, -9, 0.01, 60),
    center = new T.Vector3(0, 5, 0);
  renderer.setSize(160, 160, false);
  const atlas = document.createElement('canvas'),
    pen = atlas.getContext('2d', { willReadFrequently: true });
  atlas.width = atlas.height = 7 * 160;
  const grove = new T.Scene();
  grove.background = new T.Color(0xffffff);
  const loader = new GLTFLoader();
  const bakeOak = async (k) => {
    const { scene: oak } = await loader.parseAsync(
      Uint8Array.from(atob(inputs[k]), (c) => c.charCodeAt(0)).buffer,
      '',
    );
    oak.traverse((obj) => {
      if (!obj.isMesh) return;
      const m = obj.material;
      if (m.alphaTest) canopy(obj.geometry);
      m.normalMap = null;
      m.roughness = 0.91;
      const silhouette = new T.MeshBasicMaterial({
        color: 0,
        map: m.map,
        alphaTest: m.alphaTest,
        side: T.DoubleSide,
      });
      const list = ctx.trees.filter((_, i) => i % 3 === k);
      const batch = new T.InstancedMesh(obj.geometry, silhouette, list.length);
      list.forEach(([x, z, s, yaw], i) => {
        batch.setMatrixAt(
          i,
          new T.Matrix4()
            .makeRotationY(yaw)
            .scale(new T.Vector3(s, s, s))
            .setPosition(x, ctx.ground(x, z) - 0.048, z),
        );
      });
      grove.add(batch);
    });
    pen.clearRect(0, 0, atlas.width, atlas.height);
    scene.add(oak);
    for (let i = 0; i < 49; i++) {
      const { direction, up } = frame(i);
      cam.position.copy(center).addScaledVector(direction, 26);
      cam.up.copy(up);
      cam.lookAt(center);
      renderer.render(scene, cam);
      pen.drawImage(await snapshot(renderer), (i % 7) * 160, Math.floor(i / 7) * 160);
    }
    scene.remove(oak);
    const pixels = pen.getImageData(0, 0, 160, 160).data;
    if (pixels[3] > 0 || !pixels.some((v, j) => j % 4 === 3 && v === 255))
      throw Error('alpha missing on tree ' + k + ' corner ' + pixels[3]);
    return atlas.toDataURL('image/webp', 0.9);
  };
  const shadowBake = async () => {
    const C = new T.OrthographicCamera(-106, 106, 106, -106, 0.1, 200);
    C.position.set(0, 100, 23);
    C.up.set(0, 0, -1);
    C.lookAt(0, 0, 23);
    C.coordinateSystem = renderer.coordinateSystem;
    C.updateProjectionMatrix();
    const m = C.projectionMatrix.elements;
    m[8] = -0.46 / 0.74 / 106;
    m[9] = -0.55 / 0.74 / 106;
    m[12] = 100 * m[8];
    m[13] = 100 * m[9];
    C.projectionMatrixInverse.copy(C.projectionMatrix).invert();
    renderer.setSize(3072, 3072, false);
    renderer.render(grove, C);
    atlas.width = atlas.height = 2048;
    pen.imageSmoothingQuality = 'high';
    pen.filter = 'blur(0.86px)';
    pen.drawImage(await snapshot(renderer), 0, 0, 2048, 2048);
    const data = atlas.toDataURL('image/webp', 0.92);
    renderer.dispose();
    return data;
  };

  return [await bakeOak(0), await bakeOak(1), await bakeOak(2), await shadowBake()];
}
