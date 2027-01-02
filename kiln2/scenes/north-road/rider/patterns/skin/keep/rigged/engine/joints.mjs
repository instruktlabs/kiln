import { writeFileSync } from 'node:fs';
import { rigged } from './whole.mjs';

writeFileSync(
  'out/bare-joints.json',
  JSON.stringify(rigged.joints.map((j) => j.name.replaceAll(' ', '_'))),
);
