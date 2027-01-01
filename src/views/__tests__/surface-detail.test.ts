import { describe, expect, test } from 'bun:test';
import sharp from 'sharp';
import * as THREE from 'three';
import { renderSceneToGLB } from '../../render';
import { decodePng, renderGlbViewCell, renderGlbViewGrid } from '..';
import { rasterizeCamera, type ResolvedAssetCameraV1 } from '../camera';
import { loadGlbGeometryFlatScene, loadGlbReviewScene } from '../glb';
import { rasterizeView } from '../raster';

/**
 * A triangle is one flat colour in the CPU views, except for the two things an author paints per
 * vertex or per texel that decide what the shape looks like: vertex colours and alpha masks.
 */
const SIZE = 128;
const pixel = (rgb: Uint8Array, x: number, y: number, size = SIZE) => [
  ...rgb.subarray((y * size + x) * 3, (y * size + x) * 3 + 3),
];
const srgb = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
const largestDifference = (a: Uint8Array, b: Uint8Array) => {
  let most = a.length === b.length ? 0 : Infinity;
  for (let i = 0; i < a.length; i++) most = Math.max(most, Math.abs(a[i]! - b[i]!));
  return most;
};
const scene = (...meshes: THREE.Object3D[]) => {
  const root = new THREE.Group();
  root.name = 'Root';
  root.add(...meshes);
  root.updateMatrixWorld(true);
  return root;
};
/** `paint` gives each vertex its linear colour, and its alpha when it returns four numbers. */
const painted = <T extends THREE.BufferGeometry>(
  geometry: T,
  paint: (x: number, y: number, z: number) => number[],
): T => {
  const position = geometry.getAttribute('position');
  const colors: number[] = [];
  for (let i = 0; i < position.count; i++)
    colors.push(...paint(position.getX(i), position.getY(i), position.getZ(i)));
  geometry.setAttribute(
    'color',
    new THREE.Float32BufferAttribute(colors, colors.length / position.count),
  );
  return geometry;
};
const perspective = (over: Partial<ResolvedAssetCameraV1> = {}): ResolvedAssetCameraV1 => ({
  version: 'kiln.camera.v1',
  projection: 'perspective',
  position: [0, 0, 5],
  target: [0, 0, 0],
  up: [0, 1, 0],
  aspect: 1,
  near: 0.1,
  far: 100,
  fovDeg: 40,
  ...over,
});

