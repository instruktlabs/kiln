import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import type { Job, Result } from '../link/compile.js';

const path = (file: string) => fileURLToPath(new URL(file, import.meta.url));
export const flags = [
  '--permission',
  '--disallow-code-generation-from-strings',
  '--max-old-space-size=256',
  '--no-addons',
  '--disable-proto=throw',
  ...['../', '../../node_modules/acorn/', '../../node_modules/acorn-walk/', '../../package.json'].map(
    (file) => `--allow-fs-read=${path(file)}`,
  ),
];

export function execute(job: Job, timeout = 15000): Promise<Result> {
  const failed = (message: string) => ({
    issues: [{ file: job.entry, line: 1, code: 'host', message }],
  });
  const input = JSON.stringify(job);
  if (Buffer.byteLength(input) > 8 * 1024 * 1024)
    return Promise.resolve(failed('The asset source exceeds 8 MiB.'));
  return new Promise((done) => {
    const child = spawn(process.execPath, [...flags, path('child.js')], {
      windowsHide: true,
      env: { SystemRoot: process.env.SystemRoot },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let reason = '',
      err = '',
      bytes = 0;
    const chunks: Buffer[] = [];
    function stop(message: string) {
      reason = message;
      child.kill();
    }
    const timer = setTimeout(
      () => stop('Build exceeded its deadline. Check for a loop or very fine detail.'),
      timeout,
    );
    child.on('error', (error) => {
      reason = error.message;
    });
    child.stdin.on('error', () => {});
    child.stdout.on('data', (chunk: Buffer) => {
      bytes += chunk.length;
      if (bytes > 128 * 1024 * 1024)
        stop('The record exceeds 128 MiB. Reduce the detail or split this asset.');
      else chunks.push(chunk);
    });
    child.stderr.on('data', (chunk) => {
      if (err.length < 2048) err += chunk.toString();
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (reason) return done(failed(reason));
      if (code !== 0)
        return done(
          failed(
            /heap|allocation/i.test(err)
              ? 'The build ran out of memory. Reduce the detail.'
              : err.slice(0, 400) || 'The build process stopped.',
          ),
        );
      try {
        done(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        done(failed('The child returned an incomplete record.'));
      }
    });
    child.stdin.end(input);
  });
}
