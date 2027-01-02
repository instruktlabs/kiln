import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { validateBytes } from 'gltf-validator';
import { Color, Matrix4 } from 'three';
import { bind, shape } from '../examples/zombies/body.js';
import { cut } from '../examples/zombies/builds.js';
import { frames, walk } from '../examples/zombies/walk.js';
import { glb } from '../lib/file/glb.js';
import { storePixels } from '../lib/surface/pixels.js';

// Export three of the road's body and gait variants. The crowd shader stores
// rotations in world space, so the GLB uses sibling joints in each figure.
export function ensemble(mesh, atlas) {
  const src = shape(0);
  if (
    mesh.indices.length !== src.triangles.length ||
    mesh.indices.some((v, i) => src.triangles[i] !== v)
  )
    throw Error('Crowd topology changed');
  const g = cut({ ...src, positions: mesh.positions.slice() });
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
    const palette = [
      '88916d',
      ['644038', '3e5364', '84744a'][k],
      '423a34',
      '332420',
      ['34281e', '503628', '241c19'][k],
      '99642c',
    ].map((c) => new Color('#' + c).toArray());
    const colors = [],
      uv = [],
      joints = [],
      weights = [],
      positions = [];
    const face = [0, 9, 3][k];
    for (let i = 0; i < mesh.positions.length / 3; i++) {
      const [a, b, w] = g.weights.slice(i * 4, i * 4 + 3);
      const [u, v, z, dye] = g.ink.slice(i * 4, i * 4 + 4);
      for (let j = 3 * i; j < 3 * i + 3; j++)
        positions.push(g.positions[j] + (k === 1 ? g.build[j] : 0) + (k === 1 ? 0.86 : 0.2) * g.cut[j]);
      if (w <= 0 || a === b || w >= 1) {
        joints.push(w >= 1 ? b : a, 0, 0, 0);
        weights.push(1, 0, 0, 0);
      } else {
        joints.push(a, b, 0, 0);
        weights.push(1 - w, w, 0, 0);
      }
      const portrait = z > 0.01 || (a === 3 && dye === 0),
        coat = z < -0.01 || dye === 1;
      colors.push(...(atlas && portrait ? [1, 1, 1] : (palette[Math.round(dye)] ?? palette[0])));
      const slot = portrait ? face : k;
      const clamp = (n) => Math.min(0.985, Math.max(0.015, n));
      uv.push(
        portrait || coat ? ((slot % 4) + clamp(u)) / 4 : 0.5,
        portrait ? (Math.floor(slot / 4) + clamp(v)) / 16 : coat ? (8 + clamp(v)) / 16 : 0.99,
      );
    }
    shapes.push({
      positions,
      normals: mesh.normals,
      indices: mesh.indices,
      colors,
      ...(atlas ? { uv } : {}),
      skin: { bones, joints, weights },
    });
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
  const face = await sharp(input('portraits')).flatten({ background: '#849177' }).png().toBuffer();
  const tile = await sharp(input('tunics')).resize(896, 960).removeAlpha().linear(1.42).png().toBuffer();
  const image = await sharp({ create: { width: 896, height: 3840, channels: 3, background: 'white' } })
    .composite([
      { input: face, left: 0, top: 0 },
      { input: tile, left: 0, top: 1920 },
    ])
    .removeAlpha()
    .raw()
    .toBuffer();
  const file = await glb(ensemble(mesh, { size: 896, height: 3840, rgb: storePixels(image) }));
  const { issues } = await validateBytes(file);
  if (issues.numErrors + issues.numWarnings) throw Error(JSON.stringify(issues.messages.slice(0, 4)));
  return file;
}
