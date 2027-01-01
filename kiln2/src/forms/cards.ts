import { Box3, BufferGeometry, Float32BufferAttribute, Matrix4, Vector3 } from 'three';
import { triangle } from '../picture/triangle.js';
import type { Finish, Pair } from '../record/data.js';
import { grainTools, rgb, srgb } from '../surface/grain.js';
import { painters } from '../surface/paint.js';
import { storePixels } from '../surface/pixels.js';
import { type Point, vec } from './cover.js';
import { clamp, random } from './curve.js';
import type { Field } from './field.js';

interface Subject {
  geometry?: BufferGeometry | undefined;
  ink: Finish | string;
  matrix: Matrix4;
  children: Subject[];
}
type Tip = Point & { crown?: Field; bough?: number; face?: Vector3 };
type Tint = (p: { x: number; y: number; z: number; seed: number; deep: number; up: number }) => string;
interface Options {
  size?: Pair | number;
  tilt?: Pair | number;
  tint?: string | Tint;
}
const span = (n: number | Pair): Pair => (typeof n === 'number' ? [n, n] : n);

function flatten(root: Subject) {
  const surfaces: { g: BufferGeometry; m: Matrix4; ink: Finish }[] = [];
  const bounds = new Box3();
  function append(p: Subject, base: Matrix4) {
    const m = base.clone().multiply(p.matrix),
      g = p.geometry;
    if (g) {
      g.computeBoundingBox();
      if (g.boundingBox) bounds.union(g.boundingBox.clone().applyMatrix4(m));
      surfaces.push({ m, g, ink: typeof p.ink === 'string' ? { color: p.ink } : p.ink });
    }
    for (const child of p.children) append(child, m);
  }
  append(root, new Matrix4());
  if (!surfaces.length) throw Error('Choose a model for the card.');
  const width = 2 * Math.max(Math.abs(bounds.min.x), Math.abs(bounds.max.x)),
    low = Math.min(0, bounds.min.y);
  const side = 1.06 * Math.max(width, bounds.max.y - low);
  if (!(side > 0)) throw Error('The card has no visible area.');
  return { surfaces, side, low: low - 0.025 * side };
}
type Flat = ReturnType<typeof flatten>;

