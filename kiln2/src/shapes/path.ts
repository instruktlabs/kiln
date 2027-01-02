import { BufferGeometry, Float32BufferAttribute, Quaternion, Vector3 } from 'three';
import { dir, Place, type Point, vec } from '../forms/cover.js';
import type { Pair } from '../record/data.js';

export type Station = number | Partial<Record<'x' | 'y' | 'z' | 'metres', number>>;
type Axis = 'x' | 'y' | 'z';
type Pose = { round?: number; lean?: number };
export type Section = number | Pair;
export const widths = (r: Section): Pair => (typeof r === 'number' ? [r, r] : r);
const tau = 2 * Math.PI;
const unit = (d: Vector3) => {
  if (!(d.lengthSq() > 1e-20 && Number.isFinite(d.lengthSq())))
    throw Error('Separate consecutive points along a path.');
  return d.normalize();
};
function transverse(t: Vector3) {
  return unit(new Vector3().crossVectors(Math.abs(t.y) < 0.95 ? dir('y') : dir('x'), t));
}

export function route(points: Vector3[], radii?: Section[]) {
  if (points.length < 2) throw Error('Give a line at least two points.');
  const lengths = points.slice(1).map((p, i) => p.distanceTo(points[i]));
  if (lengths.some((n) => !Number.isFinite(n) || n < 1e-10))
    throw Error('Separate consecutive points along a line.');
  const long = lengths.reduce((a, b) => a + b);
  function station(where: Station) {
    if (typeof where === 'number' || where.metres !== undefined) {
      let d = typeof where === 'number' ? where * long : Number(where.metres);
      if (!Number.isFinite(d)) throw Error('Choose a finite distance.');
      for (let i = 0; i < lengths.length; i++) {
        if (d <= lengths[i] || i === lengths.length - 1) return { i, t: d / lengths[i] };
        d -= lengths[i];
      }
    } else
      for (const k of ['x', 'y', 'z'] as const) {
        const v = where[k];
        if (v === undefined) continue;
        for (let i = 0; i < lengths.length; i++) {
          const a = points[i][k],
            b = points[i + 1][k];
          if (a === b) continue;
          const t = (v - a) / (b - a);
          if ((t >= -1e-8 && t <= 1 + 1e-8) || points.length === 2) return { i, t };
        }
      }
    throw Error('Choose a station on the length of this line.');
  }
  function along(where: Station, { round, lean = 0 }: Pose = {}) {
    const { i, t } = station(where),
      p = vec(points[i]).lerp(points[i + 1], t);
    let face = unit(vec(points[i + 1]).sub(points[i]));
    if (round !== undefined)
      face = transverse(face)
        .applyAxisAngle(face, (round * tau) / 360)
        .applyAxisAngle(
          new Vector3().crossVectors(transverse(face).applyAxisAngle(face, (round * tau) / 360), face),
          (lean * tau) / 360,
        );
    const thick = radii ? widths(radii[i])[0] * (1 - t) + widths(radii[i + 1])[0] * t : 0;
    return Object.assign(new Place(p, face), { thick });
  }
  function girth(where: Station) {
    if (!radii) throw Error('This path has no measured cross section.');
    const { i, t } = station(where),
      a = widths(radii[i]),
      b = widths(radii[i + 1]);
    const x = a[0] + (b[0] - a[0]) * t,
      y = a[1] + (b[1] - a[1]) * t;
    const h = ((x - y) / (x + y)) ** 2;
    return Math.PI * (x + y) * (1 + (3 * h) / (10 + Math.sqrt(4 - 3 * h)));
  }
  return { points, radii, long, start: along(0), end: along(1), along, girth };
}

// Roll a circle of the requested radius into each corner. Tangency points
// lie on the original straights. A closed profile can share its first edge.
export function fillet(points: Vector3[], bend: number, closed = false) {
  if (!Number.isFinite(bend) || bend < 0 || points.length < (closed ? 3 : 2))
    throw Error('Check the bend and number of points.');
  if (!bend) return points;
  const out: Vector3[] = [];
  const n = points.length;
  const add = (p: Vector3) => {
    if (!out.length || p.distanceToSquared(out[out.length - 1]) > 1e-18) out.push(p);
  };
  let used = 0,
    first = 0;
  for (let i = 0; i < n; i++) {
    const p = points[i];
    if (!closed && (i === 0 || i === n - 1)) {
      add(p);
      continue;
    }
    const prev = points[(i + n - 1) % n],
      next = points[(i + 1) % n];
    const a = unit(vec(p).sub(prev)),
      b = unit(vec(next).sub(p));
    const angle = a.angleTo(b);
    if (angle < 1e-6) {
      add(p);
      used = 0;
      continue;
    }
    if (angle > Math.PI - 1e-6) throw Error('A bend cannot reverse in place.');
    const cut = bend * Math.tan(angle / 2);
    if (!closed && (cut + used > p.distanceTo(prev) + 1e-8 || cut > p.distanceTo(next) + 1e-8))
      throw Error('The bend does not fit at point ' + (i + 1) + '. Reduce the radius.');
    const trim = closed ? Math.min(cut, p.distanceTo(prev) / 2, p.distanceTo(next) / 2) : cut;
    if (!i) first = trim;
    used = trim;
    const axis = unit(new Vector3().crossVectors(a, b));
    const offset = new Vector3().crossVectors(a, axis).multiplyScalar(trim / Math.tan(angle / 2));
    const center = vec(p).addScaledVector(a, -trim).sub(offset);
    const count = Math.max(2, Math.ceil((angle * 36) / tau));
    for (let j = 0; j <= count; j++)
      add(
        vec(offset)
          .applyAxisAngle(axis, (j * angle) / count)
          .add(center),
      );
  }
  if (first && out[0].distanceToSquared(out[out.length - 1]) < 1e-18) out.pop();
  return out;
}

