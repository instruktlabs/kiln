import assert from 'node:assert/strict';
import { Box3, Line3, Matrix4, Vector3 } from 'three';
import { ExtendedTriangle } from 'three-mesh-bvh';

// Keep the original 14 mm radius reference lines, and also check the actual
// generated tube centres. Measure in the gate frame as it swings open.
function railAxes(gate) {
  const v = new Vector3(),
    pivot = gate.position;
  const axes = [
    new Line3(new Vector3(0.556, 0.724, -0.365).sub(pivot), new Vector3(0.55, 0.724, 0.505).sub(pivot)),
    new Line3(new Vector3(0.556, 0.62, -0.35).sub(pivot), new Vector3(0.55, 0.62, 0.49).sub(pivot)),
  ];
  const p = gate.geometry.attributes.position;
  for (const upper of [true, false]) {
    const ends = [new Box3(), new Box3()];
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      if (v.y > 0 === upper) ends[Number(v.z > 0.4)].expandByPoint(v);
    }
    assert(
      ends.every((b) => !b.isEmpty()),
      'Missing gate tube end',
    );
    const line = new Line3(...ends.map((b) => b.getCenter(new Vector3())));
    assert(line.distance() > 0.8);
    axes.push(line);
  }
  return axes;
}

export function checkRails(body, car, cloth) {
  const gate = car.scene.getObjectByName('driver_gate'),
    axes = railAxes(gate);
  const parts = new Set([cloth.coat.m, body.getObjectByName('flesh'), body.getObjectByName('armour')]);
  for (const name of ['upper', 'right_upper', 'chest']) {
    body.getObjectByName(name).traverse((m) => {
      if (m.isMesh) parts.add(m);
    });
  }
  const meshes = Array.from(parts, (m) => ({
    m,
    indices: m.geometry.index.array,
    points: Array.from({ length: m.geometry.attributes.position.count }, () => new Vector3()),
  }));
  const inv = new Matrix4(),
    local = new Matrix4(),
    tri = new ExtendedTriangle();
  const results = {};
  return {
    results,
    sample(phase) {
      gate.updateWorldMatrix(true, false);
      inv.copy(gate.matrixWorld).invert();
      for (const { m, points, indices } of meshes) {
        local.multiplyMatrices(inv, m.matrixWorld);
        for (let j = 0; j < points.length; j++) m.getVertexPosition(j, points[j]).applyMatrix4(local);
        for (const [axis, line] of axes.entries()) {
          const key = phase + (axis < 2 ? 'Reference' : 'Generated');
          let best = (results[key]?.mm ?? Infinity) / 1000 + 0.014;
          const minX = Math.min(line.start.x, line.end.x),
            maxX = Math.max(line.start.x, line.end.x);
          for (let k = 0; k < indices.length; k += 3) {
            const a = points[indices[k]],
              b = points[indices[k + 1]],
              c = points[indices[k + 2]];
            // Exact separating bounds. A triangle wholly farther along X or Y
            // than the closest distance already seen cannot set a new minimum.
            if (
              Math.max(a.x, b.x, c.x) < minX - best ||
              Math.min(a.x, b.x, c.x) > maxX + best ||
              Math.max(a.y, b.y, c.y) < Math.min(line.start.y, line.end.y) - best ||
              Math.min(a.y, b.y, c.y) > Math.max(line.start.y, line.end.y) + best
            )
              continue;
            tri.set(a, b, c);
            tri.needsUpdate = true;
            const distance = tri.closestPointToSegment(line);
            if (distance < best) {
              best = distance;
              results[key] = {
                mm: (best - 0.014) * 1000,
                mesh: m.name,
                triangle: k / 3,
                upper: axis % 2 === 0,
              };
            }
          }
        }
      }
    },
  };
}
