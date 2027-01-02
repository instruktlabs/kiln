// Everything a program may import from 'kiln'.
export { bone, chain, part, place } from './base.mjs';
export { blend, egg, grow, limb, loft, strand, within } from './forms.mjs';
/** In a row of a clip: from here on that hand carries the thing, as it lies in it now. */
export const held = (thing, hand) => ({ held: thing, by: hand });
/** In a row of a clip: from there on the thing lies again in what it was taken from. */
export const putBack = (thing) => ({ held: thing, by: undefined });
export { cover } from './cover.mjs';
export { drawn, rivet, strap, tube, turned } from './fittings.mjs';
export { gather } from './gather.mjs';
export { layer } from './layer.mjs';
export { mirror } from './mirror.mjs';
export { mix, paint, step } from './paint.mjs';
export { soft } from './skin.mjs';
export { sole } from './sole.mjs';
export { ball, bar, box, rod, spread } from './solids.mjs';
export { hull, panel } from './steel.mjs';
export { wrap } from './wrap.mjs';
