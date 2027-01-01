// One limb as a plain tube: few sides, a round end, its start left open inside whatever carries it.
import { add, clamp, cross, type Line, square } from './curve.js';
/** Steady axes along a line: they turn with it but never spin round it. */
export function frames(line: Line, stops: number[], first?: number[]) {
  const out = [];
  let u = first;
  for (const s of stops) {
    const t = line.way(s);
    u = square(u ?? (Math.abs(t[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0]), t);
    out.push({ s, t, u, v: cross(t, u), ...line.at(s) });
  }
  return out;
}
export function tube(
  line: Line,
  { sides = 5, every = 3.5, from = 0, strip = [0, 1], repeat = 0.35, close = 1.3, collar = 0 } = {},
) {
  const g: Record<'positions' | 'normals' | 'uvs' | 'indices' | 'at', number[]> = {
    positions: [],
    normals: [],
    uvs: [],
    indices: [],
    at: [],
  };
  const stops = close ? needed(line, from, close) : [from];
  while (stops[stops.length - 1] < line.long - 1e-6) {
    const s = stops[stops.length - 1],
      step = clamp(line.at(s).r * every * 2, 0.06, 0.5);
    stops.push(s + step > line.long - step * 0.4 ? line.long : s + step);
  }
  // where it comes out of a thicker limb it is half as thick again, so that no sharp crease shows
  const r0 = line.at(0).r,
    swell = (s: number) =>
      collar ? 1 + 0.6 * Math.max(0, 1 - Math.max(0, s - collar * 0.9) / (2.5 * r0)) ** 2 : 1;
  if (collar)
    for (const s of [collar * 0.9, collar * 0.9 + r0, collar * 0.9 + 2.5 * r0])
      if (s < line.long * 0.6) {
        const i = stops.findIndex((q) => q > s + 1e-3);
        if (i > 0 && Math.abs(stops[i - 1] - s) > 1e-3) stops.splice(i, 0, s);
      }
  const F = frames(line, stops),
    base = g.positions.length / 3;
  let v = 0;
  F.forEach((f, j) => {
    if (j) v += (f.s - F[j - 1].s) / repeat;
    const r = (j === F.length - 1 ? f.r * 0.25 : f.r) * swell(f.s);
    for (let i = 0; i <= sides; i++) {
      const a = (i / sides) * 2 * Math.PI,
        n = add(
          f.u.map((q) => q * Math.cos(a)),
          f.v,
          Math.sin(a),
        );
      g.positions.push(...add(f.p, n, r));
      g.normals.push(...n);
      g.uvs.push(strip[0] + ((strip[1] - strip[0]) * i) / sides, v);
      g.at?.push(f.s);
      if (j && i) {
        const q = base + j * (sides + 1) + i,
          p = q - sides - 1;
        g.indices.push(p - 1, p, q, p - 1, q, q - 1);
      }
    }
  });
  return g;
}
/** Only as many stops as the bend needs: a stretch goes on while the line stays within a share `close` of its thickness (and 4 mm) from the chord. */
export function needed(line: Line, from: number, close: number) {
  const out = [from],
    end = line.long;
  while (out[out.length - 1] < end - 1e-6) {
    const s = out[out.length - 1];
    let best = Math.min(end, s + 0.1);
    for (let e = s + 0.2; ; e += 0.1) {
      const stop = Math.min(e, end),
        a = line.at(s),
        b = line.at(stop),
        d = [0, 1, 2].map((k) => b.p[k] - a.p[k]),
        l2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2 || 1;
      let off = 0;
      for (let q = s + 0.05; q < stop; q += 0.05) {
        const m = line.at(q),
          v = [0, 1, 2].map((k) => m.p[k] - a.p[k]),
          t = (v[0] * d[0] + v[1] * d[1] + v[2] * d[2]) / l2;
        off = Math.max(off, Math.hypot(...[0, 1, 2].map((k) => v[k] - d[k] * t)) - 0.01 - m.r * close);
      }
      if (off > 0) break;
      best = stop;
      if (stop >= end) break;
    }
    out.push(best);
  }
  return out;
}
