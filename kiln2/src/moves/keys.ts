import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { type Point, vec } from '../forms/cover.js';
import type { RecordData } from '../record/data.js';

export interface Turn {
  turn?: number;
  heel?: number;
  thumb?: Point | string;
  with?: Frame;
  lean?: number;
  tilt?: number;
}
interface Frame {
  delta?: Vector3;
  world: Matrix4;
}
export class Key<T extends Frame> {
  delay = 0;
  strike = false;
  action?: 'holds' | 'letsGo' | 'closes';
  item?: T;
  contact(action: 'holds' | 'letsGo' | 'closes', item: T) {
    this.action = action;
    this.item = item;
    return this;
  }
  constructor(
    readonly mover: T,
    readonly value: number | Turn | Point,
    readonly turn: Turn = {},
  ) {}
  late(seconds: number) {
    if (!Number.isFinite(seconds)) throw Error('Use a finite key delay.');
    this.delay = seconds;
    return this;
  }
  hits() {
    this.strike = true;
    return this;
  }
}
export type Rows<T extends Frame> = [number, ...Key<T>[]][];
export interface Options {
  repeats?: boolean;
  marks?: Record<string, number | [number, number]>;
  travels?: [number, number, number];
  mirrored?: boolean;
}
const rad = Math.PI / 180;
export function keyClip<T extends Frame>(
  name: string,
  rows: Rows<T>,
  options: Options,
  record: RecordData,
  id: (piece: T) => number,
) {
  if (
    rows.length < 2 ||
    rows[0][0] !== 0 ||
    rows.some(([t], i) => !Number.isFinite(t) || (i && rows[i - 1][0] >= t))
  )
    throw Error('Start a clip at zero and give increasing times in seconds.');
  const end = rows[rows.length - 1][0];
  const times = new Set(rows.map((r) => r[0]));
  const data = new Map<T, { time: number; key: Key<T> }[]>();
  for (const [t, ...keys] of rows)
    for (const key of keys) {
      if (!(key instanceof Key)) throw Error('Use a movement key in each clip row.');
      const time = t + key.delay;
      if (time < 0 || time > end) throw Error('Keep delayed keys inside the clip.');
      times.add(time);
      const list = data.get(key.mover) ?? [];
      list.push({ time, key });
      data.set(key.mover, list);
    }
  const ordered = [...times].sort((a, b) => a - b);
  const tracks = [];
  for (const [piece, list] of data) {
    const index = id(piece),
      base = new Matrix4().fromArray(record.things[index].matrix);
    const inv = piece.world.clone().multiply(base.clone().invert()).invert();
    const frames = list
      .sort((a, b) => a.time - b.time)
      .map(({ time, key }) => {
        const p = new Vector3().setFromMatrixPosition(base);
        const q = new Quaternion().setFromRotationMatrix(base);
        const { value } = key;
        if (typeof value === 'number') {
          if (!Number.isFinite(value)) throw Error('Choose a finite angle.');
          const axis = piece.delta
            ? piece.delta
                .clone()
                .cross(new Vector3(0, 0, 1))
                .normalize()
            : new Vector3(1, 0, 0);
          if (axis.lengthSq() < 1e-12) axis.set(1, 0, 0);
          q.multiply(new Quaternion().setFromAxisAngle(axis, value * rad));
        } else {
          const moving = Array.isArray(value) || value instanceof Vector3;
          if (moving) p.copy(vec(value)).applyMatrix4(inv);
          const { turn = 0, lean = 0, tilt = 0 } = moving ? key.turn : value;
          q.multiply(
            new Quaternion().setFromEuler(new Euler(lean * rad, turn * rad, tilt * rad, 'YXZ')),
          );
        }
        return { time, p, q };
      });
    if (options.repeats && frames[frames.length - 1].time < end)
      frames.push({ ...frames[0], time: end });
    const translations: number[] = [],
      rotations: number[] = [];
    for (const time of ordered) {
      const index = frames.findIndex((f) => f.time >= time);
      const b = frames[index < 0 ? frames.length - 1 : index],
        a = index > 0 ? frames[index - 1] : b;
      const u = b.time === a.time ? 0 : (time - a.time) / (b.time - a.time);
      translations.push(...a.p.clone().lerp(b.p, u).toArray());
      rotations.push(...a.q.clone().slerp(b.q, u).normalize().toArray());
    }
    tracks.push({ id: index, translations, rotations });
  }
  if (!tracks.length) throw Error('Give the clip a movement.');
  return { name, times: ordered, tracks, options };
}
