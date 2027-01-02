// Stiff pieces: ball, box, bar, rod, and cutting one from another. They are made round their own zero; the maker puts them where `add` says.
import Module from 'manifold-rider';
import { add, cross, len, Place, spot, sub, Thing, unit } from './base.mjs';

const wasm = await Module();
wasm.setup();
const { Manifold } = wasm;
export class Solid extends Thing {
  constructor(form, look, from) {
    super('solid');
    Object.assign(this, { form, look, from });
  }
  cut(...others) {
    return new Solid(
      others.reduce((a, b) => a.subtract(b.form), this.form),
      this.look,
      this.from,
    );
  }
  get box() {
    return this.form.boundingBox();
  }
  get top() {
    return this.box.max[1];
  }
  get points() {
    const m = this.form.getMesh();
    return { P: Float64Array.from(m.vertProperties), I: Int32Array.from(m.triVerts) };
  }
}
const ends = (v) => (Array.isArray(v) ? v : [v, v]);
export const box = (size, look) => new Solid(Manifold.cube(size, true), look);
/** A ball round a place: a place on a sheet is known only once that sheet is laid, so then it stays round zero and waits. */
export const ball = (at, r, look) => {
  const waits = Boolean(at?.sheet),
    c = waits ? [0, 0, 0] : spot(at);
  return new Solid(Manifold.sphere(r, r > 0.01 ? 16 : 8).translate(c), look, waits ? at : undefined);
};
const hull = (rings) => Manifold.hull(rings.flat());
function ring(c, _d, across, deep, w, h, n) {
  return Array.from({ length: n }, (_, i) => {
    const a = (2 * Math.PI * (i + (n === 4 ? 0.5 : 0))) / n,
      k = n === 4 ? Math.SQRT2 : 1;
    return add(add(c, across, (w / 2) * k * Math.cos(a)), deep, (h / 2) * k * Math.sin(a));
  });
}
const frame = (a, b) => {
  const d = unit(sub(b, a)),
    z = Math.abs(d[2]) > 0.9 ? [0, 1, 0] : [0, 0, 1],
    across = unit(cross(d, z));
  return [d, across, cross(across, d)];
};
/** A flat bar from place to place: as wide as `width` across, and `depth` from its back to its front. */
export const bar = (from, to, { width, depth }, look) => {
  const [a, b] = [spot(from), spot(to)],
    f = frame(a, b),
    [w, h] = [ends(width), ends(depth)];
  return new Solid(hull([ring(a, ...f, w[0], h[0], 4), ring(b, ...f, w[1], h[1], 4)]), look);
};
export const rod = (from, to, r, look) => {
  const [a, b] = [spot(from), spot(to)],
    f = frame(a, b),
    q = ends(r);
  return new Solid(
    hull([ring(a, ...f, 2 * q[0], 2 * q[0], 12), ring(b, ...f, 2 * q[1], 2 * q[1], 12)]),
    look,
  );
};
export const spread = (count, from, to) =>
  Array.from({ length: count }, (_, i) => from + ((to - from) * i) / Math.max(1, count - 1));
export { len, Place };
