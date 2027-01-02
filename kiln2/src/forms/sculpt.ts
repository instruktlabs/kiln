import { Box3, Vector3 } from 'three';
import type { Pair, V } from '../record/data.js';
import { route } from '../shapes/path.js';
import { type Point, vec } from './cover.js';
import type { Field } from './field.js';

function positive(length: number) {
  if (!Number.isFinite(length) || length <= 0) throw Error('Choose finite positive dimensions.');
  return length;
}
export function path(places: Point[], { closed = false } = {}) {
  const points = places.map(vec);
  if (closed && points.length && !points[0].equals(points[points.length - 1]))
    points.push(points[0].clone());
  return { ...route(points), points, kind: 'path' as const };
}
function basis(a: Vector3, b: Vector3) {
  const axis = b.clone().sub(a);
  const length = positive(axis.length());
  axis.normalize();
  const side = new Vector3()
    .crossVectors(axis, Math.abs(axis.y) > 0.99 ? new Vector3(0, 0, 1) : new Vector3(0, 1, 0))
    .normalize();
  const front = new Vector3().crossVectors(side, axis);
  return { axis, side, front, length };
}
export function sections(
  rows: [Point, V][],
  { square = 2, ends = true }: { square?: number; ends?: boolean | string } = {},
) {
  const points = rows.map(([p]) => vec(p));
  const radii = rows.map(([, sizes]) => sizes.map(positive));
  const line = route(
    points,
    radii.map(([x, f, b]) => [x, (f + b) * 0.5]),
  );
  const power = positive(square);
  const segments = points
    .slice(1)
    .map((end, i) => ({ ...basis(points[i], end), start: points[i], a: radii[i], b: radii[i + 1] }));
  const bounds = new Box3().setFromPoints(points).expandByScalar(Math.max(...radii.flat()) * 1.75);
  const field: Field = {
    form: true,
    bounds,
    sample(x, y, z) {
      let best = -Infinity;
      for (const { start, axis, side, front, length, a, b } of segments) {
        const dx = x - start.x,
          dy = y - start.y,
          dz = z - start.z;
        const h = dx * axis.x + dy * axis.y + dz * axis.z;
        const t = Math.max(0, Math.min(1, h / length));
        const horizontal = dx * side.x + dy * side.y + dz * side.z,
          depth = dx * front.x + dy * front.y + dz * front.z;
        const j = depth >= 0 ? 1 : 2;
        const w = a[0] + (b[0] - a[0]) * t,
          d = a[j] + (b[j] - a[j]) * t;
        const r = Math.min(w, d),
          cap = Math.abs(h - length * t);
        const flat = ends === false || ends === 'flat';
        const norm =
          (Math.abs(horizontal / w) ** power +
            Math.abs(depth / d) ** power +
            (flat ? 0 : (cap / r) ** power)) **
          (1 / power);
        const dist = r * (1 - norm);
        best = Math.max(best, flat ? Math.min(dist, h, length - h) : dist);
      }
      return best;
    },
  };
  return Object.assign(field, line);
}
function changed(form: Field, span: number, offset: Field['sample']): Field {
  return {
    ...form,
    bounds: form.bounds.clone().expandByScalar(span),
    sample: (x, y, z) => form.sample(x, y, z) + offset(x, y, z),
  };
}
export function through(form: Field, places: Point[]) {
  if (!places.length) throw Error('Mark at least one surface point.');
  const anchors = places.map((p) => {
    const v = vec(p);
    return { v, error: form.sample(v.x, v.y, v.z) };
  });
  const extent = Math.max(...anchors.map((a) => Math.abs(a.error)));
  const width = Math.max(extent * 2, form.bounds.getSize(new Vector3()).length() * 0.18);
  return changed(form, extent, (x, y, z) => {
    let num = 0,
      total = 1 / width ** 4;
    for (const { v, error } of anchors) {
      const d = (x - v.x) ** 2 + (y - v.y) ** 2 + (z - v.z) ** 2;
      if (d < 1e-18) return -error;
      const weight = 1 / (d * d);
      total += weight;
      num -= error * weight;
    }
    return num / total;
  });
}
export function press(
  form: Field,
  guide: Point[] | ReturnType<typeof path>,
  { wide, deep }: { wide: number; deep: number },
) {
  const points = Array.isArray(guide) ? path(guide).points : guide.points;
  const radius = positive(wide) * 0.5;
  positive(deep);
  const segments = points.slice(1).map((p, i) => ({ origin: points[i], ...basis(points[i], p) }));
  return changed(form, 0, (x, y, z) => {
    let best = 1;
    for (const { origin, axis, length } of segments) {
      const a = x - origin.x,
        b = y - origin.y,
        c = z - origin.z;
      const t = Math.min(length, Math.max(0, a * axis.x + b * axis.y + c * axis.z));
      const radial = (a - axis.x * t) ** 2 + (b - axis.y * t) ** 2 + (c - axis.z * t) ** 2;
      best = Math.min(best, radial / (radius * radius));
    }
    return -deep * (1 - best) ** 2;
  });
}
type Row = [{ start: Point; end: Point }, number, number, number, number | Pair];
export function ridges(form: Field, rows: Row[]) {
  if (!rows.length) throw Error('Specify a relief row.');
  const bumps = rows.map(([bone, share, angle, height, size]) => {
    const start = vec(bone.start),
      end = vec(bone.end),
      { axis, front } = basis(start, end);
    const origin = start.lerp(end, share);
    const ray = front.applyAxisAngle(axis, (angle * Math.PI) / 180);
    const across = ray.clone().cross(axis);
    const [long, wide] = typeof size === 'number' ? [size, size] : size;
    positive(long);
    positive(wide);
    return { origin, axis, ray, across, long, wide, height };
  });
  return changed(
    form,
    bumps.reduce((sum, b) => sum + Math.abs(b.height), 0),
    (x, y, z) => {
      let result = 0;
      for (const { origin, axis, ray, across, long, wide, height } of bumps) {
        const a = x - origin.x,
          b = y - origin.y,
          c = z - origin.z;
        const radial = a * ray.x + b * ray.y + c * ray.z;
        if (radial <= 0) continue;
        const u = (a * axis.x + b * axis.y + c * axis.z) / long;
        const v = (a * across.x + b * across.y + c * across.z) / wide;
        result += height * Math.min(1, radial / wide) * Math.exp(-Math.LN2 * (u * u + v * v));
      }
      return result;
    },
  );
}
