import { mesh, paint, part } from 'kiln';
import { shape } from './body.js';
export function zombie({ level = 0, height = 1.808 } = {}) {
  const dead = part();
  const { positions, triangles, normals } = shape(level);
  dead.add(mesh({ positions, triangles, normals }, paint('#967865', { rough: 0.9 })), {
    as: 'wayfarer',
  });
  return dead.scale(height / 1.808);
}
