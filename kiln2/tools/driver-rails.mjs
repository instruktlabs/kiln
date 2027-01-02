import assert from 'node:assert/strict';
import { Box3, Matrix4, Vector3 } from 'three';
import { ExtendedTriangle } from 'three-mesh-bvh';

// The frame and seats share one mesh. Find the welded tube islands that span
// the roof and reach the sill. Retain actual bends, end caps and both sides.
function cage(car) {
  const frame = car.scene.getObjectByName('buggy_frame,');
  const {
    index,
    attributes: { position },
  } = frame.geometry;
  const local = new Matrix4().copy(car.scene.matrixWorld).invert().multiply(frame.matrixWorld);
  const pos = Array.from({ length: position.count }, (_, i) =>
    new Vector3().fromBufferAttribute(position, i).applyMatrix4(local),
  );
  const parent = pos.map((_, i) => i),
    root = (i) => {
      if (parent[i] !== i) parent[i] = root(parent[i]);
      return parent[i];
    };
  const seen = new Map();
  for (const [i, p] of pos.entries()) {
    const key = p.toArray().join(',');
    if (seen.has(key)) parent[i] = seen.get(key);
    else seen.set(key, i);
  }
  const ix = index.array;
  for (let i = 0; i < ix.length; i += 3) {
    const r = root(ix[i]);
    parent[root(ix[i + 1])] = r;
    parent[root(ix[i + 2])] = r;
  }
  const bounds = new Map();
  for (const [i, p] of pos.entries()) {
    const r = root(i);
    if (!bounds.has(r)) bounds.set(r, new Box3());
    bounds.get(r).expandByPoint(p);
  }
  const ids = new Map();
  for (const [id, { min, max }] of bounds) {
    if (max.y > 1.4 && min.y < 0.25)
      ids.set(id, min.x > 0 ? 'driver pillar' : max.x < 0 ? 'passenger pillar' : 'rear hoop');
    else if (max.y < 0.25 && min.z < -1.45 && max.z > 1.55)
      ids.set(id, min.x > 0 ? 'driver sill' : 'passenger sill');
  }
  assert.deepEqual([...ids.values()].sort(), [
    'driver pillar',
    'driver sill',
    'passenger pillar',
    'passenger sill',
    'rear hoop',
  ]);
  const triangles = [];
  for (let i = 0; i < ix.length; i += 3) {
    const id = root(ix[i]);
    if (!ids.has(id)) continue;
    const tri = new ExtendedTriangle(pos[ix[i]], pos[ix[i + 1]], pos[ix[i + 2]]);
    // Project onto two thin directions of long, diagonal tube triangles.
    const normal = tri.getNormal(new Vector3());
    const cross = new Vector3().subVectors(tri.b, tri.a).cross(normal).normalize();
    const a = tri.a.dot(cross),
      b = tri.b.dot(cross),
      c = tri.c.dot(cross);
    triangles.push({
      tri,
      rail: ids.get(id),
      centre: tri.getMidpoint(new Vector3()),
      normal,
      cross,
      plane: tri.a.dot(normal),
      lo: Math.min(a, b, c),
      hi: Math.max(a, b, c),
    });
  }
  return tree(triangles);
}
function tree(triangles) {
  const b = new Box3();
  for (const { tri } of triangles) b.expandByPoint(tri.a).expandByPoint(tri.b).expandByPoint(tri.c);
  if (triangles.length <= 2) return { b, triangles };
  const size = b.getSize(new Vector3());
  const axis = size.x > size.y && size.x > size.z ? 'x' : size.y > size.z ? 'y' : 'z';
  triangles.sort((a, b) => a.centre[axis] - b.centre[axis]);
  const mid = triangles.length >> 1;
  return {
    b,
    left: tree(triangles.slice(0, mid)),
    right: tree(triangles.slice(mid)),
  };
}
export function checkRails(body, car, cloth) {
  const fixed = cage(car);
  const parts = new Set([
    ...['soles', 'boots', 'hose', 'flesh', 'armour'].map((n) => body.getObjectByName(n)),
    cloth.coat.m,
    cloth.cloak.m,
  ]);
  body.getObjectByName('chest').traverse((m) => {
    if (m.isMesh) parts.add(m);
  });
  for (const m of parts) assert(m?.geometry.index?.count > 0, 'Missing driver geometry');
  const meshes = Array.from(parts, (m) => ({
    m,
    indices: m.geometry.index.array,
    points: Array.from({ length: m.geometry.attributes.position.count }, () => new Vector3()),
  }));
  const inv = new Matrix4(),
    local = new Matrix4(),
    tri = new ExtendedTriangle(),
    box = new Box3(),
    contact = new Vector3();
  const results = {};
  let phase, mesh, triangle, best;
  function visit(node) {
    const { min, max } = node.b;
    if (
      box.max.x < min.x - best ||
      box.min.x > max.x + best ||
      box.max.y < min.y - best ||
      box.min.y > max.y + best ||
      box.max.z < min.z - best ||
      box.min.z > max.z + best
    )
      return;
    if (node.left) {
      visit(node.left);
      visit(node.right);
      return;
    }
    for (const rail of node.triangles) {
      const { normal, cross, lo, hi, plane } = rail;
      const a = tri.a.dot(normal),
        b = tri.b.dot(normal),
        c = tri.c.dot(normal);
      if (Math.min(a, b, c) > plane + best || Math.max(a, b, c) < plane - best) continue;
      const u = tri.a.dot(cross),
        v = tri.b.dot(cross),
        w = tri.c.dot(cross);
      if (Math.min(u, v, w) > hi + best || Math.max(u, v, w) < lo - best) continue;
      const d = rail.tri.distanceToTriangle(tri, contact);
      if (d < best) {
        best = d;
        results[phase] = {
          mm: 1000 * d,
          mesh,
          triangle,
          rail: rail.rail,
          point: contact.toArray(),
        };
      }
    }
  }
  return {
    results,
    sample(key) {
      // Record a lower bound beyond 25 mm. Below it, retain the exact minimum.
      phase = key;
      best = (results[phase]?.mm ?? 25) / 1000;
      results[phase] ??= { mm: 25, lowerBound: true };
      car.scene.updateWorldMatrix(true, false);
      inv.copy(car.scene.matrixWorld).invert();
      for (const { m, indices, points } of meshes) {
        mesh = m.name;
        local.multiplyMatrices(inv, m.matrixWorld);
        for (let j = 0; j < points.length; j++) {
          const v = m.getVertexPosition(j, points[j]).applyMatrix4(local);
          if (!Number.isFinite(v.lengthSq())) throw Error('Invalid vertex on ' + mesh);
        }
        for (let k = 0; k < indices.length; k += 3) {
          const a = points[indices[k]],
            b = points[indices[k + 1]],
            c = points[indices[k + 2]];
          box.min.copy(a).min(b).min(c);
          box.max.copy(a).max(b).max(c);
          triangle = k / 3;
          tri.set(a, b, c);
          tri.needsUpdate = true;
          visit(fixed);
          if (best === 0) return;
        }
      }
    },
  };
}
