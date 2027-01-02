import {
  BufferGeometry,
  CatmullRomCurve3,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
  MeshBasicMaterial,
  Ray,
  Raycaster,
  Vector3,
} from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { dir, Place, type Point, vec } from '../forms/cover.js';
import type { Pair } from '../record/data.js';
import type { Outline } from './path.js';

interface Rule {
  edge: Outline;
  inside: boolean;
}
interface Vertex {
  p: Vector3;
  n: Vector3;
}
interface Grid {
  cols: number;
  rows: number;
  points: Vector3[];
  limit?: number;
}
function turned(profile: Pair[]): Grid {
  if (
    profile.length < 2 ||
    profile.some(([r, y], i) => !Number.isFinite(r + y) || r < 0 || (i && profile[i - 1][0] >= r))
  )
    throw Error('Give the turned loft increasing radii.');
  const limit = profile[profile.length - 1][0];
  const cols = 80,
    points: Vector3[] = [];
  const curve = new CatmullRomCurve3(profile.map(([r, y]) => new Vector3(r, y, 0)));
  const table = curve.getPoints(profile.length * 12);
  for (let j = 0; j <= cols; j++)
    for (let i = 0; i <= cols; i++) {
      const x = ((2 * i) / cols - 1) * limit,
        z = (1 - (2 * j) / cols) * limit,
        r = Math.hypot(x, z);
      let k = 1;
      while (k < table.length - 1 && table[k].x < r) k++;
      const a = table[k - 1],
        b = table[k],
        t = Math.max(0, Math.min(1, (r - a.x) / (b.x - a.x)));
      points.push(new Vector3(x, a.y + t * (b.y - a.y), z));
    }
  return { cols, rows: cols, points, limit };
}
function curves(lines: Point[][], mirrored: boolean, fair: number): Grid {
  const count = lines[0]?.length;
  if (lines.length < 2 || count < 2 || lines.some((row) => row.length !== count))
    throw Error('Give a loft two or more curves with matching numbers of points.');
  if (!(fair > 0 && Number.isFinite(fair))) throw Error('Choose a positive spacing for the loft.');
  const control = lines.map((row) => {
    const a = row.map(vec);
    if (!mirrored) return a;
    if (Math.abs(a[0].x) > 1e-6) throw Error('Mirrored rows start at x = 0.');
    return [
      ...a
        .slice(1)
        .reverse()
        .map((p) => new Vector3(-p.x, p.y, p.z)),
      ...a,
    ];
  });
  const spacing = Math.sqrt(fair) * 0.34;
  function samples(rows: Vector3[][]) {
    const n = rows[0].length - 1;
    if (n > 192) throw Error('Use at most 193 control points in each direction.');
    const length = Math.max(
      ...rows.map((row) => row.slice(1).reduce((d, p, i) => d + p.distanceTo(row[i]), 0)),
    );
    return n * Math.max(1, Math.min(Math.floor(192 / n), Math.ceil(Math.max(24, length / spacing) / n)));
  }
  const cols = samples(control);
  const horizontal = control.map((row) => new CatmullRomCurve3(row).getPoints(cols));
  const columns = horizontal[0].map((_, i) => horizontal.map((r) => r[i]));
  const rows = samples(columns);
  const vertical = columns.map((row) => new CatmullRomCurve3(row).getPoints(rows));
  const points: Vector3[] = [];
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) points.push(vertical[i][j]);
  return { cols, rows, points };
}

