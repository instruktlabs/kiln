import { MeshoptDecoder } from 'meshoptimizer';
import * as T from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const views = {
  knight: [0.5, 0.04, 1],
  buggy: [1, 0.51, 1.6],
  oak: [-0.5, 0.17, 1],
  zombies: [-0.36, 0.12, 1],
  castle: [-0.54, 0.56, -1],
};
export async function photos(names) {
  const out = {},
    renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(1080, 864);
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.91;
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const pmrem = new T.PMREMGenerator(renderer),
    room = new RoomEnvironment();
  const lighting = pmrem.fromScene(room, 0.04);
  for (const name of names) {
    const { scene: root, animations } = await loader.loadAsync('./' + name + '.glb');
    const scene = new T.Scene();
    scene.environment = lighting.texture;
    scene.environmentIntensity = 0.66;
    scene.background = new T.Color('#dfdcd1');
    const sun = new T.DirectionalLight('#fff1d6', 2.3),
      fill = new T.HemisphereLight('#e2ebff', '#877466', 0.85);
    sun.position.set(-4, 6, 5);
    scene.add(root, sun, fill);
    if (name === 'knight' || name === 'zombies') {
      const mixer = new T.AnimationMixer(root);
      const clip = animations.find((c) => c.name === 'stand') ?? animations[0];
      mixer.clipAction(clip).play();
      mixer.setTime(0.35);
    }
    root.updateMatrixWorld(true);
    const bounds = new T.Box3().setFromObject(root, true);
    if (bounds.isEmpty()) throw Error('No visible ' + name);
    const camera = new T.OrthographicCamera(-1.25, 1.25, 1, -1, 0.01, 2000);
    const at = bounds.getCenter(new T.Vector3());
    camera.position.copy(at).addScaledVector(new T.Vector3(...views[name]).normalize(), 350);
    camera.lookAt(at);
    camera.updateMatrixWorld(true);
    // Fit using the posed vertices, including the actual reach of the sword and branches.
    const projected = new T.Box3(),
      v = new T.Vector3();
    root.traverseVisible((o) => {
      if (!o.isMesh) return;
      const p = o.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) {
        o.getVertexPosition(i, v).applyMatrix4(o.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
        projected.expandByPoint(v);
      }
    });
    const center = projected.getCenter(new T.Vector3()),
      size = projected.getSize(new T.Vector3());
    const h = Math.max(size.x / 1.25, size.y) * 0.569;
    camera.left = center.x - 1.25 * h;
    camera.right = center.x + 1.25 * h;
    camera.top = center.y + h;
    camera.bottom = center.y - h;
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
    out[name] = renderer.domElement.toDataURL('image/webp', 0.91);
    root.traverse((o) => {
      if (o.isMesh) {
        o.geometry.dispose();
        o.material.dispose();
      }
    });
  }
  room.dispose();
  lighting.dispose();
  pmrem.dispose();
  renderer.dispose();
  return out;
}