describe('vertex colours in the CPU views', () => {
  const ball = (geometry: THREE.BufferGeometry, material: THREE.Material) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'Ball';
    return scene(mesh);
  };
  const red = () =>
    ball(
      painted(new THREE.SphereGeometry(0.5, 24, 16), () => [1, 0, 0]),
      new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true }),
    );
  const paintedRed = () =>
    ball(
      new THREE.SphereGeometry(0.5, 24, 16),
      new THREE.MeshStandardMaterial({ color: 0xff0000 }),
    );

  test.each(['legacy', 'three'] as const)(
    'a ball with red vertex colours looks like a ball of red material (%s writer)',
    async (gltfExporter) => {
      const [byVertex, byMaterial] = await Promise.all(
        [red(), paintedRed()].map(
          async (root) => (await renderSceneToGLB(root, { gltfExporter })).bytes,
        ),
      );
      const sheets = [await renderGlbViewGrid(byVertex!), await renderGlbViewGrid(byMaterial!)];
      expect(
        largestDifference(...(sheets.map((s) => decodePng(s.png).rgb) as [Uint8Array, Uint8Array])),
      ).toBeLessThanOrEqual(1);
      for (const camera of [
        perspective({ position: [1.5, 1, 1.5] }),
        perspective({ projection: 'orthographic', fovDeg: undefined, halfHeight: 0.7 }),
      ]) {
        const shots = await Promise.all(
          [byVertex!, byMaterial!].map(async (bytes) =>
            rasterizeCamera((await loadGlbReviewScene(bytes)).root, camera, SIZE),
          ),
        );
        expect(pixel(shots[1]!, 64, 64)[1]).toBe(0);
        expect(largestDifference(shots[0]!, shots[1]!)).toBeLessThanOrEqual(1);
      }
    },
  );

  test('a colour runs smoothly between vertices, multiplied by the material and the light', () => {
    const plane = new THREE.Mesh(
      painted(new THREE.PlaneGeometry(2, 2), (x, y) => [(x + 1) / 2, (y + 1) / 2, 1]),
      new THREE.MeshStandardMaterial({ color: new THREE.Color(0.5, 1, 1), vertexColors: true }),
    );
    const rgb = rasterizeView(scene(plane), [0, 0, 1], { size: SIZE });
    const scale = SIZE * 0.45;
    const light = 0.25 + 1.1 / Math.hypot(1.5, 2, 1);
    for (const [px, py] of [
      [20, 20],
      [64, 30],
      [100, 64],
      [90, 110],
    ] as const) {
      const red = (px + 0.5 - SIZE / 2) / scale / 2 + 0.5;
      const green = (SIZE / 2 - py - 0.5) / scale / 2 + 0.5;
      const expected = [0.5 * red, green, 1].map((c) => Math.round(srgb(c * light) * 255));
      expect(
        largestDifference(Uint8Array.from(pixel(rgb, px, py)), Uint8Array.from(expected)),
      ).toBeLessThanOrEqual(1);
    }
  });

  test('a perspective shot places the colours right, also where the near plane cuts the triangle', () => {
    // A floor under the camera: it runs from behind the near plane to the distance.
    const floor = new THREE.Mesh(
      painted(new THREE.PlaneGeometry(8, 8).rotateX(-Math.PI / 2), (x, _y, z) => [
        (x + 4) / 8,
        (z + 4) / 8,
        0,
      ]),
      new THREE.MeshStandardMaterial({ vertexColors: true }),
    );
    const camera = perspective({ position: [0, 1, 1], target: [0, 0, -1], near: 0.9 });
    const rgb = rasterizeCamera(scene(floor), camera, SIZE);
    const eye = new THREE.Vector3(0, 1, 1);
    const back = eye
      .clone()
      .sub(new THREE.Vector3(0, 0, -1))
      .normalize();
    const right = new THREE.Vector3(0, 1, 0).cross(back).normalize();
    const up = back.clone().cross(right);
    const spread = Math.tan((20 * Math.PI) / 180);
    let compared = 0;
    for (let py = 40; py < SIZE; py += 9)
      for (let px = 4; px < SIZE; px += 13) {
        const ray = back
          .clone()
          .negate()
          .addScaledVector(right, ((px + 0.5) / (SIZE / 2) - 1) * spread)
          .addScaledVector(up, (1 - (py + 0.5) / (SIZE / 2)) * spread);
        const depth = -eye.y / ray.y;
        const hit = eye.clone().addScaledVector(ray, depth);
        if (ray.y >= 0 || depth < 0.92 || Math.abs(hit.x) > 3.9 || Math.abs(hit.z) > 3.9) continue;
        // The floor faces up, where the key light is full.
        const expected = [(hit.x + 4) / 8, (hit.z + 4) / 8, 0].map((c) =>
          Math.round(srgb(c) * 255),
        );
        expect(
          largestDifference(Uint8Array.from(pixel(rgb, px, py)), Uint8Array.from(expected)),
        ).toBeLessThanOrEqual(1);
        compared++;
      }
    expect(compared).toBeGreaterThan(30);
  });

  test('vertex alpha shows what is behind a blended surface and is ignored on an opaque one', () => {
    const body = () =>
      new THREE.Mesh(
        new THREE.BoxGeometry(1, 1, 1),
        new THREE.MeshStandardMaterial({ color: 0xff0000 }),
      );
    const pane = (alpha: number | undefined, material: THREE.MeshStandardMaterialParameters) => {
      const plane = new THREE.PlaneGeometry(2, 2);
      const mesh = new THREE.Mesh(
        alpha === undefined ? plane : painted(plane, () => [1, 1, 1, alpha]),
        new THREE.MeshStandardMaterial({ color: 0x0000ff, ...material }),
      );
      mesh.position.z = 1;
      return mesh;
    };
    for (const draw of [
      (root: THREE.Object3D) => rasterizeView(root, [0, 0, 1], { size: SIZE }),
      (root: THREE.Object3D) => rasterizeCamera(root, perspective(), SIZE),
    ]) {
      const byOpacity = draw(scene(body(), pane(undefined, { transparent: true, opacity: 0.5 })));
      const glass = { transparent: true, vertexColors: true };
      // Listed before the part behind it, the pane still has to be drawn after it.
      expect(
        largestDifference(draw(scene(pane(0.5, glass), body())), byOpacity),
      ).toBeLessThanOrEqual(1);
      const opaque = draw(scene(body(), pane(undefined, {})));
      expect(
        largestDifference(draw(scene(body(), pane(0.5, { vertexColors: true }))), opaque),
      ).toBe(0);
    }
  });

  test('colours that the material does not use are not drawn', () => {
    const geometry = painted(new THREE.SphereGeometry(0.5, 24, 16), () => [1, 0, 0]);
    const unused = ball(geometry, new THREE.MeshStandardMaterial({ color: 0x00ff00 }));
    const plain = ball(
      new THREE.SphereGeometry(0.5, 24, 16),
      new THREE.MeshStandardMaterial({ color: 0x00ff00 }),
    );
    expect(
      largestDifference(
        rasterizeView(unused, [1, 0, 0], { size: SIZE }),
        rasterizeView(plain, [1, 0, 0], { size: SIZE }),
      ),
    ).toBe(0);
  });
});