function signed(edge: Outline, { p }: Vertex) {
  const { points, axis } = edge;
  const x = axis === 'x' ? p.z : p.x,
    y = axis === 'y' ? p.z : p.y;
  if (edge.circle) return edge.circle.r - Math.hypot(x - edge.circle.x, y - edge.circle.y);
  let inside = false,
    best = Infinity;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [a, b] = points[j],
      [c, d] = points[i],
      u = c - a,
      v = d - b;
    if (b > y !== d > y && x < a + ((y - b) * u) / v) inside = !inside;
    const t = Math.min(1, Math.max(0, ((x - a) * u + (y - b) * v) / (u * u + v * v || 1)));
    best = Math.min(best, (x - a - t * u) ** 2 + (y - b - t * v) ** 2);
  }
  return (inside ? 1 : -1) * Math.sqrt(best);
}
function surface(grid: Grid, rules: Rule[]) {
  const { points, cols, rows, limit } = grid;
  const stride = cols + 1;
  const vertices = points.map((p, i) => {
    const a = i % stride,
      b = Math.floor(i / stride);
    const u = vec(points[a === cols ? i : i + 1]).sub(points[a ? i - 1 : i]);
    const v = vec(points[b === rows ? i : i + stride]).sub(points[b ? i - stride : i]);
    return { p, n: u.cross(v).normalize() };
  });
  // Keep a whole connected patch if any of it is visible from the projection
  // direction. Testing normals alone would punch through the far side of a fold.
  let tree: MeshBVH | undefined;
  function visible(v: Vertex, d: Vector3) {
    if (v.n.dot(d) < 0.02) return false;
    if (!tree) {
      const indices: number[] = [];
      for (let y = 0; y < rows; y++)
        for (let x = 0; x < cols; x++) {
          const a = y * stride + x;
          indices.push(a, a + 1, a + stride + 1, a, a + stride + 1, a + stride);
        }
      tree = new MeshBVH(geometry(vertices, indices));
    }
    return !tree.raycastFirst(new Ray(vec(v.p).addScaledVector(d, 1e-6), d), DoubleSide);
  }
  const masks = rules.map(({ edge, inside }) => {
    const direction = dir(edge.from);
    const within = vertices.map((q) => signed(edge, q) + (inside ? -0.5 : 0.5) * edge.gap >= 0);
    const marked = new Uint8Array(vertices.length);
    for (let i = 0; i < vertices.length; i++) {
      if (!within[i] || marked[i]) continue;
      const list = [i];
      marked[i] = 1;
      let seen = false;
      for (const j of list) {
        seen ||= visible(vertices[j], direction);
        for (const k of [j - 1, j + 1, j - stride, j + stride]) {
          if (!within[k] || marked[k] || Math.abs((k % stride) - (j % stride)) > 1) continue;
          list.push(k);
          marked[k] = 1;
        }
      }
      if (!seen) for (const j of list) marked[j] = 2;
    }
    return { marked, inside, edge };
  });
  function distance(q: Vertex, i: number, j = i) {
    let d = limit === undefined ? Infinity : limit - Math.hypot(q.p.x, q.p.z);
    for (const { edge, inside, marked } of masks) {
      if (marked[i] === 2 || marked[j] === 2) {
        if (inside) return -Infinity;
        continue;
      }
      d = Math.min(d, (inside ? 1 : -1) * signed(edge, q) - edge.gap / 2);
    }
    return d;
  }
  const distances = vertices.map((v, i) => distance(v, i));
  const kept: Vertex[] = [],
    tri: number[] = [],
    ids = new Map<number, number>();
  function use(id: number) {
    let k = ids.get(id);
    if (k === undefined) {
      k = kept.push(vertices[id]) - 1;
      ids.set(id, k);
    }
    return k;
  }
  // Adjacent triangles share one new vertex per crossed edge, including the diagonal.
  const crossed = new Map<number, number>();
  function boundary(a: number, b: number) {
    const key = Math.min(a, b) * points.length + Math.max(a, b);
    const found = crossed.get(key);
    if (found !== undefined) return found;
    if (distances[a] < 0) [a, b] = [b, a];
    const A = vertices[a],
      B = vertices[b],
      p = new Vector3(),
      n = new Vector3();
    let low = 0,
      high = 1;
    for (let i = 0; i < 13; i++) {
      const mid = (low + high) * 0.5;
      p.lerpVectors(A.p, B.p, mid);
      n.lerpVectors(A.n, B.n, mid);
      if (distance({ p, n }, a, b) >= 0) low = mid;
      else high = mid;
    }
    if (high < 0.001) return use(a);
    if (low > 0.999) return use(b);
    const id = kept.push({ p, n: n.normalize() }) - 1;
    crossed.set(key, id);
    return id;
  }
  function triangle(a: number, b: number, c: number) {
    const list = [a, b, c],
      poly: number[] = [];
    for (let j = 0; j < 3; j++) {
      const u = list[j],
        v = list[(j + 1) % 3];
      if (distances[u] >= 0) poly.push(use(u));
      if (distances[u] >= 0 !== distances[v] >= 0) poly.push(boundary(u, v));
    }
    for (let k = 2; k < poly.length; k++) {
      const i = poly[0],
        j = poly[k - 1],
        l = poly[k];
      if (i !== j && i !== l && j !== l) tri.push(i, j, l);
    }
  }
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const a = j * stride + i;
      triangle(a, a + 1, a + stride + 1);
      triangle(a, a + stride + 1, a + stride);
    }
  if (!tri.length) throw Error('No surface remains after cutting the panel.');
  return { kept, tri };
}
function geometry(kept: Vertex[], tri: number[]) {
  return new BufferGeometry()
    .setAttribute(
      'position',
      new Float32BufferAttribute(
        kept.flatMap((q) => q.p.toArray()),
        3,
      ),
    )
    .setAttribute(
      'normal',
      new Float32BufferAttribute(
        kept.flatMap((q) => q.n.toArray()),
        3,
      ),
    )
    .setIndex(tri);
}
export class Loft {
  constructor(
    readonly grid: Grid,
    readonly rules: Rule[] = [],
  ) {}
  surface(from: Point, way: Point | string) {
    const { kept, tri } = surface(this.grid, this.rules);
    const mesh = new Mesh(geometry(kept, tri), new MeshBasicMaterial({ side: DoubleSide }));
    const hit = new Raycaster(vec(from), dir(way)).intersectObject(mesh)[0];
    if (!hit) throw Error('The ray missed the loft.');
    const n = hit.normal ?? hit.face?.normal ?? dir(way);
    if (hit.face && n.dot(hit.face.normal) < 0) n.negate();
    return new Place(hit.point, n.normalize());
  }
}
export function loft(
  rows: Point[][] | Pair[],
  { turned: spin = false, mirrored = false, fair = 0.003 } = {},
) {
  return new Loft(spin ? turned(rows as Pair[]) : curves(rows as Point[][], mirrored, fair));
}
export function region(sheet: Loft, inside: boolean, lines: (Outline | Outline[])[]) {
  return new Loft(sheet.grid, [...sheet.rules, ...lines.flat().map((edge) => ({ edge, inside }))]);
}
export function pressed(sheet: Loft, { thick = 0.0012, lip = 0.014, edge = 0.003 } = {}) {
  if (!(thick > 0 && lip >= 0 && edge >= 0 && Number.isFinite(thick + lip + edge)))
    throw Error('Give a panel positive thickness and nonnegative edge sizes.');
  const { kept, tri } = surface(sheet.grid, sheet.rules);
  const count = kept.length,
    len = tri.length,
    edges = new Map<number, Pair>();
  for (let i = 0; i < len; i += 3) {
    const [a, b, c] = [tri[i], tri[i + 1], tri[i + 2]];
    tri.push(c + count, b + count, a + count);
    for (const [u, v] of [
      [a, b],
      [b, c],
      [c, a],
    ]) {
      if (!edges.delete(v * count + u)) edges.set(u * count + v, [u, v]);
    }
  }
  // The stamped edge turns back by the sheet lip. Use a continuous falloff
  // across the rim so the two skins have the same cut and stay watertight.
  const rim = new Set<number>();
  for (const [a, b] of edges.values()) {
    rim.add(a);
    rim.add(b);
  }
  for (let i = 0; i < count; i++) {
    const { p, n } = kept[i];
    if (rim.has(i) && lip > thick) p.addScaledVector(n, thick - lip);
    kept.push({ p: vec(p).addScaledVector(n, -thick), n: vec(n).negate() });
  }
  if (lip > thick) {
    const normals = geometry(kept, tri);
    normals.computeVertexNormals();
    for (let i = 0; i < kept.length; i++)
      kept[i].n.fromBufferAttribute(normals.getAttribute('normal'), i);
  }
  for (const [a, b] of edges.values()) {
    const u = kept[a],
      v = kept[b],
      i = kept.length;
    const n = vec(v.p)
      .sub(u.p)
      .cross(
        vec(kept[a + count].p)
          .sub(u.p)
          .negate(),
      )
      .normalize();
    for (const k of [a, b, a + count, b + count]) kept.push({ p: kept[k].p, n });
    tri.push(i + 1, i, i + 2, i + 1, i + 2, i + 3);
  }
  return geometry(kept, tri);
}
