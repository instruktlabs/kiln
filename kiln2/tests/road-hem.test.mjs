import assert from 'node:assert/strict';
import test from 'node:test';
import { Box3, Line3, Vector3 } from 'three';
import { ExtendedTriangle } from 'three-mesh-bvh';
import { bind } from '../examples/zombies/body.js';
import { frames, travels, walk } from '../examples/zombies/walk.js';
import { makeRig } from '../scenes/north-road/rig.mjs';

const pivots = bind.map((p) => new Vector3(...p));
const second = new Vector3();

function cloth(g) {
  const points = Array.from({ length: g.positions.length / 3 }, (_, i) => ({
    a: g.weights[i * 4],
    b: g.weights[i * 4 + 1],
    mix: g.weights[i * 4 + 2],
    dye: g.ink[i * 4 + 3],
    base: new Vector3().fromArray(g.positions, 3 * i),
    build: new Vector3().fromArray(g.build, 3 * i),
    cut: new Vector3().fromArray(g.cut, 3 * i),
    local: new Vector3(),
    world: new Vector3(),
  }));
  const faces = [];
  const used = new Set();
  for (let i = 0; i < g.triangles.length; i += 3) {
    const ids = Array.from(g.triangles.subarray(i, i + 3));
    const vertices = ids.map((id) => points[id]);
    if (
      !vertices.every((v) => (v.dye === 1 && (v.a === 0 || v.a >= 10) && v.base.y < 1.07) || v.dye === 2)
    )
      continue;
    // Reuse the rig vertices, including the cached point array used by the BVH.
    const tri = new ExtendedTriangle();
    tri.points = vertices.map((v) => v.world);
    [tri.a, tri.b, tri.c] = tri.points;
    for (const v of vertices) used.add(v);
    faces.push({ ids, tri, box: new Box3(), vertices });
  }
  return { faces, used };
}

function pose({ faces, used }, joints) {
  for (const v of used) {
    const { a, b, local, world } = v;
    world.copy(local).sub(pivots[a]).applyQuaternion(joints[a].rotation).add(joints[a].p);
    second.copy(local).sub(pivots[b]).applyQuaternion(joints[b].rotation).add(joints[b].p);
    world.lerp(second, v.mix);
  }
  for (const { tri, box } of faces) {
    tri.needsUpdate = true;
    box.setFromPoints(tri.points);
    assert.ok(tri.getArea() > 1e-10, 'Collapsed face at the hem');
  }
}

function crossings(faces, onHit) {
  const line = new Line3();
  faces.sort((a, b) => a.box.min.y - b.box.min.y);
  for (let i = 0; i < faces.length; i++) {
    const a = faces[i];
    for (let j = i + 1; j < faces.length; j++) {
      const b = faces[j];
      if (b.box.min.y > a.box.max.y) break;
      if (!a.box.intersectsBox(b.box)) continue;
      let shared = 0;
      for (const id of a.ids) if (b.ids.includes(id)) shared++;
      if (shared >= 2 || !a.tri.intersectsTriangle(b.tri, line, true)) continue;
      if (shared === 1 && line.distanceSq() < 1e-18) continue;
      onHit(a, b, line);
    }
  }
}

test('neither knee crosses the garment at any sampled gait, body, cut extreme or mesh level', () => {
  const { metadata, values } = makeRig();
  assert.deepEqual([metadata.lod.length, travels.length, frames], [3, 5, 64]);
  for (const [level, entries] of metadata.lod.entries()) {
    const g = Object.fromEntries(
      Object.entries(entries).map(([key, [start, n]]) => [key, values.subarray(start, start + n)]),
    );
    const mesh = cloth(g);
    assert.ok(mesh.faces.length > 50);
    let samples = 0,
      hits = 0,
      first;
    for (const body of [0, 1])
      for (const cut of [0, 1]) {
        for (const v of mesh.used)
          v.local.copy(v.base).addScaledVector(v.build, body).addScaledVector(v.cut, cut);
        for (let gait = 0; gait < travels.length; gait++)
          for (let frame = 0; frame < frames; frame++) {
            const joints = walk(frame / frames, gait);
            pose(mesh, joints);
            crossings(mesh.faces, (a, b) => {
              first ??= { level, body, cut, gait, frame, faces: [a.ids, b.ids] };
              hits++;
            });
            samples++;
          }
      }
    assert.equal(samples, 1280);
    assert.equal(hits, 0, JSON.stringify(first));
    // Every edge must have an oppositely wound neighbour. Count the entire
    // surface so the belt and boot boundaries of the sample are included.
    const edges = new Set();
    const seams = new Set();
    for (let i = 0; i < g.triangles.length; i += 3) {
      for (let j = 0; j < 3; j++) {
        const a = g.triangles[i + j],
          b = g.triangles[i + ((j + 1) % 3)];
        const key = `${a}/${b}`;
        assert.ok(!edges.has(key), 'Inconsistent face winding');
        edges.add(key);
        if (g.ink[4 * a + 3] === 2 && g.ink[4 * b + 3] === 1) seams.add(Math.sign(g.positions[3 * a]));
      }
    }
    assert.deepEqual(seams, new Set([-1, 1]), 'Both legs must be sewn to the tunic');
    for (const key of edges) {
      const [a, b] = key.split('/');
      assert.ok(edges.has(`${b}/${a}`), 'Open garment edge');
    }
  }
});
