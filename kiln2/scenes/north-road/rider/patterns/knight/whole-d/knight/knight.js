import { mirror, part } from '../engine/words.mjs';
import { belt } from './belt.js';
import { body } from './body.js';
import { cut, onGuard, run, runArmed, sheathe, slash, stand, toArms, walk, walkArmed } from './clips.js';
import { cloak, clothes, PAD } from './clothes.js';
import { head } from './head.js';
import { plates, vambrace } from './plates.js';

/** The knight, from the inside out: the man, his clothes, his steel, belt and sword, his cloak, and his head from its own file. */
export function show() {
  const knight = part();
  const man = knight.add(body());
  const under = knight.add(clothes(man));
  const armour = knight.add(plates(man));
  knight.add(mirror(knight.add(vambrace(man.left))));
  const girdle = knight.add(belt(man));
  const mantle = knight.add(cloak(man));
  const { sword, tilt, swing } = girdle;
  return Object.assign(knight.offer({ man, under, armour, mantle, sword, tilt, swing }), {
    head,
    neckCut: head.cut,
    pad: PAD,
    hinges: [tilt, swing],
    clips: [stand, toArms, walk, run, onGuard, walkArmed, runArmed, cut, slash, sheathe],
  });
}