// Project the authored model onto its local XY plane. Only the closest
// painted surface at a pixel contributes to the three material maps.
function atlas(items: Flat[], cols: number, unit: number): Finish {
  const size = cols * unit,
    h = Math.ceil(items.length / cols) * unit;
  const color = new Uint8Array(size * h * 4),
    normal = new Uint8Array(size * h * 3),
    orm = new Uint8Array(size * h * 3);
  const depth = new Float32Array(size * h).fill(-Infinity);
  items.forEach(({ surfaces, side, low }, index) => {
    const left = (index % cols) * unit,
      top = Math.floor(index / cols) * unit;
    for (const { g, m, ink } of surfaces) {
      const pos = g.getAttribute('position'),
        norm = g.getAttribute('normal'),
        rest = g.getAttribute('rest') ?? pos;
      const along = g.getAttribute('along'),
        edge = g.getAttribute('rim');
      const paint = painters.get(ink);
      const points = Array.from({ length: pos.count }, (_, i) => {
        const p = new Vector3().fromBufferAttribute(pos, i).applyMatrix4(m),
          n = new Vector3().fromBufferAttribute(norm, i).transformDirection(m);
        return {
          x: left + (p.x / side + 0.5) * unit - 0.5,
          y: top + (1 - (p.y - low) / side) * unit - 0.5,
          z: p.z,
          n,
          light: 1,
        };
      });
      const id = (i: number) => g.index?.getX(i) ?? i;
      for (let i = 0; i < (g.index?.count ?? pos.count); i += 3) {
        const ia = id(i),
          ib = id(i + 1),
          ic = id(i + 2),
          a = points[ia],
          b = points[ib],
          c = points[ic];
        triangle(a, b, c, size, h, (k, u, v, t) => {
          const z = u * a.z + v * b.z + t * c.z;
          if (depth[k] >= z) return;
          depth[k] = z;
          const interp = (a: number, b: number, c: number) => a * u + b * v + c * t;
          const n = a.n
            .clone()
            .multiplyScalar(u)
            .addScaledVector(b.n, v)
            .addScaledVector(c.n, t)
            .normalize();
          const x = interp(rest.getX(ia), rest.getX(ib), rest.getX(ic)),
            y = interp(rest.getY(ia), rest.getY(ib), rest.getY(ic));
          const p = {
            x,
            y,
            z: interp(rest.getZ(ia), rest.getZ(ib), rest.getZ(ic)),
            across: x,
            along: along ? interp(along.getX(ia), along.getX(ib), along.getX(ic)) : y,
            share: y / side,
            round: 0,
            open: 1,
            edge: edge ? interp(edge.getX(ia), edge.getX(ib), edge.getX(ic)) : 0,
            up: n.y,
            back: Number(n.z < 0),
          };
          const finish = paint ? paint(Object.assign(p, grainTools(p))) : ink;
          if (n.z < 0) n.negate();
          const light = 0.76 + 0.24 * n.z;
          const base = rgb(finish.color);
          for (let j = 0; j < 3; j++) color[k * 4 + j] = srgb(base[j] * light);
          color[k * 4 + 3] = 255;
          normal.set([128 + 110 * n.x, 128 + 110 * n.y, 128 + 127 * n.z], k * 3);
          orm.set([255, 255 * (finish.rough ?? 0.75), 255 * (finish.metal ?? 0)], k * 3);
        });
      }
    }
  });
  // Extend hidden edge colours under the transparent border for mip filtering.
  const filled = Uint8Array.from(depth, (d) => (Number.isFinite(d) ? 1 : 0));
  for (let pass = 1; pass <= 4; pass++)
    for (let i = 0; i < filled.length; i++) {
      if (filled[i]) continue;
      for (const j of [i - 1, i + 1, i - size, i + size])
        if (filled[j] && filled[j] <= pass) {
          for (let c = 0; c < 3; c++) {
            color[4 * i + c] = color[4 * j + c];
            normal[3 * i + c] = normal[3 * j + c];
            orm[3 * i + c] = orm[3 * j + c];
          }
          filled[i] = pass + 1;
          break;
        }
    }
  return {
    name: 'leaves',
    color: '#fff',
    mask: 0.43,
    rough: 1,
    metal: 1,
    sheet: {
      size,
      height: h,
      rgb: storePixels(color),
      normal: storePixels(normal),
      orm: storePixels(orm),
    },
  };
}
export function spreadCards(
  subjects: Subject[],
  tips: Tip[],
  { size = 1, tilt = 30, tint }: Options = {},
) {
  if (!subjects.length || !tips.length) throw Error('Scatter needs models and places.');
  const items = subjects.map(flatten),
    cols = Math.ceil(Math.sqrt(items.length)),
    rows = Math.ceil(items.length / cols);
  const some = random(7),
    g = new BufferGeometry(),
    pos: number[] = [],
    norm: number[] = [],
    colors: number[] = [],
    wind: number[] = [],
    uv: number[] = [],
    idx: number[] = [];
  const height = tips.reduce((m, p) => Math.max(m, vec(p).y), 0.01);
  const up = new Vector3(0, 1, 0);
  for (const tip of tips) {
    const p = vec(tip),
      f = tip.crown;
    const out = new Vector3(0, 1, 0);
    if (f) {
      const d = (i: number, sign: number) => {
        const v = p.clone();
        v.setComponent(i, v.getComponent(i) + sign * 0.05);
        return f.sample(v.x, v.y, v.z);
      };
      out.set(d(0, -1) - d(0, 1), d(1, -1) - d(1, 1), d(2, -1) - d(2, 1)).normalize();
    }
    if (!out.lengthSq()) out.copy(up);
    const deep = f ? clamp(f.sample(p.x, p.y, p.z) / 1.6, 0, 1) : 0;
    for (let side = 0; side < (f ? 2 : 1); side++) {
      const slot = Math.floor(some(0, items.length)),
        pic = items[slot],
        scale = some(...span(size));
      const turn = new Vector3(some(-1, 1), some(-1, 1), some(-1, 1)),
        way = tip.face?.clone() ?? up.clone();
      const flat = way.addScaledVector(turn, 0.8).projectOnPlane(out).normalize();
      const y = (
        side
          ? out.clone().addScaledVector(flat, 0.7).addScaledVector(turn, 0.5)
          : flat.clone().addScaledVector(out, 0.25)
      ).normalize();
      y.y = Math.max(y.y, -0.3);
      y.normalize();
      const z = out
        .clone()
        .addScaledVector(up, side ? 1 : 0.25)
        .addScaledVector(
          new Vector3(turn.y, turn.z, turn.x),
          Math.tan((some(...span(tilt)) * Math.PI) / 180),
        )
        .projectOnPlane(y)
        .normalize();
      const x = y.clone().cross(z).normalize();
      const color = rgb(
        typeof tint === 'function'
          ? tint({ x: p.x, y: p.y, z: p.z, deep, up: out.y, seed: some() })
          : (tint ?? '#fff'),
      ).map((v) => v * (1 - 0.35 * deep));
      for (const facing of [1, -1]) {
        const base = pos.length / 3;
        for (let j = 0; j <= 2; j++)
          for (let i = 0; i <= 2; i++) {
            const a = i / 2 - 0.5,
              b = j / 2,
              w = a * pic.side,
              h = b * pic.side + pic.low;
            const q = p
              .clone()
              .addScaledVector(x, w * scale)
              .addScaledVector(y, h * (1 - 0.12 * b * b) * scale)
              .addScaledVector(z, (0.3 * Math.abs(w) - 0.4 * h * b) * scale);
            pos.push(...q.toArray());
            const n = out
              .clone()
              .addScaledVector(up, 0.35)
              .normalize()
              .addScaledVector(z, 0.23 * facing)
              .addScaledVector(x, -0.11 * a)
              .normalize();
            norm.push(...n.toArray());
            colors.push(...color);
            wind.push(
              clamp(q.y / height, 0, 1) ** 1.6,
              clamp(Math.hypot(p.x, p.z) / 7, 0, 1) ** 1.3,
              clamp(Math.hypot(w, h) / pic.side, 0, 1),
              ((tip.bough ?? 0) * 0.618) % 1,
            );
            uv.push(((slot % cols) + i / 2) / cols, (Math.floor(slot / cols) + 1 - b) / rows);
            if (i && j) {
              const d = base + j * 3 + i;
              if (facing === 1) idx.push(d - 4, d - 3, d, d - 4, d, d - 1);
              else idx.push(d - 4, d, d - 3, d - 4, d - 1, d);
            }
          }
      }
    }
  }
  for (const [name, data, width] of [
    ['position', pos, 3],
    ['normal', norm, 3],
    ['color', colors, 3],
    ['wind', wind, 4],
    ['uv', uv, 2],
  ] as const)
    g.setAttribute(name, new Float32BufferAttribute(data, width));
  g.setIndex(idx);
  g.computeTangents();
  return {
    g,
    paint: (draft: boolean) => atlas(items, cols, draft ? 96 : Math.min(512, Math.floor(1024 / cols))),
  };
}
