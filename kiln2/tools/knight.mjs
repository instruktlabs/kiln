import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { model } from './road-art.mjs';

export function clocks(clips) {
  return Object.fromEntries(
    clips.map(({ name, times, options }) => {
      const duration = times.at(-1);
      if (times[0] !== 0 || !(duration > 0)) throw Error('Missing timing for ' + name);
      // The travelling root advances linearly in Kiln's mirrored clips.
      return [name, { seconds: [0, duration], marks: options.marks ?? {} }];
    }),
  );
}
export async function knight(dir, examples) {
  mkdirSync(dir, { recursive: true });
  const { fileBytes, record, report, preview } = await model('knight', 'knight', {}, examples);
  const path = join(dir, 'knight-full.glb'),
    clock = join(dir, 'clocks.json');
  writeFileSync(path, fileBytes);
  writeFileSync(clock, JSON.stringify(clocks(record.clips)));
  return { path, clock, report, preview };
}
