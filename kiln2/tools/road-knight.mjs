import { spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { addMissingTangents } from './rider-tangents.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const face = 'nose/final',
  thin = 'light/finalhead',
  sculpt = 'skin/keep/sculpt',
  bind = 'skin/keep/rigged',
  actor = 'knight/whole-d';
// Each process releases its mesh, solver and atlas memory before the next pass.
export const authorStages = [
  [face, ['generate.mjs']],
  [thin, ['head-unseen.mjs', '96', '6'], { TO: 'tmp/lines.bin' }],
  [
    thin,
    'light.mjs tmp/knight3.glb out/head-light.glb skin=30000 helmet=20000 collar=6000 beard=strands:1:2:1.11 brows=strands:1:2:1.04 eye_right_ball=900 eye_left_ball=900 eye_right_window=300 eye_left_window=300 tears_right=200 tears_left=200 unseen=tmp/lines.bin'.split(
      ' ',
    ),
  ],
  [sculpt, ['engine/run-whole.mjs', 'skin']],
  [bind, ['engine/run-whole.mjs', 'weights', 'shapes', 'flat', 'bake']],
  [bind, ['engine/joints.mjs']],
  [actor, ['engine/run.mjs', 'cut', 'stand', 'lay'], { FIRST: '1' }],
  [actor, ['engine/fit.mjs']],
  [actor, ['engine/run.mjs', 'lay', 'sheet']],
  [actor, ['engine/run.mjs', 'move', 'press', 'cloak']],
  [actor, ['engine/run.mjs', 'bake']],
  [actor, ['engine/native.mjs']],
];
function build(dir, folder, args, env) {
  const out = join(dir, 'tailor'),
    cwd = join(out, folder);
  if (folder === face) {
    cpSync(join(root, 'scenes/north-road/rider/patterns'), out, {
      recursive: true,
      errorOnExist: true,
      force: false,
    });
    cpSync(join(out, bind), join(out, sculpt), { recursive: true, force: false });
  }
  mkdirSync(join(cwd, 'out'), { recursive: true });
  const transfer = (from, name) => copyFileSync(join(out, from, 'out', name), join(cwd, 'out', name));
  if (args[0] === 'head-unseen.mjs') {
    mkdirSync(join(cwd, 'tmp'));
    copyFileSync(join(out, face, 'out/knight.glb'), join(cwd, 'tmp/knight3.glb'));
  }
  if (args[1] === 'weights') for (const f of ['bare-half.bin', 'bare-mesh.bin']) transfer(sculpt, f);
  if (args[1] === 'cut') {
    for (const name of ['half', 'mesh', 'weights', 'pieces', 'shapes', 'maps'])
      transfer(bind, 'bare-' + name + '.bin');
    transfer(bind, 'bare-joints.json');
  }
  const options = { ...process.env, ...env };
  delete options.ONLY;
  const result = spawnSync(process.execPath, ['--max-old-space-size=4608', ...args], {
    cwd,
    windowsHide: true,
    stdio: 'inherit',
    env: options,
  });
  if (result.error || result.status !== 0)
    throw result.error || Error('Knight failed at ' + args.join(' '));
  if (args[0] === 'engine/native.mjs') {
    const report = JSON.parse(readFileSync(join(cwd, 'out/rig-report.json')));
    if (!report.file || report.fit.faults.length) throw Error('Invalid rider fit');
    writeFileSync(
      join(dir, 'knight-full.glb'),
      addMissingTangents(readFileSync(join(cwd, 'out/knight-native.glb'))),
    );
    copyFileSync(join(cwd, 'out/clocks.json'), join(dir, 'clocks.json'));
  }
}
export async function roadKnight(dir, run = (...args) => build(dir, ...args)) {
  for (const [folder, args, settings] of authorStages)
    await run(folder, args, {
      KILN_SDK: join(root, 'dist/host/sdk.js'),
      SIZE: '2048',
      SHEET: '2048',
      FIRST: '',
      SHOW: folder === sculpt || folder === bind ? 'bare' : 'knight',
      KEEP: '',
      QUIET: '1',
      ...settings,
    });
  return { clock: join(dir, 'clocks.json'), path: join(dir, 'knight-full.glb') };
}
