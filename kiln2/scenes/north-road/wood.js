import * as T from 'three';
import {
  attribute,
  Fn,
  float,
  normalLocal,
  normalViewGeometry,
  output,
  positionLocal,
  positionView,
  sin,
  smoothstep,
  uniform,
  vec3,
  vec4,
} from 'three/tsl';
import { distant, oakCoverage } from './impostor.js';
import {
  branchDepth,
  branchFade,
  canopy,
  facePairs,
  oakBlend,
  trunkVisibility,
  useLevels,
} from './oak-view.mjs';
import { breeze } from './terrain.js';

export async function forest(ctx) {
  const { trees, scene, camera, terrain } = ctx,
    clock = terrain.clock;
  const fade = uniform(new T.Vector2());
  const levels = useLevels(location.search);
  const placements = trees.map(([x, z, size, yaw], i) => {
    const at = new T.Vector3(x, ctx.ground(x, z) - 0.048, z);
    const matrix = new T.Matrix4()
      .makeRotationY(yaw)
      .scale(new T.Vector3(size, size, size))
      .setPosition(at);
    return {
      at,
      yaw,
      matrix,
      ball: new T.Sphere(at.clone().add(new T.Vector3(0, 5 * size, 0)), 8.7 * size),
      size,
      kind: i % 3,
      last: -1,
    };
  });
  const batches = await Promise.all(
    Array.from({ length: 12 }, async (_, i) => {
      const lod = i % 4,
        k = i >> 2;
      if (lod === 3) return distant(scene, k, Math.ceil(trees.length / 3), ctx.oakMaps[k]);
      if (lod && !levels) return { meshes: [], triangles: 0, n: 0 };
      const { scene: g } = ctx.models.get(`${k}-${lod}.glb`);
      const batch = { meshes: [], triangles: 0, n: 0 };
      g.traverse((o) => {
        if (!o.isMesh) return;
        const { geometry, material } = o,
          m = new T.MeshStandardNodeMaterial();
        m.map = material.map;
        m.normalMap = lod === 0 ? material.normalMap : null;
        if (material.alphaTest) {
          canopy(geometry);
          if (lod === 0 && facePairs(geometry)) {
            m.side = T.DoubleSide;
            m.normalMap = null;
            m.normalNode = normalViewGeometry;
          } else m.normalScale.set(0.1, 0.1);
          m.emissiveMap = m.map;
          m.emissive.setRGB(0.045, 0.052, 0.029);
        }
        m.color.copy(material.color);
        m.vertexColors = true;
        m.roughness = 0.91;
        m.alphaTest = material.alphaTest ? 0.31 : 0;
        m.alphaToCoverage = true;
        geometry.setAttribute(
          'oakCoverage',
          new T.InstancedBufferAttribute(new Float32Array(Math.ceil(trees.length / 3)), 1).setUsage(
            T.DynamicDrawUsage,
          ),
        );
        if (!material.alphaTest && lod <= 1) {
          const visibility = new T.InstancedBufferAttribute(
            new Float32Array(Math.ceil(trees.length / 3)),
            1,
          );
          geometry.setAttribute('trunkAlpha', visibility.setUsage(T.DynamicDrawUsage));
        }
        // Feather the canopy between the eye and player without hiding distant trees.
        m.outputNode = Fn(() => {
          const coverage = oakCoverage();
          if (lod > 1) return vec4(output.rgb, coverage);
          // A screen-space radial gradient produces discrete rings under MSAA.
          // Clear nearby twigs with their leaves. The separate trunk test also
          // removes an obstructing stem when the camera looks steeply down.
          const visible = smoothstep(fade.x, fade.y, positionView.z.negate());
          const mask = material.alphaTest ? visible : visible.min(attribute('trunkAlpha', 'float'));
          return vec4(output.rgb, coverage.mul(mask));
        })();
        m.positionNode = Fn(() => {
          const p = positionLocal,
            w = geometry.attributes._wind ? attribute('_wind', 'vec4') : null;
          const sway = (w ? w.x : p.y.div(11)).mul(0.35).mul(breeze(clock, p));
          const phase = w ? w.w.mul(6.28) : float(0);
          const d = w
            ? sway.add(w.y.mul(0.3).mul(sin(clock.mul(1.7).add(phase)).mul(0.45).add(0.55)))
            : sway;
          const flap = w
            ? w.z.mul(0.03).mul(sin(clock.mul(9).add(p.x.mul(3.1)).add(p.y.mul(2.3)).add(p.z.mul(2.7))))
            : float(0);
          const lift = w ? w.y.mul(0.135).mul(sin(clock.mul(2.3).add(phase.mul(1.7)))) : float(0);
          return p.add(vec3(d, lift.sub(d.mul(d).div(12)), d.mul(0.19))).add(normalLocal.mul(flap));
        })();
        const mesh = new T.InstancedMesh(geometry, m, Math.ceil(trees.length / 3));
        mesh.frustumCulled = false;
        mesh.castShadow = false;
        mesh.receiveShadow = lod <= 1;
        mesh.name = `oak ${k} level ${lod}`;
        mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
        scene.add(mesh);
        batch.meshes.push(mesh);
        batch.triangles += geometry.index.count / 3;
      });
      return batch;
    }),
  );
  const frustum = new T.Frustum(),
    pv = new T.Matrix4(),
    ranges = [14, 32, 70, 169];
  let overlap = 0;
  function update() {
    fade.value.set(...branchFade(ctx.exploring ? 0 : branchDepth(camera.position, ctx.body.position)));
    frustum.setFromProjectionMatrix(
      pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
      camera.coordinateSystem,
    );
    overlap = 0;
    for (const b of batches) b.n = 0;
    for (const a of placements) {
      const d = camera.position.distanceTo(a.at);
      if (d > 169 || (d > 23 && !frustum.intersectsSphere(a.ball))) continue;
      let lod = 0;
      if (levels) {
        while (lod < 3 && d > ranges[lod] + (a.last === lod ? 1.4 : 0)) lod++;
        a.last = lod;
      }
      const [mesh, atlas] = levels ? (lod === 3 ? [0, 1] : [1, 0]) : oakBlend(d);
      if (atlas > 0) {
        const b = batches[4 * a.kind + 3];
        b.add(b.n++, a, camera, atlas);
        if (mesh > 0) overlap++;
      }
      if (mesh <= 0) continue;
      const batch = batches[4 * a.kind + lod];
      for (const m of batch.meshes) {
        m.setMatrixAt(batch.n, a.matrix);
        m.geometry.attributes.oakCoverage.setX(batch.n, mesh);
        m.geometry.attributes.trunkAlpha?.setX(
          batch.n,
          ctx.exploring ? 1 : trunkVisibility(camera.position, ctx.body.position, a.at, a.size),
        );
      }
      batch.n++;
    }
    for (const b of batches)
      for (const m of b.meshes) {
        m.visible = b.n > 0;
        m.count = b.n;
        if (b.n) {
          m.instanceMatrix.needsUpdate = true;
          if (m.geometry.attributes.trunkAlpha) m.geometry.attributes.trunkAlpha.needsUpdate = true;
          if (b.submit) b.submit();
          else m.geometry.attributes.oakCoverage.needsUpdate = true;
        }
      }
  }
  return {
    update,
    stats: () => ({
      trees: trees.length,
      overlap,
      levels: ranges.map((_, i) => batches[i].n + batches[i + 4].n + batches[i + 8].n),
      draws: batches.reduce((n, b) => n + (b.n ? b.meshes.length : 0), 0),
      triangles: batches.reduce((n, b) => n + b.n * b.triangles, 0),
    }),
  };
}
