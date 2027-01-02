// wrap(over, { along, round, off, thick, rim, loose, corner }, look): cloth or plate round a line of places, over whatever is there.
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { add, Bone, cross, dot, facing, len, Place, spot, sub, Thing, unit } from './base.mjs';
import { surfaceOf } from './forms.mjs';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const KNOWN = ['along', 'round', 'off', 'thick', 'rim', 'loose', 'fall', 'corner'];
/** A line through places that turns gently at each of them: where it is, and which way it goes, so many metres from its start. */
export function lineOf(places) {
  const P = places.map((p) => spot(p)),
    at = [0];
  for (let i = 1; i < P.length; i++) at.push(at[i - 1] + len(sub(P[i], P[i - 1])));
  const long = at.at(-1),
    dir = P.slice(1).map((p, i) => unit(sub(p, P[i])));
  const on = (s) => {
    let i = 0;
    while (i < dir.length - 1 && s > at[i + 1]) i++;
    return { p: add(P[i], dir[i], s - at[i]), i };
  };
  const way = (s) => {
    let d = [0, 0, 0];
    for (let k = -4; k <= 4; k++) d = add(d, dir[on(clamp(s + k * 0.01, 0, long)).i]);
    return unit(d);
  };
  return { long, on, way, at };
}
export class Sheet extends Thing {
  constructor(over, o, look) {
    super('sheet');
    for (const k of Object.keys(o))
      if (!KNOWN.includes(k)) throw new Error(`wrap takes ${KNOWN.join(', ')}, not "${k}"`);
    if (!Array.isArray(o.along) || o.along.length < 2)
      throw new Error('wrap: `along` is a list of at least two places');
    if (!(o.thick > 0)) throw new Error('wrap: needs `thick`, in metres');
    if (!look?.isLook) throw new Error('wrap: needs a look last, such as wrap(arm, { ... }, steel)');
    const fit = typeof o.round === 'function' ? o.round : undefined; // an edge that changes along the line, such as the arm holes of a breast plate
    if (fit) {
      const all = Array.from({ length: 21 }, (_, i) => fit({ share: i / 20 }));
      o = { ...o, round: [Math.min(...all.map((r) => r[0])), Math.max(...all.map((r) => r[1]))] };
    }
    Object.assign(this, {
      over: [over].flat(),
      o: { off: 0, rim: 0, corner: 0, loose: 0.05, ...o },
      fit,
      look,
      line: lineOf(o.along),
    });
  }
  /** A place on its outside: metres from its start and degrees round its line. It is known once the sheet is laid. */
  at(along, round = 0) {
    return { sheet: this, along, round };
  }
}
export const wrap = (over, o, look) => new Sheet(over, o, look);

/** How far out a built sheet reaches from a place, going a way. */
export function hitsOf(built) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(built.P), 3));
  g.setIndex(Array.from(built.I));
  const tree = new MeshBVH(g),
    ray = new THREE.Ray();
  return (p, d) => {
    ray.origin.set(...p);
    ray.direction.set(...d);
    return tree.raycast(ray, THREE.DoubleSide).map((h) => h.distance);
  };
}
export function outOf(built) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(built.P), 3));
  g.setIndex(Array.from(built.I));
  const tree = new MeshBVH(g),
    ray = new THREE.Ray();
  return (p, d) => {
    ray.origin.set(...p);
    ray.direction.set(...d);
    let far = 0;
    for (const h of tree.raycast(ray, THREE.DoubleSide))
      if (h.distance < 0.2) far = Math.max(far, h.distance);
    return far;
  };
}
/**
 * The inside of a sheet as rows and columns of points. It spans hollows narrower than `span` (along, round), and it keeps `off` from whatever it lies on,
 * in every one of `forms` (the same flesh turned different ways, for a plate that flesh turns in).
 */
