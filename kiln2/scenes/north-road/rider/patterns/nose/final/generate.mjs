import { mkdirSync, writeFileSync } from 'node:fs';
import { valid, write } from '../../look/glb.mjs';
import { build, scene } from './build.mjs';

mkdirSync('cache', { recursive: true });
const person = {
  age: 46,
  weather: 0.7,
  scar: [
    [-35, 34],
    [-37.5, 24],
    [-40, 15],
  ],
};
const root = scene(build({ person, size: 2048, edge: 3.4, least: 0.55, rounds: 1, armour: true }), {
  noHair: 'hair',
});
const bytes = await write(root);
const report = await valid(bytes);
if (report.errors) throw Error(JSON.stringify(report));
writeFileSync('out/knight.glb', bytes);
process.exit(0);
