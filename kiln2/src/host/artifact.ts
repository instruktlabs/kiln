import { inspectPicture } from '../picture/inspect.js';
import { checked } from './checked.js';
import { execute } from './node.js';
import type { Job } from './types.js';
export async function buildArtifact(job: Job) {
  const { fileBytes, record, report } = await checked(job, execute);
  const { png: preview, renderer, reason } = await inspectPicture(fileBytes);
  return { fileBytes, record, report: { ...report, renderer, reason }, preview };
}
