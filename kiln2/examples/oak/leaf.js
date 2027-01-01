import { mix, paint, sheet, smoothstep, spread } from 'kiln';

/** One oak leaf, face up. Its stalk starts at zero and it points along y. */
export function leaf({ long = 0.11, lobes = 4, fold = 22, curl = 35, hue = 0.5 } = {}) {
  /** @type {(share:number)=>number} */
  const inLobe = (share) => (share * lobes + 0.1) % 1; // 0.5 is the middle of a lobe, 0 the bay between two
  // The right edge, from stalk to tip: widest two thirds of the way up, round lobes swept forward, narrow bays.
  /** @type {import('kiln').Span[]} */
  const edge = spread(56, 0, 1).map((t) => {
    const broad = 0.31 * Math.sin(Math.PI * t ** 1.5) ** 0.7;
    const half = long * (0.008 + broad * (0.36 + 0.64 * Math.sin(Math.PI * inLobe(t)) ** 0.55));
    return [half, long * t + 0.5 * half * (1 - t)];
  });
  const green = paint((at) => {
    const side = Math.abs(at.across);
    const toVein = (Math.abs(inLobe(at.along / long) - 0.5) * long) / lobes;
    const rib = smoothstep(0.0016, 0.0005, side);
    const vein = Math.max(rib, 0.8 * smoothstep(0.0011, 0.0002, toVein) * smoothstep(0.04, 0.02, side));
    const blotch = at.noise([1 / 90, 1 / 90, 1 / 3]);
    const fine = at.noise([1 / 900, 1 / 900, 1 / 7]);
    const top = mix(mix('#435f22', '#7c8c35', hue), '#35501d', 0.6 * blotch);
    const body = mix(at.back ? mix(top, '#9aa67c', 0.55) : top, '#b3b56a', 0.55 * vein);
    return {
      color: mix(body, '#8c7a3a', 0.5 * smoothstep(0.004, 0.0005, at.edge) * blotch),
      rough: 0.72 + 0.15 * fine + (at.back ? 0.1 : 0),
      height: 0.0009 * smoothstep(0, 0.01, toVein) - 0.0006 * vein + 0.00012 * fine,
    };
  });
  return sheet(edge, green, { mirrored: true, fold, curl, ripple: 0.06 });
}