export function lay(
  sheet,
  {
    forms = [],
    sheets = [],
    size = 0.007,
    span = [0.03, 0.03],
    line = sheet.line,
    dir = (s, a) => facing(line.way(s), a),
    hand = handed(line.way(0)),
    near = 0.045,
  } = {},
) {
  const { o } = sheet,
    closed = !o.round,
    [a0, a1] = o.round ?? [-180, 180],
    outs = sheets.map(hitsOf);
  const reach = (s, a) => {
    const { p } = line.on(s),
      d = dir(s, a);
    let r = 0;
    for (const f of forms) {
      try {
        r = Math.max(r, len(sub(surfaceOf(f, p, d).at, p)));
      } catch {
        /* nothing there */
      }
    }
    const H = outs.flatMap((f) => f(p, d)).sort((u, v) => u - v);
    if (!forms.length && H.length) r = H[0];
    for (const h of H) if (h <= r + near) r = Math.max(r, h);
    return r;
  }; // things that lie on each other count, an arm that hangs beside them does not
  let mean = 0;
  for (let k = 0; k < 24; k++) mean += reach(((k % 4) / 3) * line.long, a0 + ((a1 - a0) * k) / 24) / 24;
  const wide = ((a1 - a0) * Math.PI * (mean + o.thick)) / 180,
    cols = closed ? 2 * Math.round(wide / size / 2) : Math.max(8, Math.round(wide / size)),
    rows = Math.max(3, Math.round(line.long / size)),
    C = closed ? cols : cols + 1;
  const D = new Float64Array((rows + 1) * C),
    look = (E, i, j) => E[clamp(i, 0, rows) * C + (closed ? (j + 4 * C) % C : clamp(j, 0, cols))];
  const turn = (i, j) => {
    if (sheet.fit) {
      const [b0, b1] = sheet.fit({ share: i / rows, along: (i / rows) * line.long });
      return [(i / rows) * line.long, b0 + ((b1 - b0) * j) / cols];
    }
    if (!o.corner) return [(i / rows) * line.long, a0 + ((a1 - a0) * j) / cols];
    const v = (2 * i) / rows - 1,
      u = (2 * j) / cols - 1;
    return [
      ((v * Math.sqrt(1 - (o.corner * u * u) / 2) + 1) / 2) * line.long,
      a0 + ((a1 - a0) * (u * Math.sqrt(1 - (o.corner * v * v) / 2) + 1)) / 2,
    ];
  };
  for (let i = 0; i <= rows; i++) for (let j = 0; j < C; j++) D[i * C + j] = reach(...turn(i, j));
  const ri = Math.round(span[0] / 2 / (line.long / rows)),
    rj = Math.min(Math.round(span[1] / 2 / (wide / cols)), C >> 2);
  const over = (E, f) => {
    const out = new Float64Array(E.length);
    for (let i = 0; i <= rows; i++)
      for (let j = 0; j < C; j++) out[i * C + j] = f((p, q) => look(E, i + p, j + q));
    return out;
  };
  const inside = (p, q) => (p / (ri + 0.5)) ** 2 + (q / (rj + 0.5)) ** 2;
  let E = D;
  if (ri + rj) {
    // the widest near here, then the middle of that: a skin stretched over the high places
    E = over(D, (g) => {
      let b = 0;
      for (let p = -ri; p <= ri; p++)
        for (let q = -rj; q <= rj; q++) if (inside(p, q) <= 1) b = Math.max(b, g(p, q));
      return b;
    });
    E = over(E, (g) => {
      let s = 0,
        w = 0;
      for (let p = -ri; p <= ri; p++)
        for (let q = -rj; q <= rj; q++) {
          const k = Math.exp(-1.5 * inside(p, q));
          s += k * g(p, q);
          w += k;
        }
      return s / w;
    });
  }
  if (o.fall) {
    const off = (i, j) => {
      const [s, a] = turn(i, j);
      return typeof o.off === 'function' ? o.off({ along: s, round: a, share: s / line.long }) : 0;
    };
    E = E.slice();
    for (let i = 1; i <= rows; i++)
      for (let j = 0; j < C; j++)
        E[i * C + j] = Math.max(
          E[i * C + j],
          E[(i - 1) * C + j] + Math.max(0, off(i - 1, j) - off(i, j)),
        );
  }
  const X = new Float64Array(E.length * 3),
    along = new Float64Array(E.length),
    round = new Float64Array(E.length);
  for (let i = 0; i <= rows; i++)
    for (let j = 0; j < C; j++) {
      const k = i * C + j,
        [s, a] = turn(i, j),
        off = typeof o.off === 'function' ? o.off({ along: s, round: a, share: s / line.long }) : o.off,
        q = add(line.on(s).p, dir(s, a), E[k] + off);
      X.set(q, k * 3);
      along[k] = s;
      round[k] = a;
    }
  return {
    X,
    rows,
    cols,
    C,
    closed,
    along,
    round,
    wide,
    long: line.long,
    hand,
    span: [a0, a1],
    fit: sheet.fit,
  };
}
export const handed = (d) => {
  const z = facing(d, 0),
    r = facing(d, 90);
  return dot(cross(d, z), r) > 0 ? -1 : 1;
};

