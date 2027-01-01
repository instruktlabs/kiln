/**
 * Kiln 1.10.1 and earlier derived normal maps with green pointing down the image, and a saved
 * material pins the pixels it was saved with. Such a record must keep loading, and everything
 * drawn or exported from it must read the relief the right way round.
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import * as THREE from 'three';
import {
  canonicalMaterialJson,
  materialLibraryResourceId,
  type MaterialRecord,
  type MaterialSourceV1,
} from './material-library';
import {
  createMaterialLibraryPayload,
  createMaterialLibraryTextureResolver,
  createMaterialRecordV1,
  createMaterialRecordV2,
  decodeMaterialLibraryPayload,
  exportMaterialMaps,
  verifyMaterialRecord,
} from './material-library-node';
import { compileProceduralTextureSpecV2 } from './procedural-texture';
import { bakeSceneTextures } from './texture-bake';

const SIZE = 8;
const STRENGTH = 3;
const layers = [{ op: 'noise', colorA: 0x202020, colorB: 0xe0e0e0, scale: 4, seed: 7 }] as const;
const noise = (usage: 'albedo' | 'normal') => ({
  schemaVersion: 2 as const,
  size: SIZE,
  usage,
  layers: [...layers],
});
const source: MaterialSourceV1 = {
  id: 'authored',
  kind: 'procedural',
  provider: 'Kiln',
  creator: 'Fixture author',
  license: {
    spdx: 'CC0-1.0',
    url: 'https://creativecommons.org/publicdomain/zero/1.0/',
    attribution: '',
  },
  originalFiles: [],
};
const sampler = {
  minFilter: 'nearest',
  magFilter: 'nearest',
  wrapS: 'repeat',
  wrapT: 'repeat',
} as const;
const sha = (bytes: Uint8Array | string): `sha256:${string}` =>
  `sha256:${createHash('sha256').update(bytes).digest('hex')}`;

/** The derivation as Kiln 1.10.1 wrote it: green measured down the image. */
function pixelsOf1101(): Uint8Array {
  const height = compileProceduralTextureSpecV2(noise('normal')).pixels;
  const luma = (x: number, y: number) => {
    const at = (((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)) * 4;
    return (0.299 * height[at]! + 0.587 * height[at + 1]! + 0.114 * height[at + 2]!) / 255;
  };
  const out = new Uint8Array(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const right = (luma(x - 1, y) - luma(x + 1, y)) * STRENGTH;
      const down = (luma(x, y - 1) - luma(x, y + 1)) * STRENGTH;
      const length = Math.hypot(right, down, 1);
      out.set(
        [
          Math.round(((right / length) * 0.5 + 0.5) * 255),
          Math.round(((down / length) * 0.5 + 0.5) * 255),
          Math.round((1 / length) * 0.5 * 255 + 127.5),
          255,
        ],
        (y * SIZE + x) * 4,
      );
    }
  return out;
}

/** The same material as Kiln 1.10.1 saved it: its own pixels, hashes and revision. */
async function savedBy1101(record: MaterialRecord): Promise<MaterialRecord> {
  const pixels = pixelsOf1101();
  const bytes = new Uint8Array(
    await sharp(pixels, { raw: { width: SIZE, height: SIZE, channels: 4 } })
      .png({ compressionLevel: 9, adaptiveFiltering: false })
      .toBuffer(),
  );
  const old = structuredClone(record);
  const map = old.manifest.maps.find(({ slot }) => slot === 'normal')!;
  old.files[map.file] = bytes;
  Object.assign(map, { sha256: sha(bytes), bytes: bytes.length });
  if ('procedural' in map) map.procedural!.pixelHash = sha(pixels);
  if ('recipe' in map && map.recipe?.kind === 'procedural')
    Object.assign(map, {
      pixelHash: sha(pixels),
      recipe: { ...map.recipe, pixelHash: sha(pixels) },
    });
  const { revisionId: _, ...content } = old.manifest;
  old.manifest.revisionId = sha(canonicalMaterialJson(content));
  return old;
}

const shared = { materialId: 'pitted', name: 'Pitted', tileable: true, sources: [source] };
const common = { sourceId: 'authored', transforms: [] };
const derive = { kind: 'normal-from-height', strength: STRENGTH } as const;
const create: Record<string, () => Promise<MaterialRecord>> = {
  V1: () =>
    createMaterialRecordV1({
      ...shared,
      maps: [
        { ...common, slot: 'baseColor', procedural: noise('albedo') },
        { ...common, slot: 'normal', procedural: noise('normal'), derive },
      ],
    }),
  V2: () =>
    createMaterialRecordV2({
      ...shared,
      schemaVersion: 2,
      maps: [
        { ...common, slot: 'baseColor', sampler, procedural: noise('albedo') },
        { ...common, slot: 'normal', sampler, procedural: noise('normal'), derive },
      ],
    }),
};
const atlasOf = (child: MaterialRecord) => ({
  ...shared,
  schemaVersion: 2,
  materialId: 'atlas',
  maps: [
    {
      ...common,
      slot: 'normal',
      sampler,
      atlas: {
        schemaVersion: 1,
        width: SIZE,
        height: SIZE,
        usage: 'normal',
        sampler,
        regions: [
          {
            name: 'pits',
            content: { x: 0, y: 0, width: SIZE, height: SIZE },
            gutter: 0,
            edgeMode: 'copy-edge',
            source: {
              kind: 'resource',
              resourceId: materialLibraryResourceId(child.manifest, 'normal'),
              pin: {
                resourceId: child.manifest.materialId,
                revisionId: child.manifest.revisionId,
                sha256: child.manifest.revisionId,
              },
              // A spec may state the source it expects; the stored hash stays a valid statement.
              expected: { imageSha256: child.manifest.maps.at(-1)!.sha256 },
            },
          },
        ],
      },
    },
  ],
});
const normalId = (record: MaterialRecord) => materialLibraryResourceId(record.manifest, 'normal');

let root: string;
beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'kiln-saved-normals-'));
});
afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

