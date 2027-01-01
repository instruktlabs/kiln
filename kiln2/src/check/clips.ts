import { type AnimationClip, AnimationMixer, Mesh, Object3D, PropertyBinding } from 'three';
import { samples } from './motion.js';

// Read back the movements in the delivered file. A mixed clip checks what
// a player can render. A mechanical solver can drive scanMotion directly.
export function* clipFrames(
  root: Object3D,
  clips: AnimationClip[],
  draft: boolean,
  repeats = new Map<string, number>(),
) {
  const mixer = new AnimationMixer(root);
  const actions = clips.map((c) => mixer.clipAction(c));
  const affected = clips.map((c) => {
    const result = new Set<Object3D>();
    for (const track of c.tracks) {
      const { nodeName } = PropertyBinding.parseTrackName(track.name);
      const target = PropertyBinding.findNode(root, nodeName);
      if (!(target instanceof Object3D)) throw Error(`Missing target for ${track.name}`);
      target.traverse((o: Object3D) => {
        if (o instanceof Mesh) result.add(o);
      });
    }
    return result;
  });
  function apply(i: number, u: number) {
    const a = actions[i];
    a.reset().play();
    a.paused = true;
    a.time = u * clips[i].duration;
  }
  try {
    for (const [i, c] of clips.entries()) {
      if (!(c.duration > 0)) throw Error(`No time to measure in ${c.name}`);
      const keys = new Set<number>();
      for (const t of c.tracks) for (const time of t.times) keys.add(time / c.duration);
      for (const u of samples(
        draft,
        [...keys].sort((a, b) => a - b),
        repeats.get(c.name),
      )) {
        mixer.stopAllAction();
        apply(i, u);
        mixer.update(0);
        yield { clip: c.name, u };
      }
    }
    if (draft) return;
    const grid = [0, 0.25, 0.5, 0.75, 1];
    for (const [i, a] of clips.entries())
      for (let j = i + 1; j < clips.length; j++) {
        if (![...affected[i]].some((o) => affected[j].has(o))) continue;
        for (const x of grid)
          for (const u of grid) {
            mixer.stopAllAction();
            apply(i, x);
            apply(j, u);
            mixer.update(0);
            yield { clip: `${a.name} & ${clips[j].name} ${x}`, u };
          }
      }
  } finally {
    mixer.stopAllAction();
    mixer.uncacheRoot(root);
    root.updateMatrixWorld(true);
  }
}
