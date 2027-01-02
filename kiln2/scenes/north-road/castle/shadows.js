import { DirectionalLight } from 'three';
import { BasicShadowFilter, Fn, mix, PCFShadowFilter, shadow, smoothstep } from 'three/tsl';

// Layer 0 belongs to walking characters and vehicles. The main camera sees
// all three groups, while each light-space depth pass sees just its casters.
const TOWN = 1,
  BRIDGE = 2,
  EXPLICIT = 3;

function fixedMap(direction, layer, y, z, half, pixels) {
  // Used for projection only. Never add extra illumination to the scene.
  const light = new DirectionalLight();
  light.castShadow = true;
  light.target.position.set(0, y, z);
  light.position.copy(light.target.position).addScaledVector(direction, 84);
  light.updateMatrixWorld();
  light.target.updateMatrixWorld();
  const map = light.shadow;
  Object.assign(map.camera, {
    left: -half,
    right: half,
    top: half,
    bottom: -half,
    near: 1,
    far: 170,
  });
  map.camera.updateProjectionMatrix();
  map.camera.layers.set(layer);
  map.mapSize.set(pixels, pixels);
  map.normalBias = (half * 1.3) / pixels;
  map.bias = -0.00005;
  map.radius = 1.1;
  map.autoUpdate = false;
  map.needsUpdate = true;
  return light;
}

export function cacheTown({ camera, sun, direction }, root, leaf, links) {
  // The 96 m square includes the full projected silhouette of the towers,
  // walls and houses, with margin for filtering independently of the camera.
  const high = sun.shadow.mapSize.x >= 1536;
  const town = fixedMap(direction, TOWN, 7, 67, 48, high ? 3072 : 2048);
  const bridge = fixedMap(direction, BRIDGE, 4, 32, 9, 512);
  bridge.shadow.filterNode = BasicShadowFilter;
  root.traverse((o) => {
    if (o.isMesh && o.castShadow) o.layers.set(TOWN);
  });
  leaf.traverse((o) => {
    if (o.isMesh) o.layers.set(BRIDGE);
  });
  links.layers.set(BRIDGE);
  camera.layers.enable(TOWN);
  camera.layers.enable(BRIDGE);
  // Three copies the view mask into a layer-0-only shadow camera. Reserve
  // an empty bit to keep the moving pass independent of the view mask.
  sun.shadow.camera.layers.enable(EXPLICIT);
  sun.shadow.filterNode = Fn(({ depthTexture, shadowCoord, shadow, depthLayer }) => {
    const inputs = { depthTexture, shadowCoord, shadow, depthLayer };
    const p = inputs.shadowCoord.xy.sub(0.5).abs();
    return mix(PCFShadowFilter(inputs), 1, smoothstep(0.39, 0.5, p.x.max(p.y)));
  });
  sun.shadow.shadowNode = shadow(sun).min(shadow(town)).min(shadow(bridge));
  return {
    town,
    bridge,
    moveBridge: () => {
      bridge.shadow.needsUpdate = true;
    },
  };
}
