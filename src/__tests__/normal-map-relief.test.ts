/**
 * A raised dome must look raised.
 *
 * Kiln once wrote tangents whose handedness turned every normal map over, and
 * `normalMapFromHeight` wrote a green channel that turned it over again, so a
 * generated map looked right only beside the wrong tangents and a scanned
 * library map showed bumps as dents. These tests read the exported GLB and
 * light it by the glTF rules, so two mistakes can no longer hide each other.
 */
import { describe, expect, test } from 'bun:test';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import * as THREE from 'three';
import { APPROVED_TEXTURE_RESOURCES_V1 } from '../material-recipes';
import { normalMapFromHeight } from '../procedural-texture';
import { renderReviewDerivativeGlb, renderSceneToGLB } from '../render';
import { DEFAULT_TEXTURE_RESOLVER } from '../texture-resolver';
import { loadGlbReviewScene } from '../views/glb';
import { decodePng } from '../views/png';

const SIZE = 64;
const RADIUS = 0.8;

/** Every texel of the map, as a point on the plate: right and up run from -1 to 1. */
function paint(texel: (right: number, up: number) => [number, number, number]): THREE.DataTexture {
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let row = 0; row < SIZE; row++)
    for (let column = 0; column < SIZE; column++) {
      const right = ((column + 0.5) / SIZE) * 2 - 1;
      const up = 1 - ((row + 0.5) / SIZE) * 2;
      const rgb = texel(right, up).map((value) => Math.round(value * 255));
      data.set([...rgb, 255], (row * SIZE + column) * 4);
    }
  const texture = new THREE.DataTexture(data, SIZE, SIZE);
  texture.needsUpdate = true;
  return texture;
}

const domeHeight = (right: number, up: number) =>
  Math.sqrt(Math.max(0, RADIUS ** 2 - right ** 2 - up ** 2));

const MAPS: Record<string, () => THREE.DataTexture> = {
  // OpenGL convention, as the scanned library stores it: red faces right, green faces up.
  library: () =>
    paint((right, up) => {
      const out = domeHeight(right, up);
      const normal =
        out > 0 ? new THREE.Vector3(right, up, out).normalize() : new THREE.Vector3(0, 0, 1);
      return [normal.x * 0.5 + 0.5, normal.y * 0.5 + 0.5, normal.z * 0.5 + 0.5];
    }),
  generated: () =>
    normalMapFromHeight(
      paint((right, up) => {
        const height = domeHeight(right, up) / RADIUS;
        return [height, height, height];
      }),
      { strength: 6 },
    ),
};

const PLATES: Record<string, () => THREE.BufferGeometry> = {
  'tangents from Kiln': () => new THREE.PlaneGeometry(2, 2),
  "tangents from the author's computeTangents()": () => {
    const geometry = new THREE.PlaneGeometry(2, 2);
    geometry.computeTangents();
    return geometry;
  },
  'mirrored UVs': () => {
    const geometry = new THREE.PlaneGeometry(2, 2);
    const uv = geometry.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
    return geometry;
  },
};

/**
 * How much brighter each side of the dome facing the light is than the side facing away, read
 * from the GLB by the glTF rules: v runs down the image, and green points up it, against v.
 * With a TANGENT attribute the bitangent is cross(normal, tangent) * w; without one the
 * renderer derives both directions from the UVs.
 */
async function relief(glb: Uint8Array, useTangents: boolean) {
  const document = await new NodeIO().registerExtensions(ALL_EXTENSIONS).readBinary(glb);
  const primitive = document.getRoot().listMeshes()[0]!.listPrimitives()[0]!;
  const corner = (k: number) => primitive.getIndices()?.getScalar(k) ?? k;
  const read = (semantic: string, k: number) =>
    primitive.getAttribute(semantic)!.getElement(corner(k), [] as number[]);
  const [a, b, c] = [0, 1, 2].map((k) => new THREE.Vector3(...read('POSITION', k))) as [
    THREE.Vector3,
    THREE.Vector3,
    THREE.Vector3,
  ];
  const [ta, tb, tc] = [0, 1, 2].map((k) => read('TEXCOORD_0', k)) as [
    number[],
    number[],
    number[],
  ];
  const [s1, t1, s2, t2] = [tb[0]! - ta[0]!, tb[1]! - ta[1]!, tc[0]! - ta[0]!, tc[1]! - ta[1]!];
  const det = s1 * t2 - s2 * t1;
  const e1 = b.clone().sub(a);
  const e2 = c.clone().sub(a);
  const alongU = e1.clone().multiplyScalar(t2).addScaledVector(e2, -t1).divideScalar(det);
  const alongV = e2.clone().multiplyScalar(s1).addScaledVector(e1, -s2).divideScalar(det);
  const normal = new THREE.Vector3(...read('NORMAL', 0));
  const tangent = alongU.clone().normalize();
  const bitangent = alongV.clone().normalize().negate();
  if (useTangents) {
    const [x, y, z, w] = read('TANGENT', 0) as [number, number, number, number];
    tangent.set(x, y, z);
    bitangent.copy(normal).cross(tangent).multiplyScalar(w);
  }
  const image = decodePng(primitive.getMaterial()!.getNormalTexture()!.getImage()!);
  const brightness = (point: THREE.Vector3, light: THREE.Vector3) => {
    const from = point.clone().sub(a);
    const column = Math.floor((ta[0]! + from.dot(alongU) / alongU.lengthSq()) * image.width);
    const row = Math.floor((ta[1]! + from.dot(alongV) / alongV.lengthSq()) * image.height);
    const texel = (row * image.width + column) * 3;
    return new THREE.Vector3()
      .addScaledVector(tangent, image.rgb[texel]! / 127.5 - 1)
      .addScaledVector(bitangent, image.rgb[texel + 1]! / 127.5 - 1)
      .addScaledVector(normal, image.rgb[texel + 2]! / 127.5 - 1)
      .normalize()
      .dot(light);
  };
  const towards = (side: THREE.Vector3) => {
    const light = side.clone().add(normal).normalize();
    const facing = brightness(side.clone().multiplyScalar(0.5), light);
    return facing - brightness(side.clone().multiplyScalar(-0.5), light);
  };
  return {
    lightFromAbove: towards(new THREE.Vector3(0, 1, 0)),
    lightFromTheRight: towards(new THREE.Vector3(1, 0, 0)),
  };
}

