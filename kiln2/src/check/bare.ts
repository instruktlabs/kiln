import { Matrix3, MeshStandardMaterial, Vector3 } from 'three';
import { sample, triangle } from '../picture/cpu.js';
import { projections, readSolids } from './outline.js';

type Model = Awaited<ReturnType<typeof readSolids>>;
type Projection = ReturnType<typeof projections> extends Generator<infer Frame> ? Frame : never;

export async function normals(file: Uint8Array) {
  const { parts, points, indices } = await readSolids(file);
  const ab = new Vector3(),
    ac = new Vector3(),
    n = new Vector3(),
    avg = new Vector3();
  let reversed = 0,
    degenerate = 0;
  const pieces = parts.map(({ name, start, end, mesh }) => {
    const g = mesh.geometry,
      local = g.index,
      normal = g.attributes.normal;
    if (!normal || 'isSkinnedMesh' in mesh) throw Error('Expected rigid geometry with vertex normals.');
    const transform = new Matrix3().getNormalMatrix(mesh.matrixWorld);
    let count = 0;
    for (let i = start; i < end; i += 3) {
      const a = points[indices[i]];
      const face = ab
        .subVectors(points[indices[i + 1]], a)
        .cross(ac.subVectors(points[indices[i + 2]], a));
      if (!face.lengthSq()) {
        degenerate++;
        continue;
      }
      avg.setScalar(0);
      for (let j = i - start; j < i - start + 3; j++)
        avg.add(n.fromBufferAttribute(normal, local ? local.getX(j) : j).applyNormalMatrix(transform));
      if (face.dot(avg) < 0) count++;
    }
    reversed += count;
    return { name, triangles: (end - start) / 3, reversed: count };
  });
  return { triangles: indices.length / 3, reversed, degenerate, pieces };
}

function paint(model: Model, { w, h, dir, right, up, center, scale }: Projection) {
  const screen = model.points.map((point) => {
    const v = point.clone().sub(center);
    return {
      x: w * 0.5 + v.dot(right) * scale,
      y: h * 0.5 - v.dot(up) * scale,
      z: v.dot(dir),
      light: 0,
    };
  });
  const rgb = new Uint32Array(w * h),
    part = new Uint32Array(w * h),
    depth = new Float64Array(w * h).fill(-Infinity);
  const indices = model.indices;
  for (const [id, { start, end, mesh }] of model.parts.entries()) {
    const m = mesh.material,
      g = mesh.geometry,
      uv = g.attributes.uv;
    if (!(m instanceof MeshStandardMaterial) || g.attributes.color)
      throw Error('Expected one base paint per solid.');
    const base = m.color.getHex(),
      sheet = m.map?.image as { width: number; height: number; data: Uint8Array } | undefined;
    if (m.map && (!sheet?.data || !uv || base !== 0xffffff)) throw Error('Use a Kiln RGB paint sheet.');
    const index = (i: number) => (g.index ? g.index.getX(i - start) : i - start);
    for (let i = start; i < end; i += 3) {
      const a = screen[indices[i]],
        b = screen[indices[i + 1]],
        c = screen[indices[i + 2]];
      if (!m.side && (b.x - a.x) * (c.y - a.y) > (b.y - a.y) * (c.x - a.x)) continue;
      triangle(a, b, c, w, h, (k, x, y, z) => {
        const d = a.z * x + b.z * y + c.z * z;
        if (d <= depth[k]) return;
        depth[k] = d;
        part[k] = id + 1;
        if (!sheet) {
          rgb[k] = base;
          return;
        }
        const u = uv.getX(index(i)) * x + uv.getX(index(i + 1)) * y + uv.getX(index(i + 2)) * z;
        const v = uv.getY(index(i)) * x + uv.getY(index(i + 1)) * y + uv.getY(index(i + 2)) * z;
        const at = (c: number) => Math.round(sample(sheet.data, sheet.width, sheet.height, u, v, c));
        rgb[k] = at(0) * 65536 + at(1) * 256 + at(2);
      });
    }
  }
  if (!part.some(Boolean)) throw Error('No visible paint at this distance.');
  return { rgb, part };
}

export async function bare(full: Uint8Array, level: Uint8Array, distance: number) {
  const a = await readSolids(full, true),
    b = await readSolids(level, true);
  const views = [];
  for (const frame of projections(a.points, b.points, distance)) {
    const { w, h, x, y, z } = frame;
    const p = paint(a, frame),
      q = paint(b, frame);
    const diff = new Uint8Array(w * h);
    let changed = 0;
    for (let i = 0; i < diff.length; i++) {
      if (p.part[i] && q.part[i] && p.rgb[i] !== q.rgb[i]) {
        diff[i] = 1;
        changed++;
      }
    }
    const spots = [];
    // Group every connected difference. A centre with four changed neighbours
    // spans three pixels on both axes. Silhouettes are measured separately.
    for (let start = 0; start < diff.length; start++) {
      if (diff[start] !== 1) continue;
      const pending = [start];
      diff[start] = 2;
      let core = -1,
        n = 0;
      while (pending.length) {
        const i = pending.pop() as number;
        n++;
        if (diff[i - 1] && diff[i + 1] && diff[i - w] && diff[i + w]) core = i;
        for (const j of [i - 1, i + 1, i - w, i + w])
          if (diff[j] === 1) {
            diff[j] = 2;
            pending.push(j);
          }
      }
      if (core >= 0)
        spots.push({
          x: core % w,
          y: Math.floor(core / w),
          pixels: n,
          piece: a.parts[p.part[core] - 1].name,
          replacement: b.parts[q.part[core] - 1].name,
          before: p.rgb[core],
          after: q.rgb[core],
        });
    }
    views.push({ from: [x, y, z], changed, spots });
  }
  return { distance, views, spots: views.reduce((n, v) => n + v.spots.length, 0) };
}
