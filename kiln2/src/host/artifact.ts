import { validateBytes } from 'gltf-validator';
import { inspectFit } from '../check/fit.js';
import { fingerprint, glb } from '../file/glb.js';
import type { Job } from '../link/compile.js';
import { inspectPicture } from '../picture/inspect.js';
import type { RecordData } from '../record/data.js';
import { execute } from './node.js';

export async function buildArtifact(job: Job) {
  const { issues, value } = await execute(job, job.draft ? 15000 : 90000);
  if (issues.length)
    throw Error(issues.map((i) => [i.file, i.line].join(':') + ' ' + i.message).join('\n'));
  const record = value as RecordData;
  if (!record?.shapes?.length || !record.things.length)
    throw Error('Return a part with at least one shape.');
  const fit = inspectFit(record);
  const fileBytes = await glb(record);
  const validation = await validateBytes(fileBytes, {
    maxIssues: 20,
    externalResourceFunction: async () => {
      throw Error('External asset in a self-contained model.');
    },
  });
  if (validation.issues.numErrors || validation.issues.numWarnings)
    throw Error(validation.issues.messages.map((m) => m.message).join('\n'));
  const { png: preview, renderer, reason } = await inspectPicture(fileBytes);
  const report = {
    entry: job.entry,
    renderer,
    reason,
    draft: record.draft,
    file: await fingerprint(fileBytes),
    sizes: job.sizes ?? {},
    bytes: fileBytes.length,
    shapes: record.shapes.length,
    issues: validation.issues,
    fit,
  };
  return { fileBytes, record, report, preview };
}
