// sole(form, { from, to, ... }, look): what a shoe stands on. Its outline is the outline of the form at one height, a little wider; its underside is flat on the ground, with the arch raised.
import { Place, spot, Thing } from './base.mjs';
export class Sole extends Thing {
  constructor(form, o, look) {
    super('sole');
    if (!form?.isForm) throw new Error('sole: needs the form of the shoe first');
    Object.assign(this, {
      form,
      o: { at: 0.004, out: 0.0045, thick: 0.011, arch: 0.005, rise: 0.006, ...o },
      look,
    });
  }
}
export const sole = (form, o, look) => new Sole(form, o, look);
/** Rings from the top of the welt down the side and in under the foot. `along` runs round the edge, `across` from the top in, both in metres. */
export function soleMesh({ form, o }, count = 48) {
  const A = spot(o.from),
    B = spot(o.to),
    d = [B[0] - A[0], 0, B[2] - A[2]],
    long = Math.hypot(d[0], d[2]),
    f = [d[0] / long, d[2] / long],
    s = [f[1], -f[0]],
    straight = long * 1.0,
    turn = 0.14,
    all = 2 * straight + 2 * turn,
    rays = [];
  for (let k = 0; k < count; k++) {
    let t = (k / count) * all,
      c,
      a; // once round a long oval: up one side, round the toe, back, round the heel
    if (t < straight) {
      c = t / straight;
      a = 90;
    } else {
      t -= straight;
      if (t < turn) {
        c = 1;
        a = 90 - (180 * t) / turn;
      } else {
        t -= turn;
        if (t < straight) {
          c = 1 - t / straight;
          a = -90;
        } else {
          t -= straight;
          c = 0;
          a = -90 - (180 * t) / turn;
        }
      }
    }
    const q = (a * Math.PI) / 180,
      w = [f[0] * Math.cos(q) + s[0] * Math.sin(q), f[1] * Math.cos(q) + s[1] * Math.sin(q)],
      p = [A[0] + d[0] * c, A[2] + d[2] * c];
    let lo = 0,
      hi = 0.12;
    for (let n = 0; n < 24; n++) {
      const m = (lo + hi) / 2;
      if (form(p[0] + w[0] * m, o.at, p[1] + w[1] * m) < 0) lo = m;
      else hi = m;
    }
    rays.push({
      p,
      w,
      r: lo,
      c: (f[0] * (p[0] + w[0] * lo - A[0]) + f[1] * (p[1] + w[1] * lo - A[2])) / long,
    });
  }
  for (let r = 0; r < 3; r++) {
    const R = rays.map((q) => q.r);
    rays.forEach((q, i) => {
      q.r = (R[(i + count - 1) % count] + 2 * R[i] + R[(i + 1) % count]) / 4;
    });
  }
  const ease = (a, b, x) => {
      const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
      return t * t * (3 - 2 * t);
    },
    low = (c) =>
      -o.thick +
      o.arch * ease(0.16, 0.27, c) * (1 - ease(0.5, 0.64, c)) +
      o.rise * ease(0.95, 1.35, c) ** 2; // the arch stands off the ground, the toe rises
  const rows = [
    [-0.006, () => 0.0035],
    [o.out - 0.0012, () => 0.003],
    [o.out, () => 0.0012],
    [o.out - 0.0006, () => -0.0022],
    [o.out - 0.0022, () => -0.0032],
    [o.out - 0.0022, (c) => low(c) + 0.0015],
    [o.out - 0.0038, (c) => low(c)],
    [-0.014, (c) => low(c)],
  ];
  const P = [],
    I = [],
    along = [],
    across = [];
  rows.forEach(([out, y], j) => {
    let run = 0,
      last;
    for (let k = 0; k <= count; k++) {
      const q = rays[k % count],
        e = q.r + out,
        x = q.p[0] + q.w[0] * e,
        z = q.p[1] + q.w[1] * e;
      if (last) run += Math.hypot(x - last[0], z - last[1]);
      last = [x, z];
      P.push(x, y(q.c) + (j < 5 ? o.rise * ease(0.95, 1.35, q.c) ** 2 : 0), z);
      along.push(run);
      across.push(j);
    }
  });
  const w = count + 1;
  for (let j = 0; j + 1 < rows.length; j++)
    for (let k = 0; k < count; k++) {
      const a = j * w + k,
        b = a + 1,
        c = a + w,
        e = c + 1;
      I.push(a, c, b, b, c, e);
    }
  const base = (rows.length - 1) * w;
  for (let k = 0; k < count / 2 - 1; k++) {
    const a = base + k,
      b = base + k + 1,
      c = base + count - 1 - k,
      e = base + count - 2 - k;
    if (b >= e) break;
    I.push(a, c, b, b, c, e);
  } // the underside, in strips from side to side
  // laid flat: the side as a long strip, the underside as it is
  return { P: Float64Array.from(P), I: Int32Array.from(I), along, across, count, rows: rows.length };
}
