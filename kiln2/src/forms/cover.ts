import { BufferGeometry, Float32BufferAttribute, Vector3 } from 'three';
import type { Pair, V } from '../record/data.js';
export type Point = Vector3 | V;
type Direction = Point | string;
export function vec(p: Point) {
  return Array.isArray(p) ? new Vector3(...p) : new Vector3(p.x, p.y, p.z);
}
export function dir(axis: Direction) {
  if (typeof axis !== 'string') return vec(axis).normalize();
  return new Vector3().setComponent('xyz'.indexOf(axis.slice(-1)), axis.startsWith('-') ? -1 : 1);
}
export class Place extends Vector3 {
  constructor(
    p: Vector3 = new Vector3(),
    readonly face = new Vector3(0, 1, 0),
  ) {
    super(p.x, p.y, p.z);
  }
  override clone(): this {
    return new Place(vec(this), this.face) as this;
  }
  move(by: V) {
    return new Place(vec(this).add(vec(by)), this.face);
  }
  out(by: number) {
    return new Place(vec(this).addScaledVector(this.face, by), this.face);
  }
  go(d: Direction, by: number) {
    return new Place(vec(this).addScaledVector(dir(d), by), this.face);
  }
  to(p: Point) {
    return this.distanceTo(vec(p));
  }
}
type Offset = number | ((p: { round: number; along: number }) => number);
export interface Wrap {
  along: Point[];
  round?: Pair;
  off?: Offset;
  thick?: number;
}
export function cover(
  { along, round = [-180, 180], off = 0, thick = 0.004 }: Wrap,
  hit: (from: Vector3, way: Vector3) => Place,
) {
  const path = along.map(vec);
  if (path.length < 2 || !(thick > 0))
    throw Error('Give the wrap two or more points and a positive thickness.');
  const positions: number[] = [],
    indices: number[] = [];
  const [low, high] = round,
    closed = Math.abs(high - low) >= 360;
  const cols = Math.ceil(Math.abs(high - low) / 6);
  if (cols < 1 || cols > 60) throw Error('Choose a positive sweep of at most 360 degrees.');
  const count = closed ? cols : cols + 1;
  const lengths = path.slice(1).map((p, i) => p.distanceTo(path[i]));
  const total = lengths.reduce((a, b) => a + b, 0);
  if (total <= 0 || total > 100) throw Error('Choose a shorter, nonzero wrap path.');
  const steps = Math.max(2, Math.ceil(total / 0.02));
  const index = (r: number, c: number, s: number) => 2 * (r * count + (c % count)) + s;
  function quad(a: number, b: number, c: number, d: number) {
    indices.push(a, b, c, a, c, d);
  }
  let clearance = thick;
  let i = 0,
    start = 0;
  for (let r = 0; r <= steps; r++) {
    const distance = (r * total) / steps;
    while (i < lengths.length - 1 && distance > start + lengths[i]) {
      start += lengths[i];
      i++;
    }
    const p = path[i].clone().lerp(path[i + 1], (distance - start) / lengths[i]);
    const axis = path[i + 1].clone().sub(path[i]).normalize();
    const side = new Vector3().crossVectors(dir(Math.abs(axis.y) > 0.99 ? 'z' : 'y'), axis).normalize();
    const up = new Vector3().crossVectors(axis, side);
    for (let c = 0; c < count; c++) {
      const degrees = low + ((high - low) * c) / cols,
        angle = (degrees * Math.PI) / 180;
      const way = up.clone().multiplyScalar(Math.cos(angle)).addScaledVector(side, Math.sin(angle));
      const surface = hit(p, way);
      const d = typeof off === 'function' ? off({ round: degrees, along: r / steps }) : off;
      clearance = Math.min(clearance, Math.max(0, d + thick));
      for (const delta of [d, d + thick])
        positions.push(...vec(surface).addScaledVector(way, delta).toArray());
    }
  }
  for (let r = 0; r < steps; r++)
    for (let c = 0; c < cols; c++) {
      const a = index(r, c, 0),
        b = index(r + 1, c, 0),
        d = index(r, c + 1, 0),
        e = index(r + 1, c + 1, 0);
      quad(a, d, e, b);
      quad(a + 1, b + 1, e + 1, d + 1);
      if (r === 0) quad(a, a + 1, d + 1, d);
      if (r === steps - 1) quad(b, e, e + 1, b + 1);
      if (!closed && c === 0) quad(a, b, b + 1, a + 1);
      if (!closed && c === cols - 1) quad(d, d + 1, e + 1, e);
    }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(positions, 3));
  g.setIndex(indices);
  g.userData.wrapClearance = clearance;
  g.computeVertexNormals();
  return g;
}
