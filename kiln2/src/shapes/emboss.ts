import { BufferGeometry, ExtrudeGeometry, Float32BufferAttribute, Shape, Vector2, Vector3 } from 'three';
import type { Pair } from '../record/data.js';
import type { Outline } from './path.js';

// Map unrolled coordinates to distances along and around a turned surface.
// Distance across the shoulder follows its arc, even as the profile turns back.
export function relief(
  rows: Pair[],
  blocks: (Pair[] | Outline)[],
  { high, rounding = 0, slope = 0 }: { high: number; rounding?: number; slope?: number },
) {
  if (!rows || !(high > 0 && rounding >= 0 && rounding < high / 2 && Math.abs(slope) < 80))
    throw Error('Choose a turned surface and a positive height with room for rounding.');
  const profile = rows.map(([x, y]) => new Vector2(x, y));
  const radius = Math.max(...rows.map((r) => r[0]));
  const top = profile.findIndex((p) => p.x === radius);
  const paths = [-1, 1].map((step) => {
    const out = [profile[top]];
    for (let i = top + step; profile[i]; i += step) {
      if (out[out.length - 1].distanceTo(profile[i]) > 1e-10) out.push(profile[i]);
    }
    return out;
  });
  if (paths[1][1]?.y < paths[0][1]?.y) paths.reverse();
  function locate(x: number, y: number, h: number) {
    const side = y < 0 ? -1 : 1,
      path = paths[y < 0 ? 0 : 1];
    let d = Math.abs(y);
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1],
        b = path[i],
        len = a.distanceTo(b);
      if (d > len + 1e-7) {
        d -= len;
        continue;
      }
      const along = a.clone().lerp(b, d / len);
      const normal = new Vector2(b.y - a.y, a.x - b.x).normalize().multiplyScalar(side);
      if (i === 1) normal.lerp(new Vector2(1, 0), 1 - d / len).normalize();
      along.addScaledVector(normal, h);
      const angle = x / radius;
      return new Vector3(Math.sin(angle) * along.x, along.y, Math.cos(angle) * along.x);
    }
    throw Error('A block extends past the turned profile.');
  }
  const p: number[] = [],
    v = new Vector3(),
    w = new Vector3();
  for (const block of blocks) {
    const list = Array.isArray(block) ? block : block.points;
    const poly = list.map(([x, y]) => new Vector2(x, y));
    const center = poly.reduce((a, b) => a.add(b), new Vector2()).multiplyScalar(1 / poly.length);
    const r = Math.min(
      ...poly.map((a, i) => {
        const edge = poly[(i + 1) % poly.length].clone().sub(a);
        return Math.abs(edge.cross(center.clone().sub(a))) / edge.length();
      }),
    );
    const sink = Math.min(0.002, high * 0.2);
    const g = new ExtrudeGeometry(new Shape(poly), {
      depth: high + sink - 2 * rounding,
      steps: 4,
      bevelEnabled: rounding > 0,
      bevelSegments: 2,
      bevelThickness: rounding,
      bevelSize: rounding,
      bevelOffset: -rounding,
    });
    const attr = g.getAttribute('position');
    const map = (i: number) => {
      const h = attr.getZ(i) + rounding - sink;
      const f = 1 - (Math.max(0, h) * Math.tan((slope * Math.PI) / 180)) / r;
      if (!(f > 0)) throw Error('Reduce the slope of the raised block.');
      return new Vector3(
        center.x + (attr.getX(i) - center.x) * f,
        center.y + (attr.getY(i) - center.y) * f,
        h,
      );
    };
    function facet(a: Vector3, b: Vector3, c: Vector3, depth: number) {
      if (depth && Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) > 0.026) {
        const ab = a.clone().lerp(b, 0.5),
          bc = b.clone().lerp(c, 0.5),
          ca = c.clone().lerp(a, 0.5);

        facet(a, ab, ca, depth - 1);
        facet(ab, b, bc, depth - 1);
        facet(ca, bc, c, depth - 1);
        facet(ab, bc, ca, depth - 1);
      } else {
        a = locate(a.x, a.y, a.z);
        b = locate(b.x, b.y, b.z);
        c = locate(c.x, c.y, c.z);
        if (v.subVectors(b, a).cross(w.subVectors(c, a)).lengthSq() > 1e-24)
          p.push(...a.toArray(), ...b.toArray(), ...c.toArray());
      }
    }
    for (let i = 0; i < attr.count; i += 3) facet(map(i), map(i + 1), map(i + 2), 2);
  }
  const result = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(p, 3));
  result.computeVertexNormals();
  return result;
}
