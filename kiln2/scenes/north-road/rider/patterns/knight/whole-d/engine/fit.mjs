// The gambeson is fitted with the left elbow bent and the hand on the hilt.
// Keep this fitting pose separate from the ten playback clips. Solving against
// the temporary empty belt lets the hanging sleeve settle over the hand.

import { readFileSync } from 'node:fs';
import { poses, stages } from './clothe.mjs';
import { bones } from './dress.mjs';

const pose = JSON.parse(readFileSync(new URL('../knight/fitting.json', import.meta.url)));
pose.turns = new Map(
  pose.turns.map(([index, name, q]) => {
    const bone = bones[index];
    if (!bone || bone.called !== name) throw Error('Fitting pose needs ' + name);
    return [bone, q];
  }),
);
poses[0].v = pose;
process.env.ONLY = 'coat';
await stages.stand();
process.exit(0);
