import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { dir, type Point, vec } from '../forms/cover.js';
import { need } from '../need.js';
import type { RecordData } from '../record/data.js';
import type { Key, Options, Rows, Turn } from './keys.js';

type Frame = { world: Matrix4; delta?: Vector3; axis?: Vector3 };
type Sample = { t: number; p: Vector3; q: Quaternion };
const V = Vector3,
  Q = Quaternion,
  rad = Math.PI / 180;
function between(samples: Sample[], time: number, fallback: Vector3) {
  if (!samples.length) return { p: fallback, q: new Q() };
  const i = samples.findIndex((s) => s.t >= time);
  const b = samples[i === -1 ? samples.length - 1 : i],
    a = i <= 0 ? b : samples[i - 1];
  const f = a === b ? 0 : (time - a.t) / (b.t - a.t);
  return { p: a.p.clone().lerp(b.p, f), q: a.q.clone().slerp(b.q, f) };
}
function angles({ turn = 0, lean = 0, tilt = 0 }: Turn) {
  return new Q().setFromEuler(new Euler(lean * rad, turn * rad, tilt * rad, 'YXZ'));
}
function rotation(m: Matrix4) {
  return new Q().setFromRotationMatrix(m).normalize();
}
function point(m: Matrix4) {
  return new V().setFromMatrixPosition(m);
}
function isPoint(x: number | Turn | Point): x is Point {
  return Array.isArray(x) || x instanceof V;
}
// Solve the triangle at the elbow or knee, projecting an unreachable request onto the reachable sphere.
// Keep the pole in the plane of the bend and retain the rest lengths of both links.
function triangle(a: Vector3, b: Vector3, pole: Vector3, l: number, r: number) {
  const axis = b.clone().sub(a),
    d = Math.max(Math.abs(l - r) + 1e-5, Math.min(axis.length(), l + r - 1e-5));
  if (axis.lengthSq() < 1e-12) axis.set(0, -1, 0);
  axis.normalize();
  const t = (d * d + l * l - r * r) / (2 * d);
  pole.addScaledVector(axis, -axis.dot(pole));
  if (pole.lengthSq() < 1e-9)
    pole.crossVectors(axis, Math.abs(axis.y) > 0.9 ? new V(1, 0, 0) : new V(0, 1, 0));
  const joint = a
    .clone()
    .addScaledVector(axis, t)
    .addScaledVector(pole.normalize(), Math.sqrt(Math.max(0, l * l - t * t)));
  return [joint, a.clone().addScaledVector(axis, d)];
}
type Track = { id: number; translations: number[]; rotations: number[] };
export function poseClip<T extends Frame>(
  name: string,
  rows: Rows<T>,
  options: Options,
  record: RecordData,
  id: (p: T) => number,
  rig: Record<string, T>,
) {
  const { things } = record;
  const end = rows.at(-1)?.[0] ?? 0,
    period = options.mirrored ? end * 2 : end;
  if (
    !Number.isFinite(period) ||
    period <= 0 ||
    period > 120 ||
    rows[0][0] !== 0 ||
    rows.some(([t], i) => !Number.isFinite(t) || (i && rows[i - 1][0] >= t))
  )
    throw Error('Give increasing key times starting at zero.');
  const stride = new V(...(options.travels ?? [0, 0, 0]));
  const rest = things.map((t) => new Matrix4().fromArray(t.matrix));
  const ids = Object.fromEntries(Object.entries(rig).map(([k, v]) => [k, id(v)]));
  const local = rest.map((m) => m.clone()),
    world = rest.map((m) => m.clone());
  function update(i: number) {
    const p = things[i].parent;
    world[i].copy(local[i]);
    if (p >= 0) world[i].premultiply(world[p]);
  }
  function refresh() {
    for (let i = 0; i < world.length; i++) update(i);
  }
  refresh();
  const bind = world.map((m) => m.clone());
  const tracks = new Map<number, Track>(),
    samples = new Map<number, Sample[]>(),
    goals = new Map<number, { t: number; key: Key<T> }[]>();
  const items = new Set<T>(),
    events: { t: number; key: Key<T> }[] = [];
  const times = new Set<number>();
  const count = Math.ceil(period * 30);
  for (let j = 0; j <= count; j++) times.add((period * j) / count);
  const add = (i: number, s: Sample) => {
    const a = samples.get(i) ?? [];
    a.push(s);
    samples.set(i, a);
  };
  for (const [t, ...keys] of rows) {
    times.add(t);
    for (const key of keys) {
      const i = id(key.mover),
        time = t + key.delay;
      if (!Number.isFinite(time) || time < 0 || time > period)
        throw Error('Keep delayed keys inside the clip.');
      times.add(time);
      if (key.action) {
        events.push({ t: time, key });
        if (key.action !== 'closes') items.add(need(key.item, 'held item'));
        continue;
      }
      if ([ids.palm, ids.right_palm, ids.foot, ids.right_foot].includes(i) && isPoint(key.value)) {
        const list = goals.get(i) ?? [];
        list.push({ t: time, key });
        goals.set(i, list);
        continue;
      }
      const v = key.value;
      const q =
        typeof v === 'number'
          ? new Q().setFromAxisAngle(key.mover.axis ?? new V(1, 0, 0), v * rad)
          : angles(isPoint(v) ? key.turn : v);
      const p = isPoint(v) ? vec(v) : point(rest[i]);
      if (isPoint(v) && things[i].parent >= 0) p.applyMatrix4(bind[things[i].parent].clone().invert());
      add(i, { t: time, p, q: rotation(rest[i]).multiply(q) });
    }
  }
  const hips = ids.hips,
    base = point(rest[hips]);
  if (!samples.get(hips)?.some((s) => s.t === 0)) add(hips, { t: 0, p: base.clone(), q: new Q() });
  if (options.mirrored) {
    for (const [i, list] of samples) {
      if (i !== hips && i !== ids.chest) continue;
      for (const s of list.slice()) {
        if (s.t >= end) continue;
        const p = s.p.clone();
        p.x = -p.x;
        if (i === hips) p.addScaledVector(stride, 0.5);
        const q = s.q.clone();
        q.y *= -1;
        q.z *= -1;
        add(i, { t: s.t + end, p, q });
      }
    }
    for (const [a, b] of [
      [ids.foot, ids.right_foot],
      [ids.right_foot, ids.foot],
    ]) {
      for (const { t, key } of (goals.get(a) ?? []).slice()) {
        if (t <= 0 || t >= end || !isPoint(key.value)) continue;
        const p = vec(key.value);
        p.x *= -1;
        p.addScaledVector(stride, 0.5);
        const list = goals.get(b) ?? [];
        list.push({ t: t + end, key: { ...key, value: p } as Key<T> });
        goals.set(b, list);
      }
    }
  }
  for (const [i, list] of samples) {
    list.sort((a, b) => a.t - b.t);
    if (options.repeats && need(list.at(-1), 'last pose').t < period)
      add(i, {
        ...list[0],
        p: list[0].p.clone().addScaledVector(stride, i === hips ? 1 : 0),
        t: period,
      });
  }
  function set(i: number, p: Vector3, q: Quaternion) {
    local[i].makeRotationFromQuaternion(q).setPosition(p);
    update(i);
    if (!tracks.has(i)) tracks.set(i, { id: i, translations: [], rotations: [] });
  }
  function orient(i: number, q: Quaternion) {
    const parent = things[i].parent;
    if (parent >= 0) q.premultiply(rotation(world[parent]).invert());
    set(i, point(rest[i]), q);
  }
  function solve(i: number, j: number, k: number, to: Vector3, pole: Vector3, rotationEnd?: Quaternion) {
    const from = point(world[i]),
      u = point(rest[j]),
      v = point(rest[k]);
    const [mid, tip] = triangle(from, to, pole, u.length(), v.length());
    const first = new Q().setFromUnitVectors(u.normalize(), mid.clone().sub(from).normalize());
    const delta = v.normalize().applyQuaternion(first);
    const second = new Q().setFromUnitVectors(delta, tip.sub(mid).normalize()).multiply(first);
    orient(i, first);
    orient(j, second);
    orient(k, rotationEnd ?? second);
    return second;
  }
  const ordered = [...new Set([...times].map(Math.fround))].sort((a, b) => a - b);
  for (const time of ordered) {
    const phase = time / period,
      walk = options.mirrored && stride.length() > 0;
    const z = stride.z * phase;
    for (const [i, list] of samples) {
      const { p, q } = between(list, time, point(rest[i]));
      set(i, p, q);
    }
    refresh();
    const destinations = new Map<number, ReturnType<typeof between>>();
    let drop = 0;
    for (const [prefix, sign] of [
      ['', 1],
      ['right_', -1],
    ] as const) {
      const k = ids[prefix + 'foot'],
        a = ids[prefix + 'thigh'],
        b = ids[prefix + 'shin'];
      const foot = point(bind[k]),
        list: Sample[] = [];
      for (const { t, key } of goals.get(k) ?? []) {
        const p = vec(key.value as Point);
        p.y += foot.y;
        const heel = (key.turn.heel ?? 0) * rad;
        p.y += Math.sin(heel) * 0.134;
        list.push({
          t,
          p,
          q: angles(key.turn).multiply(new Q().setFromAxisAngle(new V(1, 0, 0), heel)),
        });
      }
      list.sort((a, b) => a.t - b.t);
      if (options.repeats && list.length && need(list.at(-1), 'last pose').t < period)
        list.push({ ...list[0], t: period, p: list[0].p.clone().add(stride) });
      const target = between(list, time, foot);
      if (walk) {
        const f = (phase + (sign === 1 ? 0 : 0.5)) % 1,
          swing = Math.max(0, (f - 0.5) * 2);
        const key = list.find((e) => Math.abs(e.t - (sign === 1 ? 0.75 : 0.25) * period) < 1e-5);
        const lift = key ? key.p.y - foot.y : 0.08;
        const distance = target.p.z - z;
        target.p.y = foot.y + Math.sin(swing * Math.PI) ** 2 * lift;
        if (lift > 0.15) target.p.y += Math.max(0, Math.abs(distance) - 0.245) * 0.53;
      }
      const h = point(world[a]),
        l = point(rest[b]).length() + point(rest[k]).length();
      const horizontal = (target.p.x - h.x) ** 2 + (target.p.z - h.z) ** 2;
      drop = Math.max(drop, h.y - target.p.y - Math.sqrt(Math.max(0, l * l - horizontal)) + 0.003);
      destinations.set(k, target);
    }
    if (drop > 0) {
      const p = point(local[hips]);
      p.y -= Math.min(drop, 0.12);
      set(hips, p, rotation(local[hips]));
      refresh();
    }
    const steps = events.filter((e) => e.t <= time + 1e-6);
    for (const [prefix, sign] of [
      ['right_', -1],
      ['', 1],
    ] as const) {
      const k = ids[prefix + 'foot'],
        target = need(destinations.get(k), 'pose destination');
      solve(
        ids[prefix + 'thigh'],
        ids[prefix + 'shin'],
        k,
        target.p,
        new V(sign * 0.095, 0, 1),
        target.q,
      );
      const hand = ids[prefix + 'palm'],
        upper = ids[prefix + 'upper'],
        lower = ids[prefix + 'fore'];
      const swing = walk ? -sign * 0.19 * Math.cos(2 * Math.PI * phase) : 0;
      const restHand = point(world[upper]).add(new V(sign * 0.088, -0.516, 0.065 + swing));
      const hold = steps
        .slice()
        .reverse()
        .find((e) => id(e.key.mover) === hand && e.key.action !== 'closes')?.key;
      const held = hold?.action === 'holds' ? hold.item : undefined;
      const arm: Sample[] = [];
      for (const { t, key } of goals.get(hand) ?? []) {
        const p = vec(key.value as Point),
          relative = key.turn.with;
        if (relative) p.applyMatrix4(world[id(relative as T)]);
        else p.z += z;
        const aim = key.turn.thumb ? dir(key.turn.thumb) : new V(0, 0.75, 0.67).normalize();
        const q = new Q().setFromUnitVectors(new V(0, -1, 0), aim);
        arm.push({ t, p, q });
      }
      arm.sort((a, b) => a.t - b.t);
      if (arm.length && arm[0].t > 0) arm.unshift({ t: 0, p: restHand, q: new Q() });
      if (
        arm.length &&
        need(arm.at(-1), 'last arm pose').t < period &&
        !held &&
        !options.repeats &&
        steps.some((e) => e.key.action === 'letsGo')
      )
        arm.push({ t: period, p: restHand, q: new Q() });
      const goal = between(arm, time, restHand);
      if (!arm.length && items.size && prefix === '') {
        const item = [...items][0];
        if (!steps.some((e) => e.key.action === 'holds') || steps.at(-1)?.key.action === 'letsGo')
          goal.p.set(0.038, -0.04, -0.05).applyMatrix4(world[id(item)]);
      }
      const lowerQ = solve(upper, lower, hand, goal.p, new V(sign * 0.31, -0.18, -0.47));
      const curl = held || arm.length ? 1 : 0.22;
      for (const finger of ['index', 'middle', 'ring', 'little', 'thumb']) {
        for (let j = 0; j < 3; j++) {
          const i = ids[prefix + finger + '_' + j];
          if (i === undefined) continue;
          const angle = -sign * curl * (finger === 'thumb' ? 0.32 : j === 1 ? 1.09 : 0.69);
          set(i, point(rest[i]), new Q().setFromAxisAngle(new V(0, 0, 1), angle));
        }
      }
      if (held) {
        const i = id(held),
          parent = things[i].parent;
        const pivot = new V(sign * 0.072, -0.034, 0).applyQuaternion(lowerQ).add(point(world[hand]));
        const q = goal.q,
          p = new V(0, -0.056, 0).applyQuaternion(q).add(pivot);
        const m = new Matrix4().makeRotationFromQuaternion(q).setPosition(p);
        if (parent >= 0) m.premultiply(world[parent].clone().invert());
        set(i, point(m), rotation(m));
      }
    }
    for (const item of items) {
      const i = id(item);
      if (!tracks.has(i)) set(i, point(rest[i]), rotation(rest[i]));
    }
    for (const track of tracks.values()) {
      const m = local[track.id];
      track.translations.push(...point(m).toArray());
      track.rotations.push(...rotation(m).toArray());
    }
    for (const item of items) local[id(item)].copy(rest[id(item)]);
  }
  return { name, times: ordered, tracks: [...tracks.values()], options };
}
