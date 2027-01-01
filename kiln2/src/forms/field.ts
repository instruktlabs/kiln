import { Box3, Vector3 } from 'three';
import type { Pair, V } from '../record/data.js';
import { route } from '../shapes/path.js';
import type { Support } from './branch.js';
import { clamp, Line, smooth } from './curve.js';
import { joinWood, type Wood } from './wood.js';

type Sample = (x: number, y: number, z: number) => number;
export interface Field {
  bounds: Box3;
  sample: Sample;
  form: true;
  wood?: Wood;
  supports?: Support[];
}
type Point = V | Vector3;
type Radius = number | Pair;
const v = (p: Point) => (Array.isArray(p) ? new Vector3(...p) : new Vector3(p.x, p.y, p.z));
const field = (bounds: Box3, sample: Sample): Field => ({ bounds, sample, form: true });
function size(x: number) {
  if (!Number.isFinite(x) || x <= 0) throw Error('Choose a positive radius.');
  return x;
}
export function egg(p: Point | { x: Pair; y: Pair; z: Pair }, radii?: V) {
  if (!radii) {
    const { x, y, z } = p as { x: Pair; y: Pair; z: Pair };
    return egg(
      [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2],
      [(x[1] - x[0]) / 2, (y[1] - y[0]) / 2, (z[1] - z[0]) / 2],
    );
  }
  const center = v(p as Point),
    r = v(radii),
    small = size(Math.min(...radii));
  return field(new Box3(center.clone().sub(r), center.clone().add(r)), (x, y, z) => {
    const a = (x - center.x) / r.x,
      b = (y - center.y) / r.y,
      c = (z - center.z) / r.z;
    return (1 - Math.sqrt(a * a + b * b + c * c)) * small;
  });
}
export function limb(a: Point, b: Point, start: Radius, end: Radius = start) {
  const origin = v(a),
    tip = v(b),
    axis = tip.clone().sub(origin),
    length = size(axis.length());
  axis.multiplyScalar(1 / length);
  const [x0, y0] = typeof start === 'number' ? [start, start] : start;
  const [x1, y1] = typeof end === 'number' ? [end, end] : end;
  size(Math.min(x0, y0, x1, y1));
  const bounds = new Box3().setFromPoints([origin, tip]).expandByScalar(Math.max(x0, y0, x1, y1));
  const side = new Vector3()
    .crossVectors(axis, Math.abs(axis.y) > 0.999 ? new Vector3(0, 0, 1) : new Vector3(0, 1, 0))
    .normalize();
  const result = field(bounds, (x, y, z) => {
    const i = x - origin.x,
      j = y - origin.y,
      k = z - origin.z,
      d = i * axis.x + j * axis.y + k * axis.z;
    const t = Math.max(0, Math.min(1, d / length)),
      u = x0 + t * (x1 - x0),
      v = y0 + t * (y1 - y0);
    const s = i * side.x + j * side.y + k * side.z;
    const m = Math.max(0, i * i + j * j + k * k - d * d - s * s);
    const e = d - t * length;
    return (1 - Math.sqrt((s * s) / (u * u) + (m + e * e) / (v * v))) * Math.min(u, v);
  });
  return Object.assign(result, route([origin, tip], [start, end]));
}
function smoothMax(a: number, b: number, k: number) {
  if (k <= 0) return Math.max(a, b);
  const h = Math.max(0, k - Math.abs(a - b));
  return Math.max(a, b) + (h * h) / (4 * k);
}
export function blend(k: number, ...parts: (Field | Field[])[]): Field {
  const forms = parts.map((p) => (Array.isArray(p) ? blend(0, ...p) : p));
  if (!forms.length) throw Error('Blend needs at least one form.');
  const box = new Box3();
  for (const form of forms) box.union(form.bounds);
  box.expandByScalar(k * 0.5);
  const blended = field(box, (x, y, z) => {
    let d = -Infinity;
    for (const f of forms) d = smoothMax(d, f.sample(x, y, z), k);
    return d;
  });
  const base = forms.find((p) => p.wood)?.wood;
  const supports = forms.flatMap((p) => p.supports ?? []);
  if (base && forms.every((p) => p.wood === base || p.supports))
    blended.wood = joinWood(base, supports, k);
  if (forms.every((p) => p.supports)) blended.supports = supports;
  return blended;
}
export function strand(rows: [Point, Radius][], { waver = 0, broken = false } = {}) {
  const points = rows.map(([p, r]) => [
    ...v(p).toArray(),
    size(typeof r === 'number' ? r : Math.min(...r)),
  ]);
  const raw = new Line(points);
  const line = waver
    ? smooth(points, {
        every: clamp(points[0][3] * 0.6, raw.long / 60, raw.long / 6),
        waver,
        seed:
          Math.round(
            points.reduce((m, r) => m * 31 + r[0] * 97 + r[1] * 57 + r[2] * 13 + r[3] * 7, 1) * 1000,
          ) % 100003,
      })
    : raw;
  if (waver) rows = line.rows.map(([x, y, z, r]) => [[x, y, z], r]);
  return Object.assign(
    blend(0, ...rows.slice(1).map(([p, r], i) => limb(rows[i][0], p, rows[i][1], r))),
    route(
      rows.map(([p]) => v(p)),
      rows.map(([, r]) => r),
    ),
    { line, broken, supports: [{ line, broken }] },
  );
}
export function grow(f: Field, by: number) {
  return field(f.bounds.clone().expandByScalar(by), (x, y, z) => f.sample(x, y, z) + by);
}
export function without(f: Field, ...others: (Field | { soft: number })[]) {
  const last = others.at(-1);
  const k = last && 'soft' in last ? last.soft : 0;
  const tools = others.filter((o): o is Field => 'form' in o);
  return field(f.bounds.clone(), (x, y, z) => {
    let d = f.sample(x, y, z);
    for (const tool of tools) d = -smoothMax(-d, tool.sample(x, y, z), k);
    return d;
  });
}
