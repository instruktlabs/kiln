import { Matrix4, Quaternion, Vector3 } from 'three';
import { need } from '../need.js';
import type { RecordData } from '../record/data.js';
import { rotate, solve } from './solve.js';

interface Track {
  id: number;
  translations: number[];
  rotations: number[];
}
interface Clip {
  name: string;
  times: number[];
  tracks: Track[];
}

// Evaluate drives in world space and bake the resulting local transforms.
// A drive moves all members of its linkage at once, including passive links.
export function mechanismClips(r: RecordData): Clip[] {
  const m = r.mechanism;
  if (!m) return [];
  const rest: Matrix4[] = [];
  for (const t of r.things) {
    const local = new Matrix4().fromArray(t.matrix);
    rest.push(t.parent < 0 ? local : local.premultiply(rest[t.parent]));
  }
  const clips: Clip[] = [];
  function bake(name: string, steps: number, frame: (time: number) => Map<number, Matrix4>) {
    const times = Array.from({ length: steps + 1 }, (_, i) => (2 * i) / steps);
    const tracks = new Map<number, Track>();
    for (const time of times) {
      const delta = frame(time);
      for (const [id, transform] of delta) {
        const base = rest[id],
          parent = r.things[id].parent;
        const local = transform.clone().multiply(base);
        if (parent >= 0) {
          let a = parent;
          while (a >= 0 && !delta.has(a)) a = r.things[a].parent;
          const above = rest[parent].clone();
          if (a >= 0) above.premultiply(need(delta.get(a), 'parent transform'));
          local.premultiply(above.invert());
        }
        const q = new Quaternion().setFromRotationMatrix(local).normalize();
        const pos = new Vector3().setFromMatrixPosition(local);
        const track = tracks.get(id) ?? { id, translations: [], rotations: [] };
        tracks.set(id, track);
        const keys = track.rotations;
        if (keys.length && q.dot(new Quaternion().fromArray(keys, keys.length - 4)) < 0)
          q.set(-q.x, -q.y, -q.z, -q.w);
        track.rotations.push(...q.toArray());
        track.translations.push(...pos.toArray());
      }
    }
    const changed = [...tracks.values()].filter(
      ({ translations, rotations }) =>
        translations.some((v, i) => Math.abs(v - translations[i % 3]) > 1e-8) ||
        rotations.some((v, i) => Math.abs(v - rotations[i % 4]) > 1e-8),
    );
    if (!changed.length) throw Error('No motion in ' + name);
    clips.push({ name, times, tracks: changed });
  }
  const travel = (time: number, [lo, hi]: number[]) =>
    time <= 0.5
      ? hi * time * 2
      : time <= 1
        ? hi * (2 - 2 * time)
        : time <= 1.5
          ? lo * (2 * time - 2)
          : lo * (4 - 2 * time);
  m.drives.forEach((drive, i) => {
    let previous: Map<number, Matrix4> | undefined;
    bake('drive-' + (i + 1), 48, (time) => {
      const values = m.drives.map((d, k) => (i === k ? travel(time, d.by) : 0));
      const { pose } = solve(m, values, previous);
      previous = new Map(pose);
      for (const item of drive.also)
        pose.set(item.id, rotate(item.at, item.axis, travel(time, item.turns)));
      return pose;
    });
  });
  m.spins.forEach((s, i) => {
    const continuous = s.turns[0] === 0 && Math.abs(s.turns[1]) === 360;
    bake(
      'spin-' + (i + 1),
      16,
      (time) =>
        new Map([
          [s.id, rotate(s.at, s.axis, continuous ? (s.turns[1] * time) / 2 : travel(time, s.turns))],
        ]),
    );
  });
  return clips;
}
