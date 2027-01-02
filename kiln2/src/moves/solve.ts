import { Matrix4, Quaternion, Vector3 } from 'three';
import type { Mechanism, V } from '../record/data.js';

interface Body {
  base: Vector3;
  offset: Vector3;
  rotation: Quaternion;
  index: number;
}
const vector = (p: V) => new Vector3(...p);
const basis = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)];
const turn = (b: Body | undefined, v: Vector3) =>
  b ? v.clone().applyQuaternion(b.rotation) : v.clone();
const arm = (b: Body | undefined, v: Vector3) =>
  b ? v.clone().sub(b.base).applyQuaternion(b.rotation) : new Vector3();
const world = (b: Body | undefined, v: Vector3) => (b ? arm(b, v).add(b.base).add(b.offset) : v.clone());
const cross = (a: Vector3, b: Vector3) => new Vector3().crossVectors(a, b);
const at = (p: Vector3) => new Matrix4().makeTranslation(p.x, p.y, p.z);
export function rotate(point: V, axis: V, degrees: number) {
  const p = vector(point);
  return at(p)
    .multiply(new Matrix4().makeRotationAxis(vector(axis), (degrees * Math.PI) / 180))
    .multiply(at(p.negate()));
}

// The system has six columns per body. Each joint row touches at most two
// bodies. A damped normal equation picks the smallest update when a rod
// can twist freely and therefore has no unique roll.
class Equations {
  readonly a: Float64Array;
  readonly b: Float64Array;
  max = 0;
  constructor(readonly n: number) {
    this.a = new Float64Array(n * n);
    this.b = new Float64Array(n);
  }
  add(error: number, ...parts: [Body | undefined, Vector3, Vector3][]) {
    this.max = Math.max(this.max, Math.abs(error));
    const pairs: [number, number][] = [];
    for (const [body, t, r] of parts) {
      if (!body) continue;
      for (let i = 0; i < 3; i++) {
        const u = t.getComponent(i),
          v = r.getComponent(i);
        if (u) pairs.push([body.index + i, u]);
        if (v) pairs.push([body.index + i + 3, v]);
      }
    }
    for (const [i, u] of pairs) {
      this.b[i] -= error * u;
      for (const [j, v] of pairs) this.a[i * this.n + j] += u * v;
    }
  }
  step() {
    const { a, b, n } = this;
    for (let i = 0; i < n; i++) a[i * n + i] += 1e-8;
    for (let i = 0; i < n; i++) {
      const diag = a[i * n + i];
      for (let j = i + 1; j < n; j++) {
        const d = a[j * n + i] / diag;
        if (!d) continue;
        for (let k = i + 1; k < n; k++) a[j * n + k] -= d * a[i * n + k];
        b[j] -= d * b[i];
      }
    }
    for (let i = n - 1; i >= 0; i--) {
      for (let j = i + 1; j < n; j++) b[i] -= a[i * n + j] * b[j];
      b[i] /= a[i * n + i];
    }
    return b;
  }
}
export function solve(m: Mechanism, values: number[], previous?: Map<number, Matrix4>) {
  const bodies = new Map<number, Body>();
  if (m.joints.length > 1024 || m.drives.length > 128)
    throw Error('Split the mechanism into smaller assemblies.');
  for (const j of m.joints) {
    if (bodies.has(j.a)) continue;
    const base = vector(j.at);
    const last = previous?.get(j.a);
    bodies.set(j.a, {
      base,
      offset: last ? base.clone().applyMatrix4(last).sub(base) : new Vector3(),
      rotation: last ? new Quaternion().setFromRotationMatrix(last) : new Quaternion(),
      index: bodies.size * 6,
    });
  }
  if (bodies.size > 128) throw Error('Solve at most 128 linked bodies at once.');
  const controls = m.drives.map((d, k) => {
    const value = values[k] ?? 0,
      body = bodies.get(d.id);
    if (
      !body ||
      !Number.isFinite(value) ||
      value < Math.min(0, ...d.by) - 1e-9 ||
      value > Math.max(0, ...d.by) + 1e-9
    )
      throw Error('Drive target outside its range.');
    return { value, body, p: vector(d.at), toward: vector(d.toward) };
  });
  const joints = m.joints.map((j) => {
    const a = bodies.get(j.a),
      b = bodies.get(j.b),
      p = vector(j.at);
    const axis = j.axis && vector(j.axis);
    const side = axis && cross(axis, Math.abs(axis.y) < 0.9 ? basis[1] : basis[0]).normalize();
    const axes = axis && side ? [side, cross(axis, side)] : [];
    return {
      a,
      b,
      p,
      axis,
      axes,
      slide: j.kind === 'slide',
      driven: controls.some((d) => d.body === a),
    };
  });
  const zero = new Vector3();
  let residual = Infinity;
  for (let iteration = 0; iteration < 48; iteration++) {
    const eq = new Equations(6 * bodies.size);
    for (const { a, b, p, axis, axes, slide, driven } of joints) {
      const delta = world(a, p).sub(world(b, p)),
        u = arm(a, p),
        v = arm(b, p);
      const sides = axes.map((e) => turn(b, e));
      for (const e of slide ? sides : basis) {
        const back = cross(e, v);
        if (slide) back.add(cross(e, delta));
        eq.add(delta.dot(e), [a, e, cross(u, e)], [b, e.clone().negate(), back]);
      }
      if (axis) {
        const line = turn(a, axis);
        function align(x: Vector3, y: Vector3) {
          const s = cross(x, y).multiplyScalar(0.1);
          eq.add(x.dot(y) * 0.1, [a, zero, s], [b, zero, s.clone().negate()]);
        }
        for (const e of sides) align(line, e);
        if (slide && driven) align(turn(a, axes[0]), sides[1]);
      }
    }
    for (const { body, p, toward, value } of controls) {
      const error = world(body, p).sub(p).dot(toward) - value;
      eq.add(error, [body, toward, cross(arm(body, p), toward)]);
    }
    residual = eq.max;
    if (residual < 1e-8) {
      const pose = new Map<number, Matrix4>();
      for (const [id, b] of bodies) {
        pose.set(
          id,
          at(b.offset.clone().add(b.base))
            .multiply(new Matrix4().makeRotationFromQuaternion(b.rotation))
            .multiply(at(b.base.clone().negate())),
        );
      }
      return { pose, residual };
    }
    const x = eq.step();
    let k = 1;
    for (const b of bodies.values()) {
      const i = b.index + 3;
      k = Math.min(k, 0.35 / (Math.hypot(x[i], x[i + 1], x[i + 2]) || 0.35));
    }
    for (const b of bodies.values()) {
      const i = b.index,
        v = new Vector3(x[i + 3], x[i + 4], x[i + 5]);
      b.offset.addScaledVector(new Vector3(x[i], x[i + 1], x[i + 2]), k);
      const angle = v.length() * k;
      if (angle)
        b.rotation.premultiply(new Quaternion().setFromAxisAngle(v.normalize(), angle)).normalize();
    }
  }
  throw Error(
    'The joints cannot reach this drive position. Remaining error ' +
      (1000 * residual).toFixed(4) +
      ' mm.',
  );
}
