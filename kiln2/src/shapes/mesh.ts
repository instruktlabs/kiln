import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';

type Coords = ArrayLike<number> | readonly [number, number, number][];
type Input = BufferGeometry | { positions: Coords; triangles: Coords; normals?: Coords };
function unpack(data: Coords) {
  if (!data || !Number.isSafeInteger(data.length) || data.length < 1 || data.length > 16777216)
    throw Error('Provide a bounded list of points or triangles.');
  const v = Array.isArray(data) ? data.flat() : Array.from(data as ArrayLike<number>);
  if (v.length % 3 !== 0 || !v.every(Number.isFinite))
    throw Error('Points and triangles need three finite coordinates per row.');
  return v as number[];
}
export function ownMesh(input: Input) {
  const g = new BufferGeometry();
  if (input instanceof BufferGeometry) {
    for (const key of ['position', 'normal']) {
      const attr = input.getAttribute(key);
      if (!attr) continue;
      if (attr.itemSize !== 3) throw Error('Use three coordinates per point or normal.');
      const a = new Float32BufferAttribute(new Float32Array(attr.count * 3), 3);
      for (let i = 0; i < attr.count; i++) a.setXYZ(i, attr.getX(i), attr.getY(i), attr.getZ(i));
      g.setAttribute(key, a);
    }
    if (input.index) g.setIndex(input.index.clone());
  } else {
    g.setAttribute('position', new Float32BufferAttribute(unpack(input.positions), 3));
    if (input.normals) g.setAttribute('normal', new Float32BufferAttribute(unpack(input.normals), 3));
    const indices = unpack(input.triangles);
    if (indices.some((i) => !Number.isInteger(i) || i < 0 || i >= g.getAttribute('position').count))
      throw Error('A triangle index is outside the points.');
    g.setIndex(indices);
  }
  const p = g.getAttribute('position'),
    idx = g.index;
  if (!p || p.count < 3) throw Error('Supply at least three points.');
  const size = idx?.count ?? p.count;
  if (size < 3 || size % 3) throw Error('A triangle needs three points.');
  function point(i: number, v: Vector3) {
    const k = idx ? idx.getX(i) : i;
    if (!Number.isInteger(k) || k < 0 || k >= p.count)
      throw Error('A triangle index is outside the points.');
    return v.fromBufferAttribute(p, k);
  }
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3();
  for (let i = 0; i < size; i += 3) {
    point(i, a);
    point(i + 1, b);
    point(i + 2, c);
    if (!(b.sub(a).cross(c.sub(a)).lengthSq() > 0))
      throw Error('A triangle has no area. Check its three points.');
  }
  if (!g.hasAttribute('normal')) g.computeVertexNormals();
  const normal = g.getAttribute('normal');
  if (normal.count !== p.count) throw Error('Give one normal for each point.');
  for (let i = 0; i < p.count; i++) {
    a.fromBufferAttribute(normal, i);
    if (!(a.lengthSq() > 0))
      throw Error('A point has no normal. Check unused points or triangle winding.');
    a.normalize();
    normal.setXYZ(i, a.x, a.y, a.z);
  }
  return g;
}
export function random(seed: string | number) {
  if (typeof seed !== 'string' && !Number.isFinite(seed)) throw Error('Choose a number or string seed.');
  let state = 0;
  const text = `${typeof seed} ${seed}`;
  for (const c of text) state = (Math.imul(state, 31) + c.charCodeAt(0)) >>> 0;
  return (low = 0, high = 1) => {
    state = (state + 0x6d2b79f5) >>> 0;
    let x = state;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return low + (high - low) * (((x ^ (x >>> 14)) >>> 0) / 4294967296);
  };
}