describe('alpha-masked surfaces in the CPU views', () => {
  const CELLS = 8;
  // Not symmetric, so a mirrored or turned picture cannot pass.
  const solid = (column: number, row: number) => (column * 3 + row * 5) % 7 < 3;
  const maskTexture = () => {
    const data = new Uint8Array(CELLS * CELLS * 4);
    for (let row = 0; row < CELLS; row++)
      for (let column = 0; column < CELLS; column++)
        data.set([40, 160, 60, solid(column, row) ? 255 : 0], (row * CELLS + column) * 4);
    const texture = new THREE.DataTexture(data, CELLS, CELLS);
    texture.name = 'LeafMask';
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  };
  const card = (texture: THREE.Texture, over: THREE.MeshStandardMaterialParameters = {}) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.MeshStandardMaterial({
        map: texture,
        alphaTest: 0.5,
        side: THREE.DoubleSide,
        ...over,
      }),
    );
    mesh.name = 'Card';
    return scene(mesh);
  };
  /** Whether the card shows at the texture coordinate, in a front view of the 2 x 2 card. */
  const shows = (rgb: Uint8Array, u: number, v: number, scale = SIZE * 0.45) => {
    const at = pixel(
      rgb,
      Math.floor(SIZE / 2 + (2 * u - 1) * scale),
      Math.floor(SIZE / 2 - (2 * v - 1) * scale),
    );
    return at.join() !== pixel(rgb, 0, 0).join();
  };
  /** The mask as the picture shows it, by texel; rows run down the image as `v` grows. */
  const pattern = (rgb: Uint8Array, scale?: number) =>
    Array.from({ length: CELLS }, (_, row) =>
      Array.from({ length: CELLS }, (_, column) =>
        shows(rgb, (column + 0.5) / CELLS, (row + 0.5) / CELLS, scale) ? '#' : '.',
      ).join(''),
    );
  const expected = Array.from({ length: CELLS }, (_, row) =>
    Array.from({ length: CELLS }, (_, column) => (solid(column, row) ? '#' : '.')).join(''),
  );
  const WHOLE = Array<string>(CELLS).fill('#'.repeat(CELLS));

  test.each(['legacy', 'three'] as const)(
    'a card shows the shape of its mask in sheets, cells and shots (%s writer)',
    async (gltfExporter) => {
      const { bytes } = await renderSceneToGLB(card(maskTexture()), { gltfExporter });
      const flat = (await loadGlbGeometryFlatScene(bytes)).root;
      expect(pattern(rasterizeView(flat, [0, 0, 1], { size: SIZE }))).toEqual(expected);
      const review = (await loadGlbReviewScene(bytes)).root;
      expect(pattern(rasterizeView(review, [0, 0, 1], { size: SIZE }))).toEqual(expected);
      const camera = perspective();
      const scale = SIZE / 2 / (5 * Math.tan((20 * Math.PI) / 180));
      expect(pattern(rasterizeCamera(review, camera, SIZE), scale)).toEqual(expected);
      const cell = await renderGlbViewCell(
        bytes,
        { name: 'shot', dir: [0, 0, 1] },
        { size: SIZE, camera },
      );
      expect(pattern(decodePng(cell.png).rgb, scale)).toEqual(expected);
    },
  );

  test('a hole shows what is behind the card', () => {
    const root = card(maskTexture());
    const wall = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.MeshStandardMaterial({ color: 0xff0000 }),
    );
    wall.position.z = -0.5;
    // Listed first or last, the card in front must not keep the wall from showing through.
    for (const order of [
      [wall, root.children[0]!],
      [root.children[0]!, wall],
    ]) {
      const rgb = rasterizeView(scene(...order.map((mesh) => mesh.clone())), [0, 0, 1], {
        size: SIZE,
      });
      for (const [column, row] of [
        [0, 0],
        [1, 0],
        [3, 2],
        [6, 5],
      ] as const) {
        const x = Math.floor(SIZE / 2 + ((2 * (column + 0.5)) / CELLS - 1) * SIZE * 0.45);
        const y = Math.floor(SIZE / 2 - ((2 * (row + 0.5)) / CELLS - 1) * SIZE * 0.45);
        expect(pixel(rgb, x, y)[1]! > 100).toBe(solid(column, row));
      }
    }
  });

  test('the mask follows the texture transform, its wrapping and its UV channel', () => {
    const draw = (root: THREE.Object3D) => rasterizeView(root, [0, 0, 1], { size: SIZE });
    const shifted = maskTexture();
    shifted.wrapS = THREE.RepeatWrapping;
    shifted.offset.set(0.25, 0);
    expect(pattern(draw(card(shifted)))).toEqual(
      expected.map((row) => row.slice(2) + row.slice(0, 2)),
    );
    const mirrored = maskTexture();
    mirrored.wrapS = THREE.MirroredRepeatWrapping;
    mirrored.offset.set(1, 0);
    expect(pattern(draw(card(mirrored)))).toEqual(
      expected.map((row) => [...row].reverse().join('')),
    );
    const clamped = maskTexture();
    clamped.wrapS = THREE.ClampToEdgeWrapping;
    clamped.offset.set(1, 0);
    expect(pattern(draw(card(clamped)))).toEqual(
      expected.map((row) => row.slice(-1).repeat(CELLS)),
    );
    const second = maskTexture();
    second.channel = 1;
    const root = card(second);
    const { geometry } = root.children[0] as THREE.Mesh;
    geometry.setAttribute('uv1', geometry.getAttribute('uv'));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(8), 2));
    expect(pattern(draw(root))).toEqual(expected);
  });

  test('vertex alpha and opacity count towards the cut-out', () => {
    const faded = card(maskTexture(), { vertexColors: true });
    painted((faded.children[0] as THREE.Mesh).geometry, (x) => [1, 1, 1, x < 0 ? 1 : 0]);
    // Alpha falls from 1 at the left edge to 0 at the right one: the cutoff 0.5 is half way.
    expect(pattern(rasterizeView(faded, [0, 0, 1], { size: SIZE }))).toEqual(
      expected.map((row) => `${row.slice(0, CELLS / 2)}${'.'.repeat(CELLS / 2)}`),
    );
  });

  test('reads grey, palette and 16-bit masks; an image it cannot read leaves the card whole', async () => {
    const source = maskTexture().image.data as Uint8Array;
    const raw = () => sharp(source, { raw: { width: CELLS, height: CELLS, channels: 4 } });
    const draw = (mime: string, bytes: Uint8Array) => {
      const texture = new THREE.Texture();
      texture.flipY = false;
      texture.userData.encoded = { mime, bytes: new Uint8Array(bytes) };
      return pattern(rasterizeView(card(texture), [0, 0, 1], { size: SIZE }));
    };
    const kinds: Array<[number, number, Uint8Array]> = [
      [8, 6, await raw().png().toBuffer()],
      [8, 3, await raw().png({ palette: true }).toBuffer()],
      [8, 4, await raw().toColourspace('b-w').png().toBuffer()],
      [16, 6, await raw().toColourspace('rgb16').png().toBuffer()],
    ];
    for (const [bits, type, bytes] of kinds) {
      expect([bytes[24]! <= bits, bytes[25]]).toEqual([true, type]);
      expect(draw('image/png', bytes)).toEqual(expected);
    }
    expect(draw('image/webp', await raw().webp({ lossless: true }).toBuffer())).toEqual(WHOLE);
    expect(draw('image/png', kinds[0]![2].subarray(0, 60))).toEqual(WHOLE);
  });
});
