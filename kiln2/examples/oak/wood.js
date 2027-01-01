import { aim, place, random, spread, strand } from 'kiln';

/** Half the thickness of an oak at chest height. */
/** @type {(age:number)=>number} */
const girth = (age) => 0.12 + 0.0018 * age;

/** A short, heavy trunk that spreads where it meets the ground. */
/** @param {{age:number,lean:number,tall?:number}} options */
export function trunk({ age, lean, tall = 3.3 }) {
  const thick = girth(age);
  const foot = place([0, 0, 0]);
  const knee = foot.go(aim(90, 90 - lean), 0.5);
  const chest = foot.go(aim(90, 90 - lean), 1.3);
  const top = chest.go(aim(60, 90 - lean * 1.6), tall - 1.3);
  return strand(
    [
      [foot, thick * 1.3],
      [knee, thick * 1.06],
      [chest, thick],
      [top, thick * 0.86],
    ],
    { waver: 0.04 },
  );
}

/** A main limb. It leaves steeply, its own weight bends it outward, and its end turns up to the light. */
/** @param {import('kiln').Place} from @param {{way:number,rise:number,long:number,thick:number}} shape */
export function bough(from, { way, rise, long, thick }) {
  const elbow = from.go(aim(way, rise + 16), long * 0.38);
  const wrist = elbow.go(aim(way + 12, rise - 8), long * 0.36);
  const end = wrist.go(aim(way - 10, rise + 14), long * 0.26);
  /** @type {[import('kiln').Place,number][]} */
  const places = [
    [from, thick],
    [elbow, thick * 0.72],
    [wrist, thick * 0.5],
    [end, thick * 0.26],
  ];
  return strand(places, { waver: 0.07 });
}

/** What a storm left of a limb. */
/** @param {import('kiln').Place} from @param {{way:number,rise:number,long:number,thick:number}} shape */
export const stub = (from, { way, rise, long, thick }) =>
  strand(
    [
      [from, thick],
      [from.go(aim(way, rise), long), thick * 0.82],
    ],
    { broken: true },
  );

/** Roots: each leaves the trunk at knee height, runs down and out over the ground, and goes under. */
/** @param {import('kiln').Line} trunk */
export function roots(trunk, { count = 5, reach = 1.7 } = {}) {
  const some = random(11);
  const foot = trunk.start;
  const thick = trunk.along(0.2).thick * 0.42; // five of them fill the foot of the trunk and no two meet
  return spread(count, 0, 360 - 360 / count).map((round) => {
    const way = round + some(-9, 9);
    const far = reach * some(0.75, 1.2);
    return strand([
      [trunk.along(0.2), thick],
      [foot.go(aim(way), thick * 3.3).move([0, 0.14, 0]), thick * 0.9],
      [foot.go(aim(way + some(-12, 12)), far * 0.72).move([0, -0.01, 0]), thick * 0.5],
      [foot.go(aim(way + some(-25, 25)), far).move([0, -0.22, 0]), thick * 0.25],
    ]);
  });
}
