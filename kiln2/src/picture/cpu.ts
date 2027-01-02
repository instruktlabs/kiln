import {
  AnimationMixer,
  Box3,
  type Color,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  LoadingManager,
  LoopOnce,
  Matrix3,
  Mesh,
  RepeatWrapping,
  RGBFormat,
  SkinnedMesh,
  Vector3,
  Vector4,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { png, readSheet } from './png.js';

import { type Point, triangle } from './triangle.js';

export { triangle };

import type { View } from '../host/types.js';

export type { View };
export function sample(
  data: Uint8Array,
  width: number,
  height: number,
  u: number,
  v: number,
  ch: number,
  channels = 3,
) {
  const x = Math.min(width - 1, Math.max(0, width * u - 0.5)),
    y = Math.min(height - 1, Math.max(0, height * v - 0.5));
  const i = Math.floor(x),
    j = Math.floor(y),
    dx = x - i,
    dy = y - j;
  const a = (j * width + i) * channels + ch,
    b = a + (i + 1 < width ? channels : 0),
    row = j + 1 < height ? width * channels : 0;
  return (
    (data[a] * (1 - dx) + data[b] * dx) * (1 - dy) + (data[a + row] * (1 - dx) + data[b + row] * dx) * dy
  );
}
export async function loadModel(bytes: Uint8Array, seconds: number, rgba = false) {
  if (bytes.byteLength < 20 || new DataView(bytes.buffer, bytes.byteOffset).getUint32(0) !== 0x676c5446)
    throw Error('Expected a binary GLB.');
  const loader = new GLTFLoader(
    new LoadingManager().setURLModifier(() => {
      throw Error('Choose a self-contained GLB for inspection.');
    }),
  );
  loader.register((parser) => ({
    name: 'kiln-internal-png',
    async loadTexture(index) {
      const image = parser.json.images[parser.json.textures[index].source];
      if (image.mimeType !== 'image/png' || image.bufferView === undefined)
        throw Error('Expected an embedded PNG.');
      const { width, height, data } = readSheet(
        await parser.getDependency('bufferView', image.bufferView),
      );
      let t: DataTexture;
      if (rgba || data.length === width * height * 4) {
        const pixels = data.length === width * height * 4 ? data : new Uint8Array(width * height * 4);
        if (pixels !== data)
          for (let i = 0; i < width * height; i++) {
            for (let c = 0; c < 3; c++) pixels[4 * i + c] = data[3 * i + c];
            pixels[4 * i + 3] = 255;
          }
        t = new DataTexture(pixels, width, height);
        t.magFilter = LinearFilter;
        t.minFilter = LinearMipmapLinearFilter;
        t.generateMipmaps = true;
        t.needsUpdate = true;
      } else t = new DataTexture(data, width, height, RGBFormat);
      t.wrapS = t.wrapT = RepeatWrapping;
      t.flipY = false;
      return t;
    },
  }));
  const { scene, animations } = await loader.parseAsync(Uint8Array.from(bytes).buffer, '');
  if (seconds && animations.length) {
    const m = new AnimationMixer(scene);
    const action = m.clipAction(animations[0]);
    if (seconds === animations[0].duration) {
      action.setLoop(LoopOnce, 1);
      action.clampWhenFinished = true;
    }
    action.play();
    m.setTime(seconds);
  }
  scene.updateMatrixWorld(true);
  return scene;
}

// Render only the delivered triangles. The authoring process has no picture code.
export async function picture(
  bytes: Uint8Array,
  seconds = 0,
  width = 960,
  height = 540,
  view: View = {},
  frame?: Box3,
) {
  const scene = await loadModel(bytes, seconds);
  const bounds = frame ?? new Box3().setFromObject(scene, true),
    center = bounds.getCenter(new Vector3());
  if (bounds.isEmpty()) throw Error('No visible geometry.');
  const eye = new Vector3(...(view.from ?? ([0.36, 0.29, 1] as const))).normalize();
  if (!(eye.lengthSq() > 0.9)) throw Error('Choose a nonzero viewing direction.');
  const pole = Math.abs(eye.y) > 0.9999 ? new Vector3(0, 0, -1) : new Vector3(0, 1, 0);
  const right = new Vector3().crossVectors(pole, eye).normalize();
  const cut = view.cut,
    flat = view.light === 'flat',
    stripes = view.light === 'stripes';
  const surface = new Vector3();
  const reflection = new Vector3();

  const up = new Vector3().crossVectors(eye, right),
    sun = (view.light === 'side' ? new Vector3(-1, 0.18, 0.11) : new Vector3(-0.6, 1, 0.48)).normalize();
  const size = bounds.getSize(new Vector3());
  const span = (dir: Vector3) =>
    Math.abs(dir.x) * size.x + Math.abs(dir.y) * size.y + Math.abs(dir.z) * size.z;
  const w = width * 2,
    h = height * 2,
    scale = 0.82 * Math.min(w / span(right), h / span(up));
  const project = (v: Vector3, light: number): Point => ({
    x: w * 0.5 + v.dot(right) * scale,
    y: h * 0.48 - v.dot(up) * scale,
    z: v.dot(eye),
    light,
  });
  const depth = new Float32Array(w * h).fill(-Infinity),
    shadow = new Uint8Array(w * h),
    color = new Uint8ClampedArray(3 * w * h);
  scene.traverse((mesh) => {
    if (!(mesh instanceof Mesh)) return;
    const g = mesh.geometry,
      p = g.getAttribute('position'),
      n = g.getAttribute('normal'),
      idx = g.getIndex();
    const normalMatrix = new Matrix3().getNormalMatrix(mesh.matrixWorld);
    const bump = !flat && !view.clay && mesh.material.normalMap?.image?.data;
    const finish = !flat && !view.clay && mesh.material.roughnessMap?.image?.data;
    const tangent = g.getAttribute('tangent');
    const half = eye.clone().add(sun).normalize(),
      lit = new Vector3();
    const map = mesh.material.map?.image,
      alpha = map && map.data.length === map.width * map.height * 4;
    const tint = g.getAttribute('color');
    const sheet = view.clay ? undefined : map,
      uv = g.getAttribute('uv');
    const ink: Color = mesh.material.color.clone().convertLinearToSRGB();
    if (view.clay) ink.setRGB(0.76, 0.744, 0.71);
    const direction = (i: number, d: Vector3) => {
      if (mesh instanceof SkinnedMesh) {
        const transformed = mesh.applyBoneTransform(i, new Vector4(d.x, d.y, d.z, 0));
        d.set(transformed.x, transformed.y, transformed.z).normalize();
      }
      return d;
    };
    const sides: number[] = [],
      normals: Vector3[] = [],
      tangents: Vector3[] = [],
      axis = new Vector3(),
      across = new Vector3();
    const beyond = (a: number, b: number, c: number, u: number, v: number, t: number) =>
      cut && sides[a] * u + sides[b] * v + sides[c] * t > cut.at;
    const points: Point[] = [],
      cast: Point[] = [];
    for (let i = 0; i < p.count; i++) {
      const v = mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld).sub(center);
      const dir = direction(i, new Vector3().fromBufferAttribute(n, i)).applyNormalMatrix(normalMatrix);
      if (cut) sides.push(v[cut.axis] + center[cut.axis]);
      if (stripes || bump || finish) normals.push(dir);
      if (bump && tangent)
        tangents.push(
          direction(i, new Vector3().fromBufferAttribute(tangent, i)).transformDirection(
            mesh.matrixWorld,
          ),
        );
      const light = flat
        ? 1
        : 0.66 + 0.12 * dir.y + 0.46 * Math.max(0, sun.dot(dir)) + 0.15 * Math.max(0, dir.dot(eye));
      points.push(project(v, light));
      cast.push(project(v.addScaledVector(sun, -(v.y + size.y * 0.5) / sun.y), 0));
    }
    const id = (k: number) => (idx ? idx.getX(k) : k);
    for (let i = 0; i < (idx?.count ?? p.count); i += 3) {
      const ia = id(i),
        ib = id(i + 1),
        ic = id(i + 2),
        a = points[ia],
        b = points[ib],
        c = points[ic];
      const visible = (u: number, v: number, t: number) => {
        if (!alpha || !uv) return true;
        const x = u * uv.getX(ia) + v * uv.getX(ib) + t * uv.getX(ic),
          y = u * uv.getY(ia) + v * uv.getY(ib) + t * uv.getY(ic);
        return (
          sample(map.data, map.width, map.height, x - Math.floor(x), y - Math.floor(y), 3, 4) >=
          255 * mesh.material.alphaTest
        );
      };
      triangle(cast[ia], cast[ib], cast[ic], w, h, (k, u, v, t) => {
        if (!flat && visible(u, v, t) && !beyond(ia, ib, ic, u, v, t)) shadow[k] = 1;
      });
      triangle(a, b, c, w, h, (k, u, v, t) => {
        const z = u * a.z + v * b.z + t * c.z;
        if (z < depth[k] || !visible(u, v, t) || beyond(ia, ib, ic, u, v, t)) return;
        depth[k] = z;
        const l = 255 * (u * a.light + v * b.light + t * c.light);
        if (stripes) {
          surface
            .copy(normals[ia])
            .multiplyScalar(u)
            .addScaledVector(normals[ib], v)
            .addScaledVector(normals[ic], t)
            .normalize();
          reflection.copy(eye).negate().reflect(surface);
          const value = Math.sin(31 * reflection.dot(right) + 12 * reflection.dot(up)) >= 0 ? 236 : 32;
          color[3 * k] = color[3 * k + 1] = color[3 * k + 2] = value;
          return;
        }
        if (sheet && uv) {
          const x = u * uv.getX(ia) + v * uv.getX(ib) + t * uv.getX(ic);
          const y = u * uv.getY(ia) + v * uv.getY(ib) + t * uv.getY(ic);
          if (view.squares) {
            const value = (Math.floor(x * 32) + Math.floor(y * 32)) % 2 === 0 ? 206 : 83;
            color[3 * k] = color[3 * k + 1] = color[3 * k + 2] = value;
            return;
          }
          const read = (data: Uint8Array, ch: number) =>
            sample(
              data,
              sheet.width,
              sheet.height,
              x - Math.floor(x),
              y - Math.floor(y),
              ch,
              data === map.data && alpha ? 4 : 3,
            );
          if (bump || finish) {
            lit
              .copy(normals[ia])
              .multiplyScalar(u)
              .addScaledVector(normals[ib], v)
              .addScaledVector(normals[ic], t)
              .normalize();
            if (bump && tangent) {
              axis
                .copy(tangents[ia])
                .multiplyScalar(u)
                .addScaledVector(tangents[ib], v)
                .addScaledVector(tangents[ic], t);
              axis.addScaledVector(lit, -axis.dot(lit)).normalize();
              across.crossVectors(lit, axis).multiplyScalar(tangent.getW(ia));
              lit
                .multiplyScalar(read(bump, 2) - 127.5)
                .addScaledVector(axis, read(bump, 0) - 127.5)
                .addScaledVector(across, read(bump, 1) - 127.5)
                .normalize();
            }
            const r = finish ? read(finish, 1) / 255 : mesh.material.roughness;
            const metal = finish ? read(finish, 2) / 255 : mesh.material.metalness;
            const ambient = finish && mesh.material.aoMap ? read(finish, 0) / 255 : 1;
            const diffuse = ambient * (0.47 + 0.16 * lit.y) + 0.79 * Math.max(0, lit.dot(sun));
            const specular = Math.max(0, lit.dot(half)) ** (2 + 125 * (1 - r) ** 2);
            const sky = 0.32 + 0.34 * Math.max(0, 2 * lit.y * lit.dot(eye) - eye.y);
            for (let ch = 0; ch < 3; ch++) {
              const base =
                read(sheet.data, ch) *
                (tint
                  ? Math.sqrt(
                      tint.getComponent(ia, ch) * u +
                        tint.getComponent(ib, ch) * v +
                        tint.getComponent(ic, ch) * t,
                    )
                  : 1);
              color[k * 3 + ch] =
                base * (diffuse * (1 - metal) + metal * (sky + 0.22 * r)) +
                (24 + (base - 24) * metal) * specular * (1 - 0.64 * r);
            }
          } else for (let ch = 0; ch < 3; ch++) color[k * 3 + ch] = (read(sheet.data, ch) * l) / 255;
          return;
        }
        if (tint && !view.clay) {
          for (let ch = 0; ch < 3; ch++) {
            const factor = Math.sqrt(
              Math.max(
                0,
                tint.getComponent(ia, ch) * u +
                  tint.getComponent(ib, ch) * v +
                  tint.getComponent(ic, ch) * t,
              ),
            );
            color[k * 3 + ch] = (ch === 0 ? ink.r : ch === 1 ? ink.g : ink.b) * l * factor;
          }
          return;
        }
        color[k * 3] = ink.r * l;
        color[k * 3 + 1] = ink.g * l;
        color[k * 3 + 2] = ink.b * l;
      });
    }
  });
  const output = new Uint8Array(width * height * 3);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (depth[i] !== -Infinity) continue;
      const light =
        (view.ground === 'dark' ? 68 : 222) -
        23 * ((x / w - 0.5) ** 2 + (y / h - 0.45) ** 2) -
        (11 * y) / h;
      let shade = 0;
      for (const dy of [-w * 3, 0, w * 3])
        for (const dx of [-3, 0, 3]) if (x + dx >= 0 && x + dx < w) shade += shadow[i + dx + dy] ?? 0;
      color[3 * i] = light - shade * 5.4;
      color[3 * i + 1] = light + 1 - shade * 5.1;
      color[3 * i + 2] = light - 2 - shade * 4.5;
    }
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      for (let k = 0; k < 3; k++) {
        const i = (y * w + x) * 6 + k;
        output[(y * width + x) * 3 + k] = Math.round(
          (color[i] + color[i + 3] + color[i + w * 3] + color[i + w * 3 + 3]) / 4,
        );
      }
  return png(width, height, output);
}
