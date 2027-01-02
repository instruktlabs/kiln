import type { Job, View } from './types.js';

export type { Job, View };

import { inspectPicture } from '../picture/inspect.js';
import { buildArtifact } from './artifact.js';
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
