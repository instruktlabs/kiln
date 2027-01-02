import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { validateBytes } from 'gltf-validator';
import { Color, Matrix4 } from 'three';
import { figure } from '../examples/portraits/figure.mjs';
import { comb, skinRGB, strands } from '../examples/portraits/finish.mjs';
import { bind, shape } from '../examples/zombies/body.js';
import { cut } from '../examples/zombies/builds.js';
import { frames, walk } from '../examples/zombies/walk.js';
import { glb } from '../lib/file/glb.js';
import { storePixels } from '../lib/surface/pixels.js';

const faces = [0, 9, 3];

// Export three of the road's body and gait variants. The crowd shader stores
// rotations in world space, so the GLB uses sibling joints in each figure.
export function ensemble(mesh, atlas, shades) {
  const src = shape(0);
  if (
    mesh.indices.length !== src.triangles.length ||
    mesh.indices.some((v, i) => src.triangles[i] !== v)
  )
    throw Error('Crowd topology changed');
  const g = comb(cut({ ...src, positions: mesh.positions.slice(), normals: mesh.normals.slice() }));
  const things = [],
    shapes = [],
    tracks = [];
  const times = Array.from({ length: frames + 1 }, (_, i) => (i * 1.45) / frames);
  for (let k = 0; k < 3; k++) {
    const poses = times.map((_, i) => walk((i / frames + k / 3) % 1, k));
    const dx = (k - 1) * 0.82,
      dz = k === 1 ? 0.26 : 0;
    const offset = (x, y, z) => [x + dx, y, z + dz];
    const parent = things.push({ name: 'root_' + k, parent: -1, matrix: new Matrix4().toArray() }) - 1;
    const bones = bind.map((v, j) => {
      const id = things.length;
      things.push({
        name: 'walker_' + k + '_' + j,
        parent,
        matrix: new Matrix4().makeTranslation(...offset(...v)).toArray(),
      });
      tracks.push({
        id,
        translations: poses.flatMap((p) => offset(...p[j].p.toArray())),
        rotations: poses.flatMap((p) => p[j].rotation.toArray()),
      });
      return id;
    });
    const face = faces[k];
    const shade = shades?.[face];
    const palette = [
      '88916d',
      ['644038', '3e5364', '84744a'][k],
      '423a34',
      '332420',
      shade?.hair ?? ['34281e', '503628', '241c19'][k],
      '99642c',
    ].map((c) => new Color('#' + c).toArray());
    if (shade)
      palette[0] = new Color(...skinRGB(shade.skin, false).map((n) => n / 255))
        .convertSRGBToLinear()
        .toArray();
    const tiles = {
      columns: 4,
      rows: 16,
      face: (7 - Math.floor(face / 4)) * 4 + (face % 4),
      coat: 44 + k,
      hair: 48,
      skin: 52 + k,
    };
    shapes.push(figure(g, bones, palette, k === 1, tiles, !!atlas));
    things.push({
      name: 'wayfarer_' + k,
      matrix: new Matrix4().makeTranslation(dx, 0, dz).toArray(),
      shape: k,
      surface: 0,
      parent: -1,
    });
  }
  return {
    things,
    shapes,
    moves: [],
    surfaces: [{ color: '#ffffff', rough: 0.86, ...(atlas ? { sheet: atlas } : {}) }],
    clips: [{ name: 'Advance', times, tracks, options: { repeats: true } }],
  };
}
export async function company(media, mesh) {
  const { default: sharp } = await import('sharp');
  const input = (name) => readFileSync(join(media, 'crowd/pictures', name + '.png'));
  const shades = JSON.parse(readFileSync(join(media, 'crowd/pictures/shades.json'), 'utf8'));
  const face = input('portraits');
  const cloth = input('tunics');
  const tile = await sharp(cloth)
    .extractChannel('red')
    .resize(896, 960, { fit: 'fill' })
    .linear(1.42)
    .png()
    .toBuffer();
  const hair = Buffer.alloc(224 * 240);
  for (let y = 0; y < 240; y++)
    for (let x = 0; x < 224; x++) {
      const linear = strands(x / 223, 1 - y / 239) / 2;
      hair[y * 224 + x] = Math.round(255 * (1.055 * linear ** (1 / 2.4) - 0.055));
    }
  const fibres = await sharp(hair, { raw: { width: 224, height: 240, channels: 1 } })
    .png()
    .toBuffer();
  // The scene packs individual skin detail into the blue channel. A standard
  // glTF base colour map needs the same factor in all three sRGB channels.
  const patches = await Promise.all(
    faces.map(async (id, k) => {
      const data = await sharp(cloth)
        .extract({ left: (id % 4) * 224, top: (3 - Math.floor(id / 4)) * 352, width: 224, height: 352 })
        .resize(224, 240, { fit: 'fill' })
        .extractChannel('blue')
        .raw()
        .toBuffer();
      for (let i = 0; i < data.length; i++)
        data[i] = Math.round(255 * (1.055 * (data[i] / 255) ** (1 / 2.4) - 0.055));
      return {
        input: await sharp(data, { raw: { width: 224, height: 240, channels: 1 } })
          .png()
          .toBuffer(),
        left: k * 224,
        top: 3120,
      };
    }),
  );
  const image = await sharp({ create: { width: 896, height: 3840, channels: 3, background: 'white' } })
    .composite([
      { input: face, left: 0, top: 0 },
      { input: tile, left: 0, top: 1920 },
      { input: fibres, left: 0, top: 2880 },
      ...patches,
    ])
    .removeAlpha()
    .raw()
    .toBuffer();
  const file = await glb(ensemble(mesh, { size: 896, height: 3840, rgb: storePixels(image) }, shades));
  const { issues } = await validateBytes(file);
  if (issues.numErrors + issues.numWarnings) throw Error(JSON.stringify(issues.messages.slice(0, 4)));
  return file;
}
