import type { Manifold, ManifoldToplevel } from 'manifold-3d/manifold';
import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';
import { need } from '../need.js';

let lib: ManifoldToplevel;
export function install(m: ManifoldToplevel) {
  lib = m;
}
function read(g: BufferGeometry) {
  const positions = g.getAttribute('position');
  const mesh = new lib.Mesh({
    numProp: 3,
    vertProperties: Float32Array.from(positions.array),
    triVerts: g.index
      ? Uint32Array.from(g.index.array)
      : Uint32Array.from({ length: positions.count }, (_, i) => i),
  });
  const solid = new lib.Manifold(mesh.merge());
  if (solid.status() !== 'NoError') {
    solid.delete();
    throw Error('This mesh needs to be closed and oriented before a solid operation.');
  }
  return solid;
}
function geometry(solid: Manifold) {
  if (solid.isEmpty()) throw Error('The operation removed the entire solid.');
  const withNormals = solid.calculateNormals(40);
  try {
    const g = new BufferGeometry(),
      mesh = withNormals.getMesh();
    const p = [],
      n = [];
    for (let i = 0; i < mesh.vertProperties.length; i += mesh.numProp) {
      const a = mesh.vertProperties;
      p.push(a[i], a[i + 1], a[i + 2]);
      n.push(a[i + 3], a[i + 4], a[i + 5]);
    }
    g.setAttribute('position', new Float32BufferAttribute(p, 3));
    g.setAttribute('normal', new Float32BufferAttribute(n, 3));
    // The field solver can emit coincident vertices where the surface
    // passes exactly through a grid sample. Test the actual exported precision.
    const index: number[] = [],
      a = new Vector3(),
      b = new Vector3(),
      c = new Vector3();
    const attr = g.getAttribute('position'),
      t = mesh.triVerts;
    for (let i = 0; i < t.length; i += 3) {
      a.fromBufferAttribute(attr, t[i]);
      b.fromBufferAttribute(attr, t[i + 1]);
      c.fromBufferAttribute(attr, t[i + 2]);
      if (b.sub(a).cross(c.sub(a)).lengthSq() > 0) index.push(t[i], t[i + 1], t[i + 2]);
    }
    if (index.length !== t.length) {
      const used = new Set(index);
      const remap = new Map<number, number>();
      const positions: number[] = [],
        normals: number[] = [];
      for (let i = 0; i < attr.count; i++) {
        if (!used.has(i)) continue;
        remap.set(i, positions.length / 3);
        positions.push(p[3 * i], p[3 * i + 1], p[3 * i + 2]);
        normals.push(n[3 * i], n[3 * i + 1], n[3 * i + 2]);
      }
      g.setAttribute('position', new Float32BufferAttribute(positions, 3));
      g.setAttribute('normal', new Float32BufferAttribute(normals, 3));
      g.setIndex(index.map((i) => need(remap.get(i), 'solid vertex')));
    } else g.setIndex(index);
    return g;
  } finally {
    withNormals.delete();
  }
}
export function cut(a: BufferGeometry, b: BufferGeometry) {
  const original = read(a),
    tool = read(b);
  try {
    const result = original.subtract(tool);
    try {
      return geometry(result);
    } finally {
      result.delete();
    }
  } finally {
    original.delete();
    tool.delete();
  }
}
export function round(a: BufferGeometry, r: number) {
  const original = read(a),
    ball = lib.Manifold.sphere(r, 12);
  try {
    const core = original.minkowskiDifference(ball);
    try {
      if (core.isEmpty()) throw Error('This radius would remove the solid. Choose a smaller radius.');
      const result = core.minkowskiSum(ball);
      try {
        return geometry(result);
      } finally {
        result.delete();
      }
    } finally {
      core.delete();
    }
  } finally {
    original.delete();
    ball.delete();
  }
}

export function skin(f: import('../forms/field.js').Field, detail: number) {
  const box = f.bounds.clone().expandByScalar(detail * 1.5);
  const { min, max } = box;
  const count = ((max.x - min.x) * (max.y - min.y) * (max.z - min.z)) / detail ** 3;
  if (!Number.isFinite(count) || count > 4500000 || detail <= 0)
    throw Error('This detail needs too many cells. Increase detail or make a smaller form.');
  const m = lib.Manifold.levelSet(
    (p) => f.sample(p[0], p[1], p[2]),
    { min: [min.x, min.y, min.z], max: [max.x, max.y, max.z] },
    detail,
    0,
    0.00001,
  );
  try {
    return geometry(m);
  } finally {
    m.delete();
  }
}
