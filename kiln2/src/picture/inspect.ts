import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { picture, type View } from './cpu.js';
import { readSheet } from './png.js';

interface Request {
  seconds: number;
  width: number;
  height: number;
  view: View;
  detail?: { center: [number, number, number]; id: number; without?: 'height' | 'roughness' };
}

export type { Request };

export function render(bytes: Uint8Array, request: Request) {
  // Optional native modules, browser stand-ins and device loss stay out of the author process.
  const worker = fileURLToPath(new URL('../picture/gpu.js', import.meta.url));
  const p = spawnSync(process.execPath, [worker, JSON.stringify(request)], {
    input: bytes,
    windowsHide: true,
    timeout: 15000,
    maxBuffer: 32 * 1024 * 1024,
    env: {
      SystemRoot: process.env.SystemRoot,
      // Windows GPU drivers otherwise create a diagnostics directory in the asset folder.
      LOCALAPPDATA: process.env.LOCALAPPDATA,
      ProgramData: process.env.ProgramData,
      TEMP: process.env.TEMP,
      TMP: process.env.TMP,
      PATH: process.env.PATH,
    },
  });
  if (p.error) throw p.error;
  if (p.status !== 0) throw Error(p.stderr?.toString().trim().slice(-500) || 'No hardware preview.');
  return Uint8Array.from(p.stdout);
}
export async function inspectPicture(
  bytes: Uint8Array,
  seconds = 0,
  width = 960,
  height = 540,
  view: View = {},
  draw = render,
) {
  let reason: string;
  if (view.cut || view.squares || view.light === 'flat' || view.light === 'stripes')
    reason = 'CPU section and paint diagnostics';
  else if (process.env.KILN_RENDER === 'cpu' && draw === render) reason = 'CPU requested';
  else {
    try {
      const png = draw(bytes, { seconds, width, height, view });
      const image = readSheet(png.buffer);
      if (image.width !== width || image.height !== height) throw Error('Wrong image size.');
      return { png, renderer: 'WebGPU' as const };
    } catch (e) {
      reason = e instanceof Error ? e.message : String(e);
    }
  }
  return { png: await picture(bytes, seconds, width, height, view), renderer: 'CPU' as const, reason };
}
