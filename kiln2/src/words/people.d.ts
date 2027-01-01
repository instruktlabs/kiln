import type {
  Area,
  Bone,
  Direction,
  Expression,
  Form,
  Key,
  Part,
  Place,
  Point,
  Rotation,
  Thing,
} from './index.js';

export { eye, hair, pull } from './index.js';

type Build = { age?: number; female?: boolean; build?: number };
type Pose = { turn?: number; heel?: number; toe?: number; knee?: Direction };
export interface Foot extends Bone {
  to(value: number): Key;
  to(p: Point, o?: Pose): Key;
  stays(o?: Pose): Key;
}
export interface Hand extends Bone {
  to(value: number): Key;
  to(
    p: Point,
    o?: {
      thumb?: Direction;
      fingers?: Direction;
      palm?: Direction;
      elbow?: Direction;
      with?: Thing | Bone;
    },
  ): Key;
  holds(thing: Thing): Key;
  letsGo(thing: Thing): Key;
  closes(grip: Thing): Key;
  fist: Key[];
}
export interface Arm {
  upper: Bone;
  fore: Bone;
  hand: Hand;
  elbow: Bone;
}
export interface Leg {
  thigh: Bone;
  shin: Bone;
  foot: Foot;
  knee: Bone;
}
interface Torso extends Bone {
  to(value: number): Key;
  to(p: Point, turn?: Rotation): Key;
  to(turn: Rotation): Key;
}
export interface Body extends Part {
  flesh: Thing;
  form: Form;
  leftArm: Arm;
  rightArm: Arm;
  leftLeg: Leg;
  rightLeg: Leg;
  hips: Torso;
  chest: Torso;
  neck: Torso;
  stands(p?: Point, options?: { turn?: number }): Key[];
}
export function body(options?: Build): Body;
export function arm(options?: Build): Arm;
export function hand(options?: Build): Hand;
export function foot(options?: Build): Foot;
type Nose = {
  long?: number;
  wide?: number;
  out?: number;
  hump?: number;
  bridge?: number;
  tip?: number;
  up?: number;
  wing?: number;
};
export interface Head extends Part {
  brows: Area;
  lashes: Area;
  beard: Area;
  scalp: Area;
  looks: { blink: Expression; smile: Expression; stern: Expression };
  chin: Place;
  forehead: Place;
  nape: Place;
}
export function head(
  options?: Build & { weather?: number; tone?: string; iris?: string; nose?: Nose },
): Head;
type Gait = { speed?: number; quiet?: Arm; tall?: number };
export function walk(person: Body, options?: Gait): void;
export function run(person: Body, options?: Gait): void;
export function idle(person: Body, options?: Gait): void;
