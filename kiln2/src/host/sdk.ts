import type { Job, View } from './types.js';

export type { Job, View };

import { inspectPicture } from '../picture/inspect.js';
import type { RecordData } from '../record/data.js';
import { buildArtifact } from './artifact.js';
import { checkRecord } from './checked.js';
import { save as revision } from './save.js';

export async function build(job: Job) {
  const { fileBytes: glb, report, record, preview } = await buildArtifact(job);
  return { glb, report, record, preview };
}
export async function look(glb: Uint8Array, view: View = {}, seconds = 0) {
  return (await inspectPicture(glb, seconds, 960, 540, view)).png;
}
export async function save(job: Job, folder = process.cwd()) {
  return revision(folder, job);
}

// For trusted native authoring programs which solve the skin before export.
// The sandbox still accepts only Job, never native modules or callbacks.
export async function buildRig(record: RecordData, entry: string) {
  if (!record.clips?.length) throw Error('Expected an animated rig.');
  for (const [id, t] of record.things.entries()) {
    if (!Number.isInteger(t.parent) || t.parent < -1 || t.parent >= id)
      throw Error('The parent must precede ' + t.name);
    if (t.matrix.length !== 16 || !t.matrix.every(Number.isFinite))
      throw Error('Invalid transform on ' + t.name);
    if (t.shape !== undefined && !record.shapes[t.shape]) throw Error('Unknown shape on ' + t.name);
  }
  for (const s of record.shapes) {
    const skin = s.skin;
    if (!skin) continue;
    if (
      skin.joints.length !== skin.weights.length ||
      skin.weights.length * 3 !== s.positions.length * 4 ||
      skin.bones.some((i) => !record.things[i]) ||
      skin.joints.some((i) => !Number.isInteger(i) || i < 0 || i >= skin.bones.length)
    )
      throw Error('Invalid rig binding.');
  }
  const { fileBytes: glb, report } = await checkRecord(record, { entry });
  return { glb, report };
}