function scene(plate: THREE.BufferGeometry, normalMap: THREE.Texture): THREE.Group {
  const mesh = new THREE.Mesh(plate, new THREE.MeshStandardMaterial({ normalMap }));
  mesh.name = 'Plate';
  return new THREE.Group().add(mesh);
}

describe('a raised dome in a normal map looks raised in the exported GLB', () => {
  for (const gltfExporter of ['legacy', 'three'] as const)
    for (const [mapName, map] of Object.entries(MAPS))
      for (const [plateName, plate] of Object.entries(PLATES))
        test(`${gltfExporter} writer, ${mapName} map, ${plateName}`, async () => {
          const { bytes } = await renderSceneToGLB(scene(plate(), map()), { gltfExporter });
          for (const useTangents of [true, false]) {
            const sides = await relief(bytes, useTangents);
            expect(sides.lightFromAbove).toBeGreaterThan(0.3);
            expect(sides.lightFromTheRight).toBeGreaterThan(0.3);
          }
        });
});

test('a review of an older GLB keeps its tangents, which match its maps', async () => {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const handedness = (document: Awaited<ReturnType<typeof io.readBinary>>) => {
    const tangents = document
      .getRoot()
      .listMeshes()[0]!
      .listPrimitives()[0]!
      .getAttribute('TANGENT')!;
    return Array.from(
      { length: tangents.getCount() },
      (_, i) => tangents.getElement(i, [] as number[])[3],
    );
  };
  const { bytes } = await renderSceneToGLB(
    scene(PLATES['tangents from Kiln']!(), MAPS['generated']!()),
  );
  const older = await io.readBinary(bytes);
  const tangents = older.getRoot().listMeshes()[0]!.listPrimitives()[0]!.getAttribute('TANGENT')!;
  tangents.setArray(Float32Array.from(tangents.getArray()!, (v, i) => (i % 4 === 3 ? -v : v)));
  const { root } = await loadGlbReviewScene(await io.writeBinary(older));
  const review = await renderReviewDerivativeGlb(root, { gltfExporter: 'three' });
  expect(handedness(await io.readBinary(review))).toEqual(handedness(older));
  expect(handedness(older)).not.toEqual(handedness(await io.readBinary(bytes)));
});

test('the scanned library stores green-up (OpenGL) normal maps', async () => {
  // A height field has no curl, so the slopes read from red and green agree only when green
  // has the right sign. The residual of the wrong sign is always the larger one.
  const residual = (data: ArrayLike<number>, width: number, height: number, green: 1 | -1) => {
    const slope = (x: number, y: number, channel: 0 | 1) => {
      const o = (y * width + x) * 4;
      const out = Math.max(0.05, data[o + 2]! / 127.5 - 1);
      return ((data[o + channel]! / 127.5 - 1) / out) * (channel === 0 ? -1 : green);
    };
    let sum = 0;
    for (let y = 1; y < height - 1; y++)
      for (let x = 1; x < width - 1; x++)
        sum +=
          (slope(x, y + 1, 0) - slope(x, y - 1, 0) - slope(x + 1, y, 1) + slope(x - 1, y, 1)) ** 2;
    return sum;
  };
  const scanned = Object.values(APPROVED_TEXTURE_RESOURCES_V1).filter(
    (resource) => resource.usage === 'normal' && resource.quality !== 'placeholder',
  );
  expect(scanned.length).toBe(16);
  for (const { id } of scanned) {
    const { data, width, height } = (await DEFAULT_TEXTURE_RESOLVER.loadApprovedTexture(id))
      .image as { data: Uint8Array; width: number; height: number };
    expect([id, residual(data, width, height, 1) < residual(data, width, height, -1)]).toEqual([
      id,
      true,
    ]);
  }
});
