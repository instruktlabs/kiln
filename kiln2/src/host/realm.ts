import type { Job } from '../link/compile.js';
import { initSolid, kernel } from './packed.js';

// This function is serialized into each fresh realm. It must close over nothing.
function run(
  draft: boolean,
  entry: string,
  budget: number,
  build: (
    modules: Record<string, unknown>,
    step: (file: string, line: number) => void,
    label: (name: string, v: unknown) => unknown,
  ) => unknown,
  engine: {
    mark: (file: string, line: number) => void;
    label: (name: string, v: unknown) => unknown;
    packages: Record<string, unknown>;
    finish: (value: unknown, draft: boolean) => unknown;
  },
) {
  let file = entry,
    line = 1;
  const step = (next: string, at: number) => {
    engine.mark(next, at);
    file = next;
    line = at;
    if (--budget < 0)
      throw new RangeError('The program ran out of steps. Check the loop or recursion here.');
  };
  const stringify = JSON.stringify;
  const reject = (message: string) => stringify({ issues: [{ file, line, code: 'run', message }] });
  const unavailable = () => {
    throw new TypeError('Dynamic code from a constructor is unavailable.');
  };
  for (const ctor of [
    Function,
    Object.getPrototypeOf(function* () {}).constructor,
    Object.getPrototypeOf(async () => {}).constructor,
    Object.getPrototypeOf(async function* () {}).constructor,
  ]) {
    Object.defineProperty(ctor.prototype, 'constructor', {
      value: unavailable,
      writable: false,
      configurable: false,
    });
  }
  Object.defineProperty(Math, 'random', {
    value: () => {
      throw Error('Use a seeded random function.');
    },
  });
  for (const target of [
    Array,
    Object,
    Function,
    Map,
    Set,
    Number,
    String,
    Boolean,
    Error,
    TypeError,
    RangeError,
    RegExp,
    Float32Array,
    Float64Array,
    Uint8Array,
    Uint16Array,
    Uint32Array,
    Int8Array,
    Int16Array,
    Int32Array,
  ]) {
    Object.freeze(target.prototype);
    Object.freeze(target);
  }
  Object.freeze(JSON);
  Object.freeze(Math);
  try {
    const value = build(engine.packages, step, engine.label);
    if (budget < 0) return reject('The program exceeded its step limit.');
    if (value === undefined) return reject('Return a part from this function.');
    return stringify({ issues: [], value: engine.finish(value, draft) });
  } catch (error) {
    return reject(error instanceof Error ? error.message : String(error));
  }
}
export function source(job: Job, script: string, engine = kernel) {
  const steps = Number.isSafeInteger(job.steps) ? Math.max(1, Math.min(job.steps ?? 0, 5e6)) : 5e6;
  const setup = /\b(?:cut|round|soft)\b/.test(script)
    ? `(${initSolid})(${engine})`
    : `(${engine}).engine`;
  return `"use strict";Promise.resolve(${setup}).then(__engine=>(${run.toString()})(${job.draft !== false},${JSON.stringify(job.entry)},${steps},(${script}),__engine))`;
}