/** Which way is out, and which way the sheet runs, at every point of the rows and columns. */
export function frame({ rows, C, closed, hand }, X) {
  const N = new Float64Array(X.length),
    T = new Float64Array(X.length),
    at = (i, j) => (clamp(i, 0, rows) * C + (closed ? (j + C) % C : clamp(j, 0, C - 1))) * 3;
  for (let i = 0; i <= rows; i++)
    for (let j = 0; j < C; j++) {
      const a = at(i - 1, j),
        b = at(i + 1, j),
        c = at(i, j - 1),
        d = at(i, j + 1),
        k = (i * C + j) * 3,
        u = [X[b] - X[a], X[b + 1] - X[a + 1], X[b + 2] - X[a + 2]],
        v = [X[d] - X[c], X[d + 1] - X[c + 1], X[d + 2] - X[c + 2]];
      const n = unit(cross(u, v)).map((q) => q * hand),
        t = unit(u);
      N.set(n, k);
      T.set(t, k);
    }
  return { N, T };
}
/**
 * The sheet as triangles: an outside, an edge with the thickness of the sheet (rolled if it has a `rim`), and a strip of inside at each end.
 * `swell` is how much the look lifts each outside point. Every point knows which point of the rows and columns it came from.
 */
export function raise(sheet, grid, { deep = 0.035 } = {}) {
  const { o } = sheet,
    { rows, cols, C, closed, along, round, wide, long } = grid,
    T = o.thick,
    r = o.rim,
    list = [],
    I = [];
  if (closed) {
    // the outside runs over a bead (a rolled edge), or round the thickness of the cloth, to the inside
    const lip = (row, sign) =>
      Array.from({ length: r ? 9 : deep ? 4 : 3 }, (_, k) => {
        const q = ((r ? 210 - 37.5 * k : deep ? 54 - 36 * k : 50 - 65 * k) * Math.PI) / 180;
        return r
          ? { row, t: sign * Math.cos(q) * r, off: T + 0.5 * r + Math.sin(q) * r, side: 1 }
          : { row, t: sign * Math.cos(q) * T * 0.5, off: T * 0.5 + Math.sin(q) * T * 0.5, side: 1 };
      });
    const n = Math.min(rows, Math.max(2, Math.round(deep / (long / rows)))),
      inside = (row, sign) =>
        Array.from({ length: deep ? n + 1 : 0 }, (_, k) => ({
          row: row - sign * k,
          t: 0,
          off: 0,
          side: 0,
        }));
    const R = [
      ...inside(0, -1).reverse(),
      ...lip(0, -1).reverse(),
      ...Array.from({ length: rows + 1 }, (_, row) => ({ row, t: 0, off: T, side: 1 })),
      ...lip(rows, 1),
      ...inside(rows, 1),
    ];
    const w = cols + 1;
    let run = 0;
    R.forEach((q, i) => {
      const p = R[i - 1];
      if (p) run += Math.hypot(((q.row - p.row) * long) / rows + q.t - p.t, q.off - p.off);
      for (let j = 0; j <= cols; j++)
        list.push({
          node: q.row * C + (j % C),
          t: q.t,
          off: q.off,
          side: q.side,
          body: q.t === 0 && q.side === 1,
          flat: [(wide * j) / cols, run],
          along: (q.row * long) / rows + q.t,
          round: -180 + (360 * j) / cols,
          chart: 0,
        });
    });
    for (let i = 0; i < R.length - 1; i++)
      for (let j = 0; j < cols; j++)
        quad(I, i * w + j, i * w + j + 1, (i + 1) * w + j + 1, (i + 1) * w + j, grid.hand, (i + j) % 2);
  } else {
    const edge = (i, j) => Math.min(1, 3.2 * Math.min(i / rows, 1 - i / rows, j / cols, 1 - j / cols)); // a plate that thins to its edge
    for (const side of [1, 0])
      for (let i = 0; i <= rows; i++)
        for (let j = 0; j < C; j++) {
          const k = i * C + j;
          list.push({
            node: k,
            t: 0,
            off: side ? T * (0.1 + 0.9 * Math.sqrt(1 - (1 - edge(i, j)) ** 2)) : -0.0005,
            side: 1,
            body: side === 1,
            flat: [(wide * (round[k] - o.round[0])) / (o.round[1] - o.round[0]), along[k]],
            along: along[k],
            round: round[k],
            chart: 1 - side,
          });
        }
    const b = (rows + 1) * C;
    for (let i = 0; i < rows; i++)
      for (let j = 0; j < cols; j++)
        quad(I, i * C + j, i * C + j + 1, (i + 1) * C + j + 1, (i + 1) * C + j, grid.hand, (i + j) % 2);
    // the thin sides are a skirt of the outside, laid flat round it
    const skirt = new Map(),
      low = (k) => {
        if (!skirt.has(k)) {
          const i = Math.floor(k / C),
            j = k % C,
            q = list[k];
          skirt.set(k, list.length);
          list.push({
            ...q,
            off: -0.0005,
            body: false,
            flat: [
              q.flat[0] + (j === 0 ? -T : j === cols ? T : 0),
              q.flat[1] + (i === 0 ? -T : i === rows ? T : 0),
            ],
          });
        }
        return skirt.get(k);
      };
    const side = (p, q) => quad(I, p, low(p), low(q), q, grid.hand, 0);
    for (let j = 0; j < cols; j++) {
      side(j, j + 1);
      side(rows * C + j + 1, rows * C + j);
    }
    for (let i = 0; i < rows; i++) {
      side((i + 1) * C, i * C);
      side(i * C + cols, (i + 1) * C + cols);
    }
  }
  const put = (X, lift) => {
    const { N, T: way } = frame(grid, X),
      P = new Float64Array(list.length * 3),
      press = closed ? pressed(grid, X, N, T + (lift ? Math.max(...lift) : 0)) : undefined;
    list.forEach((q, i) => {
      const k = q.node * 3,
        h = (q.off + (lift && q.body ? lift[i] : 0)) * (press && q.body ? press[q.node] : 1);
      for (let c = 0; c < 3; c++) P[i * 3 + c] = X[k + c] + N[k + c] * h + way[k + c] * q.t;
    });
    return P;
  };
  return {
    list,
    I: Int32Array.from(I),
    put,
    flat: list.flatMap((q) => q.flat),
    chart: list.map((q) => q.chart),
    long,
    wide,
    closed,
  };
}
/** For every point, the share of its thickness that fits before the outside would cross over itself in a fold. */
function pressed({ rows, C }, X, N, most) {
  const n = X.length / 3,
    s = new Float64Array(n).fill(1),
    links = [];
  for (let i = 0; i <= rows; i++)
    for (let j = 0; j < C; j++) {
      const k = i * C + j;
      if (i < rows) links.push(k, k + C);
      links.push(k, i * C + ((j + 1) % C));
    }
  for (let q = 0; q < links.length; q += 2) {
    const a = links[q] * 3,
      b = links[q + 1] * 3,
      d = [0, 1, 2].map((c) => X[b + c] - X[a + c]),
      l2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2,
      closer = d.reduce((t, v, c) => t + v * (N[b + c] - N[a + c]), 0); // how fast the outside ends of the two come together
    if (closer < 0) {
      const fits = (0.75 * l2) / (-closer * most);
      if (fits < 1) {
        s[links[q]] = Math.min(s[links[q]], fits);
        s[links[q + 1]] = Math.min(s[links[q + 1]], fits);
      }
    }
  }
  let t = s;
  for (let pass = 0; pass < 4; pass++) {
    const o = new Float64Array(n),
      w = new Float64Array(n);
    for (let q = 0; q < links.length; q += 2) {
      const [a, b] = [links[q], links[q + 1]];
      o[a] += t[b];
      w[a]++;
      o[b] += t[a];
      w[b]++;
    }
    t = t.map((v, i) => Math.min(s[i], (v + o[i]) / (1 + w[i])));
  }
  return t.map((v) => Math.max(0.15, v));
}
function quad(I, a, b, c, d, hand, other) {
  for (const [p, q, r] of other
    ? [
        [a, b, d],
        [b, c, d],
      ]
    : [
        [a, b, c],
        [a, c, d],
      ])
    hand > 0 ? I.push(p, r, q) : I.push(p, q, r);
}
