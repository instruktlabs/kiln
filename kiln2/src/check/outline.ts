import { Box3, InstancedMesh, LoadingManager, Mesh, Texture, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { loadModel, triangle } from '../picture/cpu.js';

// Read the delivered meshes in their default pose. This test is for opaque,
// solid surfaces. Leaf cards need their alpha cutouts and a different check.
export async function readSolids(file: Uint8Array, painted = false) {
  const loader = new GLTFLoader(
    new LoadingManager().setURLModifier(() => {
      throw Error('Expected embedded geometry.');
    }),
  );
  loader.register(() => ({
    name: 'kiln-silhouette',
    async loadTexture() {
      return new Texture();
    },
  }));
  const scene = painted
    ? await loadModel(file, 0)
    : (await loader.parseAsync(Uint8Array.from(file).buffer, '')).scene;
  scene.updateMatrixWorld(true);
  const parts: { name: string; start: number; end: number; mesh: Mesh }[] = [];
  const points: Vector3[] = [],
    indices: number[] = [];
  scene.traverseVisible((mesh) => {
    if (!(mesh instanceof Mesh)) return;
    if (mesh.material.alphaTest || mesh.material.transparent || mesh instanceof InstancedMesh)
      throw Error('Use opaque solids for the silhouette check.');
    parts.push({
      name: mesh.name,
      mesh,
      start: indices.length,
      end: indices.length + (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count),
    });
    const g = mesh.geometry,
      n = g.attributes.position.count,
      start = points.length;
    for (let i = 0; i < n; i++)
      points.push(mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld));
    for (let i = 0; i < (g.index?.count ?? n); i++)
      indices.push(start + (g.index ? g.index.getX(i) : i));
  });
  if (!points.length || !indices.length) throw Error('No geometry for silhouette comparison.');
  return { points, indices, parts };
}

// Distance to the nearest filled pixel, first along rows and then down columns.
// Each row contributes a parabola with the horizontal distance squared as its
// minimum. Store only the parabola that wins on each interval.
function outside(a: Uint8Array, b: Uint8Array, w: number, h: number) {
  const d = new Float64Array(a.length);
  for (let row = 0; row < d.length; row += w) {
    let last = -Infinity;
    for (let i = row; i < row + w; i++) {
      if (b[i]) last = i;
      d[i] = i - last;
    }
    last = Infinity;
    for (let i = row + w - 1; i >= row; i--) {
      if (b[i]) last = i;
      const dx = Math.min(d[i], last - i);
      d[i] = dx * dx;
    }
  }
  const candidate = new Int32Array(h),
    edge = new Float64Array(h);
  let max = 0;
  for (let x = 0; x < w; x++) {
    let n = 0;
    for (let y = 0; y < h; y++) {
      const cost = d[x + y * w];
      if (!Number.isFinite(cost)) continue;
      let start = -Infinity;
      while (n) {
        const prev = candidate[n - 1];
        start = (cost + y * y - d[x + prev * w] - prev * prev) / (2 * (y - prev));
        if (start > edge[n - 1]) break;
        n--;
      }
      candidate[n] = y;
      edge[n++] = start;
    }
    if (!n) throw Error('No visible pixels in this view.');
    let k = 0;
    for (let y = 0; y < h; y++) {
      const i = y * w + x;
      if (!a[i] || b[i]) continue;
      while (k + 1 < n && edge[k + 1] <= y) k++;
      const dy = y - candidate[k];
      max = Math.max(max, d[x + candidate[k] * w] + dy * dy);
    }
  }
  return Math.sqrt(max);
}
export async function outlines(a: Uint8Array, b: Uint8Array, distance: number) {
  if (!(distance > 0 && Number.isFinite(distance))) throw Error('Choose a positive distance.');
  const first = await readSolids(a),
    second = await readSolids(b);
  const views = [];
  for (const { x, y, z, right, up, center, w, h, scale } of projections(
    first.points,
    second.points,
    distance,
  )) {
    const mask = ({ points, indices }: typeof first) => {
      const screen = points.map((point) => {
        const p = point.clone().sub(center);
        return { x: w * 0.5 + p.dot(right) * scale, y: h * 0.5 + p.dot(up) * scale, z: 0, light: 0 };
      });
      const pixels = new Uint8Array(w * h);
      const paint = (k: number) => {
        pixels[k] = 1;
      };
      for (let i = 0; i < indices.length; i += 3)
        triangle(screen[indices[i]], screen[indices[i + 1]], screen[indices[i + 2]], w, h, paint);
      if (!pixels.includes(1)) throw Error('No visible pixels in this view.');
      return pixels;
    };
    const l = mask(first),
      r = mask(second);
    let changed = 0;
    for (let i = 0; i < l.length; i++) if (l[i] !== r[i]) changed++;
    const pixels = changed ? Math.max(outside(l, r, w, h), outside(r, l, w, h)) : 0;
    views.push({ from: [x, y, z], pixels, changed });
  }
  return {
    distance,
    lines: 1440,
    verticalDegrees: 60,
    views,
    maxPixels: Math.max(...views.map((v) => v.pixels)),
  };
}

export function* projections(a: Vector3[], b: Vector3[], distance: number) {
  if (!(distance > 0 && Number.isFinite(distance))) throw Error('Choose a positive distance.');
  const bounds = new Box3().setFromPoints(a).union(new Box3().setFromPoints(b));
  const center = bounds.getCenter(new Vector3());
  const scale = 1440 / (2 * distance * Math.tan(Math.PI / 6));

  for (const x of [-1, 0, 1])
    for (const y of [-1, 0, 1])
      for (const z of [-1, 0, 1]) {
        if (![1, 3].includes(x * x + y * y + z * z)) continue;
        const dir = new Vector3(x, y, z).normalize();
        const right = new Vector3()
          .crossVectors(new Vector3(0, x || z ? 1 : 0, x || z ? 0 : 1), dir)
          .normalize();
        const up = new Vector3().crossVectors(dir, right);
        const size = bounds.getSize(new Vector3());
        const span = (v: Vector3) =>
          Math.ceil((Math.abs(v.x) * size.x + Math.abs(v.y) * size.y + Math.abs(v.z) * size.z) * scale) +
          4;
        const w = span(right),
          h = span(up);
        if (!(w * h <= 16 * 1024 * 1024)) throw Error('Choose a distance that frames this object.');

        yield { x, y, z, right, up, dir, w, h, scale, center };
      }
}
