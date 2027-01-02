import { Box3, BufferGeometry, Float32BufferAttribute, Matrix4, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import type { RecordData, Shape } from '../record/data.js';

export interface Fault {
  kind: 'apart' | 'short' | 'distance' | 'inside' | 'unused' | 'floats';
  a: number;
  b: number;
  mm: number;
  when: number;
  message: string;
}
const tolerance = 0.000001;
function geometry(s: Shape) {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(s.positions, 3));
  g.setIndex(s.indices);
  g.computeBoundingBox();
  const bounds = g.boundingBox ?? new Box3();
  const half = bounds.getSize(new Vector3()).multiplyScalar(0.5);
  const tree = new MeshBVH(g);
  Object.assign(g, { boundsTree: tree });
  return { g, bounds, tree, half, box: s.box, ring: s.ring, rod: s.rod };
}
type Geometry = ReturnType<typeof geometry>;
function pose(geometry: Geometry, matrix: Matrix4) {
  const axes = [0, 1, 2].map((i) => new Vector3().setFromMatrixColumn(matrix, i));
  const center = geometry.bounds.getCenter(new Vector3()).applyMatrix4(matrix);
  return { geometry, matrix, axes, center, bounds: geometry.bounds.clone().applyMatrix4(matrix) };
}
type Placed = ReturnType<typeof pose>;
function extent(p: Placed, axis: Vector3) {
  let d = 0;
  for (let i = 0; i < 3; i++) d += p.geometry.half.getComponent(i) * Math.abs(p.axes[i].dot(axis));
  return d;
}
// Signed overlap for boxes. Coplanar join faces count as contact.
// An edge may separate two parts even if no face normal separates them.
function separation(a: Placed, b: Placed) {
  const delta = a.center.clone().sub(b.center);
  let result = -Infinity;
  function project(v: Vector3) {
    if (v.lengthSq() < 1e-18) return;
    const axis = v.clone().normalize();
    result = Math.max(result, Math.abs(delta.dot(axis)) - extent(a, axis) - extent(b, axis));
  }
  for (const u of a.axes) {
    project(u);
    for (const v of b.axes) project(new Vector3().crossVectors(u, v));
  }
  for (const v of b.axes) project(v);
  return result;
}
// Only reject a candidate if the gap on a single world axis already exceeds
// the best measured surface distance. A negative box penetration is possible
// only when the two bounding boxes intersect.
function farther(a: Placed, b: Placed, best: number) {
  const x = a.bounds,
    y = b.bounds,
    r = Math.max(0, best) + 1e-10;
  return (
    x.min.x > y.max.x + r ||
    x.min.y > y.max.y + r ||
    x.min.z > y.max.z + r ||
    y.min.x > x.max.x + r ||
    y.min.y > x.max.y + r ||
    y.min.z > x.max.z + r
  );
}
function distance(a: Placed, b: Placed, contactOnly = false) {
  if (a.geometry.box && b.geometry.box) {
    const gap = separation(a, b);
    if (gap <= 0) return gap;
  }
  const relative = a.matrix.clone().invert().multiply(b.matrix);
  const hit = a.geometry.tree.closestPointToGeometry(
    b.geometry.g,
    relative,
    undefined,
    undefined,
    contactOnly ? tolerance : 0,
    // A finite maximum prunes coplanar faces in asymmetric BVH pairs.
    // Stop at the first measured contact but retain the full search range.
    Infinity,
  );
  if (contactOnly && !hit) return Infinity;
  if (!hit) throw Error('No triangle pair could be measured.');
  return hit.distance;
}
// Each corner travels on a circle. Its projection onto a fixed box axis is
// c + a cos(t) + b sin(t). Bound the complete interval, including extrema
// between samples. A separating plane throughout the arc rules out a hit.
function arcTest(box: Placed, fixed: Placed, origin: Vector3, axis: Vector3, turn: number) {
  const coordinates = fixed.axes.map((normal) => {
    const r = extent(fixed, normal);
    const points = [];
    for (let i = 0; i < 8; i++) {
      const v = box.center.clone().sub(origin);
      for (let k = 0; k < 3; k++)
        v.addScaledVector(box.axes[k], (i & (1 << k) ? 1 : -1) * box.geometry.half.getComponent(k));
      const parallel = axis.clone().multiplyScalar(v.dot(axis));
      const a = normal.dot(v.clone().sub(parallel)),
        b = normal.dot(axis.clone().cross(v));
      const c = normal.dot(parallel.add(origin).sub(fixed.center));
      const phase = Math.atan2(b, a),
        radius = Math.hypot(a, b);
      points.push({ a, b, c, phase, radius });
    }
    return { r, points };
  });
  return (start: number, end: number) => {
    const u = Math.min(turn * start, turn * end),
      v = Math.max(turn * start, turn * end);
    const cu = Math.cos(u),
      su = Math.sin(u),
      cv = Math.cos(v),
      sv = Math.sin(v);
    return coordinates.some(({ r, points }) => {
      let lo = Infinity,
        hi = -Infinity;
      for (const { a, b, c, phase, radius } of points) {
        const first = c + a * cu + b * su,
          last = c + a * cv + b * sv;
        lo = Math.min(lo, first, last);
        hi = Math.max(hi, first, last);
        const maximum = phase + Math.ceil((u - phase) / (Math.PI * 2)) * Math.PI * 2;
        const minimum = maximum - Math.PI;
        if (maximum <= v) hi = Math.max(hi, c + radius);
        if ((minimum >= u ? minimum : minimum + Math.PI * 2) <= v) lo = Math.min(lo, c - radius);
        if (lo < r - tolerance && hi > -r + tolerance) return false;
      }
      return true;
    });
  };
}
export function inspectFit(record: RecordData) {
  const shapes = record.shapes.map(geometry);
  const { things, moves } = record;
  function names(i: number): string {
    const t = things[i];
    return t.parent > 0 ? `${names(t.parent)}.${t.name}` : t.name;
  }
  const location = (s: RecordData['things'][number]['source']) =>
    [s.file.split('/').pop(), s.line].join(':');
  const here = (i: number) => `${names(i)} (${location(things[i].source)})`;
  const mm = (m: number) => String(+(m * 1000).toFixed(2));

  const children = things.map(() => [] as number[]);
  for (const [i, t] of things.entries()) if (t.parent >= 0) children[t.parent].push(i);
  const ids = things.flatMap((t, i) => (t.shape === undefined ? [] : [i]));
  function solids(i: number): number[] {
    return things[i].shape === undefined ? children[i].flatMap(solids) : [i];
  }
  const initial: Matrix4[] = [];
  for (const t of things) {
    const local = new Matrix4().fromArray(t.matrix);
    initial.push(t.parent >= 0 ? local.premultiply(initial[t.parent]) : local);
  }
  const pivots = moves.map((m) => {
    const parent = initial[things[m.id].parent] ?? new Matrix4();
    return {
      origin: new Vector3(...m.pivot).applyMatrix4(parent),
      axis: new Vector3(...m.axis).transformDirection(parent),
    };
  });
  const moving = moves.map((m) => new Set(solids(m.id)));
  let samples = 0;
  function frame(time: number) {
    samples++;
    const world: Matrix4[] = [];
    const pieces = new Map<number, Placed>();
    for (const [i, t] of things.entries()) {
      const w = new Matrix4().fromArray(t.matrix);
      for (const m of moves)
        if (m.id === i) {
          const [x, y, z] = m.pivot;
          w.premultiply(new Matrix4().makeTranslation(-x, -y, -z))
            .premultiply(
              new Matrix4().makeRotationAxis(new Vector3(...m.axis), (time * m.degrees * Math.PI) / 180),
            )
            .premultiply(new Matrix4().makeTranslation(x, y, z));
        }
      if (t.parent >= 0) w.premultiply(world[t.parent]);
      world.push(w);
      if (t.shape !== undefined) pieces.set(i, pose(shapes[t.shape], w));
    }
    return (id: number) => {
      const p = pieces.get(id);
      if (!p) throw Error(`Missing solid ${id}`);
      return p;
    };
  }
  const rest = frame(0),
    faults: Fault[] = [];
  const key = (a: number, b: number) => (a < b ? `${a}:${b}` : `${b}:${a}`);
  const connections: { a: number; b: number; message: string }[] = [];
  const distances: { a: number; b: number; mm: number; when: number }[] = [];
  const linked = things.map(() => new Set<number>());
  function connect(a: number, b: number) {
    if (linked[a].has(b)) return;
    linked[a].add(b);
    linked[b].add(a);
    connections.push({ a, b, message: `${names(a)} meets ${names(b)}` });
  }
  for (const u of record.unused) {
    faults.push({
      kind: 'unused',
      a: -1,
      b: -1,
      mm: 0,
      when: 0,
      message: `${u.name} (${location(u.source)}) was made but never added to anything.`,
    });
  }
  const broken = new Set<number>();
  for (const { a, b, fitted, surface } of record.joins) {
    if (
      surface &&
      !solids(a).some((i) =>
        solids(b).some((j) => i !== j && distance(rest(i), rest(j), true) <= tolerance),
      )
    )
      continue;
    if (fitted) {
      const d = distance(rest(a), rest(b));
      if (d > tolerance) {
        broken.add(a);
        faults.push({
          kind: 'apart',
          a,
          b,
          mm: d * 1000,
          when: 0,
          message: `${names(a)} was made to meet ${names(b)} but is ${mm(d)} mm away from it now (${location(things[a].source)}).`,
        });
        continue;
      }
    }
    connect(a, b);
  }
  const permitted = new Set<string>();
  let intos = 0;
  for (const item of record.intos)
    for (const target of item.targets) {
      let gap = Infinity;
      for (const a of solids(item.id))
        for (const b of solids(target)) {
          permitted.add(key(a, b));
          if (!farther(rest(a), rest(b), gap)) gap = Math.min(gap, distance(rest(a), rest(b)));
        }
      if (gap > tolerance)
        faults.push({
          kind: 'short',
          a: item.id,
          b: target,
          mm: gap * 1000,
          when: 0,
          message: `${names(item.id)} is said to go into ${names(target)} but ends ${mm(gap)} mm away from it (${location(things[item.id].source)}).`,
        });
      else intos++;
    }
  const asked = new Set<string>();
  const intervals = new Map<number, ReturnType<typeof frame>>([[0, rest]]);
  function sample(t: number) {
    let v = intervals.get(t);
    if (!v) {
      v = frame(t);
      intervals.set(t, v);
    }
    return v;
  }
  function sweep(i: number, j: number, threshold: number, test: (t: number) => number) {
    const start = test(0);
    if (!moving.some((group) => group.has(i) !== group.has(j))) return;
    const end = test(1);
    // Keep the adaptive search for narrow contacts between the fixed poses.
    if (!record.draft) for (let step = 1; step < 20; step++) test(step / 20);
    const affected = moving.flatMap((group, k) => (group.has(i) || group.has(j) ? [k] : []));
    const k = affected[0],
      onLeft = moving[k].has(i);
    const separated =
      threshold === 0 && affected.length === 1
        ? arcTest(
            rest(onLeft ? i : j),
            rest(onLeft ? j : i),
            pivots[k].origin,
            pivots[k].axis,
            (moves[k].degrees * Math.PI) / 180,
          )
        : undefined;
    // Recursively bound how far the moving piece can travel between samples.
    const speed = moves.reduce((sum, m, k) => {
      const group = moving[k];
      if (group.has(i) === group.has(j)) return sum;
      const obj = rest(group.has(i) ? i : j);
      const radius = obj.center.distanceTo(pivots[k].origin) + obj.geometry.half.length();
      return sum + ((Math.abs(m.degrees) * Math.PI) / 180) * radius;
    }, 0);
    function refine(u: number, v: number, d1: number, d2: number, depth: number) {
      const mid = (u + v) * 0.5,
        d = test(mid);
      if (Math.min(d1, d, d2) < threshold - tolerance || depth === 0) return;
      if (separated?.(u, v)) return;
      const travel = (v - u) * speed * 0.25;
      if (Math.min(d1, d) < threshold + travel) refine(u, mid, d1, d, depth - 1);
      if (Math.min(d2, d) < threshold + travel) refine(mid, v, d, d2, depth - 1);
    }
    refine(0, 1, start, end, record.draft ? 10 : 14);
  }
  for (const clear of record.clears) {
    const pairs = new Set<string>();
    const left = clear.a.flatMap(solids),
      right = clear.b.flatMap(solids);
    let min = Infinity,
      when = 0,
      a = 0,
      b = 0;
    for (const i of left)
      for (const j of right) {
        if (i === j || pairs.has(key(i, j))) continue;
        pairs.add(key(i, j));
        asked.add(key(i, j));
        if (!moving.some((g) => g.has(i) !== g.has(j)) && farther(rest(i), rest(j), min)) continue;
        const test = (t: number) => {
          const at = sample(t),
            d = distance(at(i), at(j));
          if (d < min) {
            min = d;
            when = t;
            a = i;
            b = j;
          }
          return d;
        };
        sweep(i, j, clear.gap, test);
      }
    if (!Number.isFinite(min)) throw Error('The clearance request has no distinct pair to measure.');
    distances.push({ a, b, mm: min * 1000, when });
    if (min < clear.gap - tolerance)
      faults.push({
        kind: 'distance',
        a,
        b,
        mm: min * 1000,
        when,
        message: `${names(a)} and ${names(b)} have ${(min * 1000).toFixed(2)} mm at ${(when * 100).toFixed(1)}% of the movement. Keep ${(clear.gap * 1000).toFixed(2)} mm clear.`,
      });
  }
  for (const [i, a] of ids.entries())
    for (const b of ids.slice(i + 1)) {
      if (asked.has(key(a, b)) || permitted.has(key(a, b))) continue;
      const p = rest(a),
        q = rest(b);
      if (!p.geometry.box || !q.geometry.box) continue;
      if (
        Math.abs(separation(p, q)) <= tolerance &&
        p.axes.every((u) => q.axes.some((v) => Math.abs(u.dot(v)) > 1 - 1e-9))
      )
        connect(a, b);
      const movesApart = moving.some((group) => group.has(a) !== group.has(b));
      if (!movesApart && !p.bounds.intersectsBox(q.bounds)) continue;
      let gap = Infinity,
        when = 0;
      sweep(a, b, 0, (t) => {
        const v = sample(t),
          d = separation(v(a), v(b));
        if (d < gap) {
          gap = d;
          when = t;
        }
        return d;
      });
      if (gap < -tolerance)
        faults.push({
          kind: 'inside',
          a,
          b,
          mm: -gap * 1000,
          when,
          message: `${here(a)} goes ${mm(-gap)} mm into ${here(b)}.`,
        });
    }
  for (const m of moves)
    for (const pin of m.pins)
      for (const eye of solids(m.id)) {
        const p = rest(pin),
          q = rest(eye);
        const radius = p.geometry.rod,
          ring = q.geometry.ring;
        if (!radius || !ring || Math.abs(p.axes[1].dot(q.axes[1])) < 1 - tolerance) continue;
        const delta = p.center.clone().sub(q.center);
        if (Math.abs(delta.dot(q.axes[1])) >= p.geometry.half.y + q.geometry.half.y) continue;
        const off = delta.cross(q.axes[1]).length();
        if (off >= ring[1] + radius) continue;
        const clash = off + radius - ring[0];
        if (clash > tolerance)
          faults.push({
            kind: 'inside',
            a: pin,
            b: eye,
            mm: clash * 1000,
            when: 0,
            message: `${names(pin)} does not fit the bore of ${names(eye)}. Align the pin and eye on the same axis.`,
          });
        else {
          linked[pin].add(eye);
          linked[eye].add(pin);
        }
      }
  // Components must touch the ground, or the lowest support of a free-standing asset.
  const floor = ids.reduce((min, i) => Math.min(min, rest(i).bounds.min.y), Infinity);
  const held = new Set<number>();
  for (const id of ids) if (rest(id).bounds.min.y <= floor + tolerance) held.add(id);
  for (const [i, a] of ids.entries())
    for (const b of ids.slice(i + 1)) {
      if (!rest(a).bounds.clone().expandByScalar(tolerance).intersectsBox(rest(b).bounds)) continue;
      if (distance(rest(a), rest(b), true) <= tolerance) {
        linked[a].add(b);
        linked[b].add(a);
      }
    }
  for (const i of held) for (const j of linked[i]) held.add(j);
  const seen = new Set(held);
  for (const i of ids) {
    if (seen.has(i)) continue;
    const group = new Set([i]);
    for (const n of group) {
      seen.add(n);
      for (const j of linked[n]) group.add(j);
    }
    if ([...group].some((id) => broken.has(id))) continue;
    let min = Infinity,
      a = i,
      b = i;
    for (const n of group)
      for (const other of held) {
        if (farther(rest(n), rest(other), min)) continue;
        const d = distance(rest(n), rest(other));
        if (d < min) {
          min = d;
          a = n;
          b = other;
        }
      }
    faults.push({
      kind: 'floats',
      a,
      b,
      mm: min * 1000,
      when: 0,
      message: `${here(a)} touches nothing and stands on nothing. The nearest is ${names(b)}, ${mm(min)} mm away.`,
    });
  }
  // Group the text without discarding individual measurements in the record.
  const groups = new Map<string, { text: string; count: number }>();
  for (const f of faults) {
    const k =
      f.a < 0
        ? f.message
        : [
            f.kind,
            f.kind === 'floats' ? names(f.a) : '',
            ...[f.a, f.b].map((id) => `${things[id].source.file}:${things[id].source.line}`),
            f.mm.toFixed(2),
          ].join('|');
    const group = groups.get(k);
    if (group) group.count++;
    else groups.set(k, { text: f.message, count: 1 });
  }
  const summary =
    Array.from(
      groups.values(),
      (g) => g.text + (g.count > 1 ? ` ${g.count - 1} more from the same two lines.` : ''),
    ).join('\n') || 'All measured fits hold, nothing is wrong.';
  const fixedSamples = Array.from({ length: 21 }, (_, i) => i / 20).filter((t) =>
    intervals.has(t),
  ).length;
  return { samples, fixedSamples, intos, faults, connections, distances, summary };
}
