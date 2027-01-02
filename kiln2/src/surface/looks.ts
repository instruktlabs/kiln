import { paint } from './paint.js';
export const looks = Object.freeze({
  steel: paint('#bac2cb', { metal: 1, rough: 0.3 }),
  iron: paint('#706f6b', { metal: 0.91, rough: 0.58 }),
  brass: paint('#dcad58', { metal: 1, rough: 0.38 }),
  oak: paint('#94623d', { rough: 0.67 }),
  leather: paint('#563728', { rough: 0.52 }),
  wool: paint('#735141', { rough: 0.91, fuzz: 0.42 }),
  linen: paint('#c7b391', { rough: 0.83, fuzz: 0.14 }),
  glass: paint('#c1e3ed', { rough: 0.08, seeThrough: 0.78 }),
});
