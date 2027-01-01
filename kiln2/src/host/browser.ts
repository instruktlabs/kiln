import { picture } from '../picture/cpu.js';
import { checked } from './checked.js';
import { execute } from './page.js';
import type { Job, View } from './types.js';

export type { Job, View };
export async function build(job: Job) {
  const { fileBytes: glb, report } = await checked(job, execute);
  return { glb, report };
}
export function look(glb: Uint8Array, view: View = {}, seconds = 0) {
  return picture(glb, seconds, 960, 540, view);
}
