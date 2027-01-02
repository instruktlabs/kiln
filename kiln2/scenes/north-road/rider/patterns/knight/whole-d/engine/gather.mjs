// `clasp: { r, look }` is a round clasp at both ends of the line, `cord: { r, look, sag }` what holds the two together over his chest.
// gather(along, { wide, long, flare, ... }, look): a cloth that is fastened along a line with more cloth than the line is long, and hangs from it: a cloak, a cape, a curtain.
import { spot, Thing } from './base.mjs';
export class Gather extends Thing {
  constructor(along, o, look) {
    super('gather');
    if (!(along?.length > 1))
      throw new Error('gather: needs the line it is fastened on first, two places or more');
    Object.assign(this, {
      along,
      o: {
        thick: 0.003,
        flare: 0.8,
        cell: 0.018,
        pleats: undefined,
        hem: 0.03,
        slip: 0.12,
        clasp: undefined,
        cord: undefined,
        ...o,
      },
      look,
    });
  }
}
export const gather = (along, o, look) => new Gather(along, o, look);