export function sweep(path: Vector3[], radius: Section, sides = 16) {
  const [a, b] = widths(radius);
  if (!(a > 0 && b > 0 && Number.isFinite(a + b))) throw Error('Give the tube positive radii.');
  const points: number[] = [],
    normals: number[] = [],
    index: number[] = [];
  const axes = path.slice(1).map((p, i) => unit(vec(p).sub(path[i])));
  const q = new Quaternion();
  let prev = axes[0],
    x = transverse(prev);
  for (let i = 0; i < path.length; i++) {
    const t = i === 0 ? axes[0] : i === axes.length ? axes[i - 1] : unit(vec(axes[i - 1]).add(axes[i]));
    x = x.applyQuaternion(q.setFromUnitVectors(prev, t)).normalize();
    const y = new Vector3().crossVectors(t, x);
    prev = t;
    for (let j = 0; j < sides; j++) {
      const c = Math.cos((tau * j) / sides),
        s = Math.sin((tau * j) / sides);
      points.push(
        ...vec(path[i])
          .addScaledVector(x, a * c)
          .addScaledVector(y, b * s)
          .toArray(),
      );
      normals.push(
        ...vec(x)
          .multiplyScalar(c / a)
          .addScaledVector(y, s / b)
          .normalize()
          .toArray(),
      );
      if (i) {
        const u = i * sides + j,
          v = i * sides + ((j + 1) % sides);
        index.push(u - sides, v - sides, v, u - sides, v, u);
      }
    }
  }
  for (const end of [0, 1]) {
    const face = end ? axes[axes.length - 1] : vec(axes[0]).negate();
    const start = points.length / 3;
    const row = end ? (path.length - 1) * sides : 0;
    for (let i = 0; i < sides; i++) {
      const k = 3 * (row + i);
      points.push(points[k], points[k + 1], points[k + 2]);
      normals.push(...face.toArray());
      if (i > 1) index.push(start, start + i - end, start + i - 1 + end);
    }
  }
  return new BufferGeometry()
    .setAttribute('position', new Float32BufferAttribute(points, 3))
    .setAttribute('normal', new Float32BufferAttribute(normals, 3))
    .setIndex(index);
}

export function spring(
  a: Vector3,
  b: Vector3,
  { outer, wire, windings }: { outer: number; wire: number; windings: number },
) {
  const h = a.distanceTo(b),
    r = outer - wire;
  if (
    !(
      Number.isFinite(r + windings) &&
      r > wire &&
      wire > 0 &&
      windings >= 1 &&
      windings <= 512 &&
      h > 2 * wire * (windings + 1)
    )
  )
    throw Error('Choose thinner wire or fewer windings to fit between these seats.');
  const axis = unit(vec(b).sub(a)),
    x = transverse(axis),
    y = new Vector3().crossVectors(axis, x);
  const n = Math.ceil(windings * 24);
  const pts = Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n,
      angle = tau * windings * t;
    const u = Math.max(0, Math.min(1, (t * windings - 0.65) / Math.max(0.1, windings - 1.3)));
    const d = wire * (1 + 2 * t * windings) + (h - 2 * wire * (windings + 1)) * u;
    return vec(a)
      .addScaledVector(axis, d)
      .addScaledVector(x, r * Math.cos(angle))
      .addScaledVector(y, r * Math.sin(angle));
  });
  return sweep(pts, wire, 10);
}

export interface Outline {
  axis: Axis;
  from: string;
  points: Pair[];
  circle?: { r: number; x: number; y: number };
  gap: number;
}
export function outline(places: Point[], { from = '+z', bend = 0, gap = 0 } = {}): Outline {
  if (!/^[+-]?[xyz]$/.test(from)) throw Error('Project an outline from a coordinate axis.');
  const axis = from.slice(-1) as Axis;
  const points = places.map((p) => {
    const v = vec(p);
    v[axis] = 0;
    return v;
  });
  return {
    axis,
    from,
    gap,
    points: fillet(points, bend, true).map((p) =>
      axis === 'x' ? [p.z, p.y] : axis === 'y' ? [p.x, p.z] : [p.x, p.y],
    ),
  };
}
export function circle(at: Point, r: number, { from = '+z', gap = 0 } = {}) {
  if (!(r > 0 && Number.isFinite(r))) throw Error('Give the circle a positive radius.');
  const t = dir(from),
    x = transverse(t),
    y = new Vector3().crossVectors(t, x);
  // Bound the sagitta to 0.12 mm on small holes. Keep four exact cardinal samples.
  const sides =
    4 * Math.max(3, Math.min(64, Math.ceil(Math.PI / (4 * Math.acos(1 - Math.min(0.00012 / r, 1))))));
  const line = outline(
    Array.from({ length: sides }, (_, i) =>
      vec(at)
        .addScaledVector(x, r * Math.cos((tau * i) / sides))
        .addScaledVector(y, r * Math.sin((tau * i) / sides)),
    ),
    { from, gap },
  );
  const p = vec(at);
  line.circle = { r, x: line.axis === 'x' ? p.z : p.x, y: line.axis === 'y' ? p.z : p.y };
  return line;
}
