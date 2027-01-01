import type { Job } from '../link/compile.js';
import { polarAngle } from './angle.js';
import { initSolid, kernel } from './packed.js';

// This function is serialized into each fresh realm. It must close over nothing.
function run(
  angle: typeof Math.atan2,
  draft: boolean,
  entry: string,
  budget: number,
  bind: (
    limits: Record<string, unknown>,
  ) => (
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
  const defaultBudget = budget === 5e6;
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
  Object.defineProperty(Math, 'atan2', { value: angle });
  Object.defineProperty(Math, 'random', {
    value: () => {
      throw Error('Use a seeded random function.');
    },
  });

  // A single native call can consume the heap without advancing the step
  // counter. Bound requests made by the author before invoking the native
  // constructor. Engine geometry and sheet storage have separate budgets.
  const limit = 4096 * 4096;
  const check = (n: number) => {
    if (n > limit)
      throw new RangeError('The requested length exceeds 16,777,216. Use a smaller array or string.');
  };
  const repeat = String.prototype.repeat;
  String.prototype.repeat = function (this: string, count: number) {
    const text = String(this),
      times = Number(count);
    check(text.length * Math.trunc(times));
    return repeat.call(text, times);
  };
  const limits: Record<string, unknown> = {};
  for (const ctor of [
    Array,
    Float32Array,
    Float64Array,
    Int8Array,
    Int16Array,
    Int32Array,
    Uint8Array,
    Uint16Array,
    Uint32Array,
  ]) {
    function size(args: unknown[]) {
      const n = args[0];
      if (args.length === 1 && typeof n === 'number') check(n);
    }
    const guarded = new Proxy(ctor, {
      construct(target, args, newTarget) {
        size(args);
        return Reflect.construct(target, args, newTarget);
      },
      apply(target, receiver, args) {
        size(args);
        return Reflect.apply(target, receiver, args);
      },
    });
    limits[ctor.name] = guarded;
  }
  const build = bind(limits);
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
    // Rasterizing a material calls the same bounded function for every texel.
    // Keep the program limit separate and preserve smaller caller-supplied caps.
    if (defaultBudget) budget = 32000000;
    const result = engine.finish(value, draft);
    if (budget < 0) return reject('The paint exceeded its step limit.');
    return stringify({ issues: [], value: result });
  } catch (error) {
    return reject(error instanceof Error ? error.message : String(error));
  }
}
export function source(job: Job, script: string, engine = kernel) {
  const steps = Number.isSafeInteger(job.steps) ? Math.max(1, Math.min(job.steps ?? 0, 5e6)) : 5e6;
  const setup = /\b(?:cut|round|soft)\b/.test(script)
    ? `(${initSolid})(${engine})`
    : `(${engine}).engine`;
  return `"use strict";Promise.resolve(${setup}).then(__engine=>(${run.toString()})(${polarAngle.toString()},${job.draft !== false},${JSON.stringify(job.entry)},${steps},({Array,Float32Array,Float64Array,Int8Array,Int16Array,Int32Array,Uint8Array,Uint16Array,Uint32Array})=>(${script}),__engine))`;
}
