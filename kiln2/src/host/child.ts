import { createContext, Script } from 'node:vm';
import { type Job, prepare } from '../link/compile.js';
import { source } from './realm.js';

export function runJob(job: Job) {
  const compiled = prepare(job);
  if (compiled.issues.length) return JSON.stringify({ issues: compiled.issues });
  const context = createContext(Object.create(null), {
    codeGeneration: { strings: false, wasm: false },
    microtaskMode: 'afterEvaluate',
  });
  return new Script(source(job, compiled.script), { filename: 'asset.js' }).runInContext(context, {
    timeout: 10000,
  });
}
let buffer = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (part) => {
  buffer += part;
});
process.stdin.on('end', () => {
  const job: Job = JSON.parse(buffer);
  try {
    process.stdout.write(runJob(job));
  } catch (e) {
    const message = e instanceof Error ? e.message : 'The build stopped.';
    process.stdout.write(
      JSON.stringify({ issues: [{ file: job.entry, line: 1, code: 'host', message }] }),
    );
  }
});
