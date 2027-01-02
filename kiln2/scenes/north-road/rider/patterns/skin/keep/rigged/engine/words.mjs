// Everything a program may import from 'kiln'. Only what one arm needs; the rest of the knight needs more.
export { bone, chain, part, place } from './base.mjs';
export { blend, egg, limb, loft, strand } from './forms.mjs';
export { mirror } from './mirror.mjs';
export { mix, paint, step } from './paint.mjs';
export { soft } from './skin.mjs';
export { wrap } from './wrap.mjs';

const later = (word) => () => {
  throw new Error(`${word}: this small engine only builds the arm, so it does not know this word yet`);
};
const names = ['ball', 'bar', 'box', 'grow', 'rod', 'spread', 'within'];
export const [ball, bar, box, grow, rod, spread, within] = names.map(later);
