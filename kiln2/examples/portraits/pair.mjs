// Run with Node in a project that has @instruktlabs/kiln installed.
import { writeFileSync } from 'node:fs';
import { buildRig } from '@instruktlabs/kiln';
import { pair } from './model.mjs';

const { glb } = await buildRig(pair(), 'model.mjs');
writeFileSync('pair.glb', glb, { flag: 'wx' });
console.log('Saved pair.glb');