test('the fixture is what Kiln 1.10.1 pinned for this recipe', () => {
  expect(sha(pixelsOf1101())).toBe(
    'sha256:82ccc4035b46c5c224fe3ec50b4db8bdccda4f34cd7bb57ab9dac1c0dd2d2a74',
  );
});

for (const schema of ['V1', 'V2'])
  describe(`a ${schema} material saved by Kiln 1.10.1`, () => {
    let current: MaterialRecord;
    let old: MaterialRecord;
    beforeAll(async () => {
      current = await create[schema]!();
      old = await savedBy1101(current);
      expect(sha(old.files['normal.png']!)).not.toBe(sha(current.files['normal.png']!));
    });

    test('still verifies and keeps its stored bytes', async () => {
      await verifyMaterialRecord(old);
      const payload = await createMaterialLibraryPayload([old]);
      expect(await decodeMaterialLibraryPayload(payload)).toEqual([old]);
    });

    test('is drawn with the map a new save would hold', async () => {
      const resolver = await createMaterialLibraryTextureResolver([old]);
      const texture = await resolver.loadApprovedTexture(normalId(old));
      expect(sha(texture.userData['encoded'].bytes)).toBe(sha(current.files['normal.png']!));
      const prepared = await resolver.preparePortableTexture!(normalId(old));
      expect(sha(prepared.bytes)).toBe(sha(current.files['normal.png']!));
      expect(prepared.descriptor).toMatchObject({
        imageSha256: sha(prepared.bytes),
        encodedByteLength: prepared.bytes.length,
      });
      const baseColor = await resolver.loadApprovedTexture(
        materialLibraryResourceId(old.manifest, 'baseColor'),
      );
      expect(sha(baseColor.userData['encoded'].bytes)).toBe(sha(old.files['baseColor.png']!));
    });

    test('exports the map a new save would export', async () => {
      for (const size of [SIZE, 2 * SIZE]) {
        const files = await Promise.all(
          [old, current].map(async (record, i) => {
            const outDir = join(root, `${schema}-${size}-${i}`);
            const { sidecar } = await exportMaterialMaps(record, { outDir, size, repeatMeters: 1 });
            const entry = sidecar.maps.find(({ slot }) => slot === 'normal')!;
            expect(entry.source.sha256).toBe(
              record.manifest.maps.find(({ slot }) => slot === 'normal')!
                .sha256 as `sha256:${string}`,
            );
            return { entry, sha256: sha(await readFile(join(outDir, entry.file))) };
          }),
        );
        expect(files[0]!.sha256).toBe(files[1]!.sha256);
        // `copy` promises the stored bytes, which these are not.
        expect(files.map(({ entry }) => entry.method)).toEqual(
          size === SIZE ? ['recipe', 'copy'] : ['resampled', 'resampled'],
        );
      }
    }, 60_000); // Four in-process CPU previews; measured about 4 s on a fully loaded PC.

    test('gives an atlas the same map, saved or built by a program', async () => {
      const atlas = await createMaterialRecordV2(atlasOf(old), { materials: [old] });
      await verifyMaterialRecord(atlas, { materials: [atlas, old] });
      const resolver = await createMaterialLibraryTextureResolver([atlas, old]);
      const texture = await resolver.loadApprovedTexture(normalId(atlas));
      expect(sha(texture.userData['encoded'].bytes)).toBe(sha(current.files['normal.png']!));
      // The provenance stamp describes the pixels in use, or the export refuses it as stale.
      const scene = new THREE.Group();
      scene.add(
        new THREE.Mesh(
          new THREE.PlaneGeometry(),
          new THREE.MeshStandardMaterial({ normalMap: texture }),
        ),
      );
      expect(await bakeSceneTextures(scene, [])).toHaveLength(1);
      const { resourceId, pin } = atlasOf(old).maps[0]!.atlas.regions[0]!.source;
      const pinned = await resolver.pinnedMaterialMaps!.resolvePinnedMaterialMapPixels(
        resourceId,
        pin as Parameters<
          NonNullable<typeof resolver.pinnedMaterialMaps>['resolvePinnedMaterialMapPixels']
        >[1],
      );
      const { data } = await sharp(current.files['normal.png']!)
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      expect(sha(pinned.pixels)).toBe(sha(data));
    });
  });

test('a derived map that no Kiln release wrote is still refused', async () => {
  const old = await savedBy1101(await create['V1']!());
  const map = old.manifest.maps.find(({ slot }) => slot === 'normal')!;
  (map as { procedural: { derive: { strength: number } } }).procedural.derive.strength = 2;
  const { revisionId: _, ...content } = old.manifest;
  old.manifest.revisionId = sha(canonicalMaterialJson(content));
  await expect(verifyMaterialRecord(old)).rejects.toThrow(/pixel hash mismatch/);
});
