import { mix, paint, smoothstep } from 'kiln';

/** Old oak bark: long ridges that split and join, deep cracks between. One stretch of 1 m by 2 m repeats. */
export const bark = paint(
  (at) => {
    /** @type {(round:number,along:number)=>number} */
    const noise = (round, along) => at.noise([1 / round, 1 / along, 1 / round]);
    const [deep, side] = at.cracks(25, 2.8); // so many to the metre round the limb and along it
    const [fine] = at.cracks(48, 8, 1);
    const [across] = at.cracks(4, 19, 2 + side); // every ridge has breaks of its own
    const ridge = 1 - Math.exp(-((deep / 0.007) ** 1.4));
    const gap = smoothstep(0.005, 0.0005, across) * smoothstep(0.4, 0.6, noise(18, 12));
    const plate = ridge * (0.7 + 0.3 * smoothstep(0.0003, 0.006, fine)) * (1 - 0.45 * gap);
    const flake = noise(46, 15) * 6;
    const layer = (Math.floor(flake) + smoothstep(0.75, 1, flake % 1)) / 6;
    const [fibre, grit, age] = [noise(150, 12), noise(430, 330), noise(7, 4)];
    const pale = 0.7 * layer + 0.9 * age + 0.5 * fibre + 0.5 * grit - 0.88;
    const grey = mix('#7a6a58', '#b0a695', pale);
    const lichen = smoothstep(0.57, 0.61, noise(80, 75)) * smoothstep(0.52, 0.6, age) * ridge;
    return {
      color: mix(mix('#614f3e', grey, smoothstep(0.1, 0.75, plate)), '#b9beab', 0.5 * lichen),
      rough: 0.97 - 0.2 * plate * fibre,
      height: 0.022 * plate + 0.006 * layer * ridge + 0.003 * fibre + 0.0012 * grit,
    };
  },
  {
    every: [1, 2],
    tint: (at) => {
      const mossy = mix(
        '#ffffff',
        '#8fa060',
        0.7 * smoothstep(0.2, 0.9, at.up) * smoothstep(3, 1, at.y),
      );
      const damp = mix(mossy, '#5a5046', smoothstep(0.35, 0, at.y));
      return mix(damp, '#a8896a', smoothstep(0.06, 0.01, at.thick)); // twigs are browner
    },
  },
);

/** Bark of a twig: smooth, grey-brown, with pale dots. */
export const twig = paint((at) => {
  const dot = smoothstep(0.72, 0.8, at.noise([1 / 700, 1 / 500, 1 / 700]));
  const brown = mix('#5b4a38', '#77664f', at.noise([1 / 300, 1 / 60, 1 / 300]));
  return { color: mix(brown, '#a89a82', 0.7 * dot), rough: 0.8, height: 0.0003 * dot };
});

export const cup = paint((at) => {
  const scale = at.cells([1 / 420, 1 / 420, 1 / 420]);
  return { color: mix('#5e5238', '#9a8c66', scale), rough: 0.9, height: 0.0008 * scale };
});
export const nut = paint((at) => {
  const ripe = smoothstep(0, -0.028, at.y) + 0.3 * at.noise([1 / 800, 1 / 60, 1 / 800]);
  return { color: mix('#7d8a3c', '#a5793f', ripe), rough: 0.3 };
});
