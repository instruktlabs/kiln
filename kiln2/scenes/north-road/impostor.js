import * as T from 'three';
import {
  attribute,
  Fn,
  float,
  output,
  positionLocal,
  sin,
  smoothstep,
  texture,
  uv,
  vec2,
  vec4,
} from 'three/tsl';
import { frame, tile, views } from './oak-view.mjs';

// MSAA has four coverage levels. Vary the timing over each branch so a
// whole crown never changes samples on the same frame. The field follows
// the wood through camera motion and disappears completely at both ends.
export function oakCoverage() {
  const opacity = attribute('oakCoverage', 'float');
  const p = positionLocal;
  const phase = sin(p.x.mul(1.7).add(p.y.mul(2.1)).add(p.z))
    .mul(0.52)
    .add(sin(p.y.mul(4.2).sub(p.x.mul(2.7))).mul(0.35));
  return output.a.mul(opacity.add(phase.mul(opacity).mul(opacity.oneMinus())));
}

const frames = Array.from({ length: 49 }, (_, i) => frame(i));
export async function distant(scene, k, count, map) {
  const geometry = new T.PlaneGeometry(18, 18);
  const coverage = new T.InstancedBufferAttribute(new Float32Array(count), 1);
  geometry.setAttribute('oakCoverage', coverage.setUsage(T.DynamicDrawUsage));
  const attrs = Array.from({ length: 3 }, (_, i) => {
    const a = new T.InstancedBufferAttribute(new Float32Array(count * 4), 4);
    a.setUsage(T.DynamicDrawUsage);
    geometry.setAttribute(`frame${i}`, a);
    return a;
  });
  map.colorSpace = T.SRGBColorSpace;
  // Resolve the atlas edge against the sky with ordinary blending. Writing
  // depth for covered fragments prevents farther batches showing through.
  const material = new T.MeshBasicNodeMaterial({
    alphaTest: 0.01,
    transparent: true,
    toneMapped: false,
  });
  // Rotate each frame about its centre into the current view, including
  // when looking down through the highest row. Weight colours by coverage.
  const pixel = Fn(() => {
    const p = uv().sub(0.5),
      sum = vec4(0).toVar();
    for (let j = 0; j < 3; j++) {
      const a = attribute(`frame${j}`, 'vec4');
      const xy = vec2(p.x.mul(a.z).sub(p.y.mul(a.w)), p.y.mul(a.z).add(p.x.mul(a.w)));
      const [column, row] = tile(a.x);
      const coord = vec2(column, float(6).sub(row)).add(xy.add(0.5).clamp(0.012, 0.988)).div(7);
      const value = texture(map, coord);
      sum.addAssign(vec4(value.rgb, 1).mul(value.a).mul(a.y));
    }
    return vec4(sum.rgb.div(sum.a.max(0.001)), smoothstep(0.15, 0.52, sum.a));
  })();
  material.colorNode = pixel;
  material.opacityNode = attribute('oakCoverage', 'float');
  const mesh = new T.InstancedMesh(geometry, material, count);
  mesh.frustumCulled = false;
  mesh.name = `oak ${k} distant`;
  scene.add(mesh);
  const center = new T.Vector3(),
    dir = new T.Vector3(),
    right = new T.Vector3(),
    up = new T.Vector3(),
    matrix = new T.Matrix4(),
    Y = new T.Vector3(0, 1, 0);
  return {
    meshes: [mesh],
    n: 0,
    triangles: 2,
    add(i, a, camera, fade) {
      coverage.setX(i, fade);
      center.copy(a.at);
      center.y += 5 * a.size;
      dir.subVectors(camera.position, center).normalize();
      right.crossVectors(Y, dir);
      if (right.lengthSq() < 1e-8) right.set(1, 0, 0);
      right.normalize();
      up.crossVectors(dir, right);
      matrix.makeBasis(right, up, dir).scale(up.setScalar(a.size)).setPosition(center);
      mesh.setMatrixAt(i, matrix);
      dir.applyAxisAngle(Y, -a.yaw);
      right.applyAxisAngle(Y, -a.yaw);
      up.crossVectors(dir, right);
      const samples = views(dir);
      for (let j = 0; j < 3; j++) {
        const { id, weight } = samples[j],
          ref = frames[id];
        const x = right.dot(ref.right),
          y = right.dot(ref.up),
          norm = Math.max(0.001, Math.hypot(x, y));
        attrs[j].setXYZW(i, id, weight, x / norm, y / norm);
      }
    },
    submit() {
      coverage.needsUpdate = true;
      for (const a of attrs) a.needsUpdate = true;
    },
  };
}
