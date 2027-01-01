export type Axis = 'x' | 'y' | 'z';
export type Triple = readonly [number, number, number];
export type Span = readonly [number, number];
export type Point = Triple | Place;
export type Direction = Triple | Axis | `+${Axis}` | `-${Axis}` | Place;
export type Radius = number | Span;
export type Sides = Record<Axis, Span>;
export interface Place {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly thick: number;
  move(by: Triple): Place;
  out(metres: number, degrees?: number): Place;
  go(direction: Direction, metres: number): Place;
  to(other: Point): number;
}
export type Station = number | { metres: number } | { x: number } | { y: number } | { z: number };
export interface Line {
  readonly start: Place;
  readonly end: Place;
  readonly long: number;
  along(where: Station, options?: { round?: number; lean?: number }): Place;
}
export interface Surface {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
  readonly front: number;
  readonly back: number;
  readonly inner: number;
  readonly outer: number;
  readonly mid: Place;
  readonly size: Place;
  surface(from: Point, toward: Direction): Place;
  gap(other: Thing): number;
}
export interface Where
  extends Partial<Record<Axis | 'left' | 'right' | 'top' | 'bottom' | 'front' | 'back', number>> {
  as?: string;
  turn?: Partial<Record<Axis, number>>;
  at?: Point;
  toward?: Direction;
  face?: Direction;
  on?: Point;
  against?: Point;
  with?: Bone | Thing;
  into?: Things;
  ground?: boolean;
  beside?: boolean;
  comesOff?: boolean;
}
export type Rotation = { turn?: number; lean?: number; tilt?: number };
export interface Key {
  late(seconds: number): Key;
  hits(): Key;
  passes(speed?: number | Triple): Key;
  flung(): Key;
}
export interface Move {
  to(value: number): Key;
  stays(): Key;
  hangs(swing: { beats: number; calms: number }): this;
  also(other: Thing, options: { on: Pivot; turns: Radius }): this;
}
type Pivot = Point | Line | Thing | readonly (Thing | Point | Line)[];
type Row = readonly [number, ...Key[]];
export interface Clip {
  repeats?: boolean;
  mirrored?: boolean | number;
  even?: boolean;
  travels?: Triple;
  marks?: Record<string, number | Span>;
  except?: Row[];
  tall?: number;
}
export type Things = Thing | readonly Thing[];
export interface Thing extends Surface {
  weighs(kg: number): this;
  to(at: Point, turn?: Rotation): Key;
  stays(): Key;
  paint(coat: (at: Sample, under: Look) => Look): this;
}
export interface Solid extends Thing {
  cut(...others: Solid[]): this;
  round(metres: number): this;
}
export type Fault =
  | 'inside'
  | 'near'
  | 'floats'
  | 'thin'
  | 'sunk'
  | 'loose'
  | 'crosses'
  | 'squeezed'
  | 'pokes'
  | 'stretched'
  | 'doubled'
  | 'coarse'
  | 'heavy'
  | 'slides'
  | 'reach';
export type Offers<T> = { [K in keyof T]: T[K] extends Triple ? Place : T[K] };
export interface Part extends Thing {
  add<T extends Thing>(piece: T, where?: Where): T;
  offer<T extends Record<string, unknown>>(
    places: T & { [K in keyof T]: K extends keyof Thing ? never : T[K] },
  ): this & Offers<T>;
  scale(n: number): this;
  use(budget: { seen?: number; close?: number; triangles?: number; megabytes?: number }): this;
  hinge(thing: Thing, options: { on: Pivot; toward?: Direction; opens: Radius }): Move;
  spin(thing: Thing, options: { on: Pivot; turns?: Radius }): Move;
  slide(thing: Thing, options: { toward: Direction; by: Radius }): Move;
  join(a: Thing, b: Thing, via: { on: Pivot } | { slides: Pivot }): this;
  drive(thing: Thing, options: { toward: Direction; by: Radius }): Move;
  clip(name: string, rows: readonly Row[], options?: Clip): this;
  shows(expressions: Record<string, Expression>): this;
  sway(wind: { top: number; boughs: number; leaves: number }): this;
  clear(a: Things, b: Things, metres: number): this;
  keepFree(volume: Thing, why: string, options?: { pose?: string }): this;
  meant(issue: Partial<Record<Fault, Things>>, reason: string): this;
}
export function part(): Part;
export function another<T extends Thing | Form>(thing: T): T;
export function mirrored<T extends Thing | Form>(thing: T, options?: { uneven?: number }): T;
export function around(count: number, thing: Thing, options?: { about: Axis }): Part;
export function scatter(
  things: Things,
  places: readonly Point[],
  options?: {
    size?: Radius;
    tilt?: Radius;
    tint?: string | number | readonly string[] | ((at: Sample) => string);
  },
): Part;
export type Ink = Paint | string;
export interface Paint {
  readonly finish: 'paint';
}
export interface Look {
  color: string;
  rough?: number;
  metal?: number;
  fuzz?: number;
  height?: number;
}
export interface Sample extends Place {
  readonly along: number;
  readonly round: number;
  readonly across: number;
  readonly share: number;
  readonly up: number;
  readonly open: number;
  readonly edge: number;
  readonly back: number;
  readonly deep: number;
  readonly seed: number;
  readonly seed2: number;
  from(target: Thing | Form | Path): number;
  noise(size: number | Triple): number;
  cells(size: number | Triple): number;
  cracks(round: number, along: number, layer?: number): Span;
}
export interface Finish {
  rough?: number;
  metal?: number;
  coat?: number;
  seeThrough?: number;
  fuzz?: number;
  glow?: number | string;
  grain?: number;
  worn?: number;
  dusty?: number;
  every?: Radius;
  tint?: string | number | ((at: Sample) => string);
}
export function paint(color: string | ((at: Sample) => Look), options?: Finish): Paint;
export function mix<T extends string | number>(
  a: T,
  b: T,
  share: number,
): T extends string ? string : number;
export function smoothstep(from: number, to: number, x: number): number;
export function random(seed: string | number): { (): number; (from: number, to: number): number };
export interface Path {
  readonly kind: 'path';
}
export function path(points: readonly Point[], options?: { closed?: boolean }): Path;
export function place(xyz: Point): Place;
export function aim(round: number, up?: number): Triple;
export function centred(width: number, middle?: number): Span;
export function spread(count: number, from: number, to: number): number[];
export function outermost(things: Things, from: Point, toward: Direction): Place;
export function box(bounds: Triple | Sides, material?: Ink): Solid;
export function bar(
  from: Point,
  to: Point,
  section: { width: Radius; depth: Radius; up?: Direction },
  material?: Ink,
): Solid & Line;
export function rod(
  from: Point,
  to: Point,
  radius: Radius,
  material?: Ink,
  options?: { sides?: number },
): Solid & Line;
export function ring(
  from: Point,
  to: Point,
  bounds: { inner: Radius; outer: Radius },
  material?: Ink,
  options?: { sides?: number },
): Solid & Line;
export function ball(at: Point, radius: number, material?: Ink): Solid;
export function turned(
  profile: readonly Span[],
  material?: Ink,
  options?: { rounding?: number; sides?: number },
): Solid & Line;
export function tube(
  places: readonly Point[],
  radius: Radius | Outline,
  material?: Ink,
  options?: { bend?: number },
): Solid & Line;
type Boundary = Outline | readonly Span[];
export function plate(
  line: Boundary,
  depth: Span,
  material?: Ink,
  options?: { holes?: Boundary[]; rounding?: number; axis?: Axis },
): Solid;
export function coil(
  a: Point | Thing,
  b: Point | Thing,
  options: { outer: number; wire: number; windings: number },
  material?: Ink,
): Solid & Line;
export function emboss(
  shape: Solid,
  blocks: readonly Boundary[],
  options: { high: number; rounding?: number; slope?: number },
): Solid;
type Coordinates = ArrayLike<number> | readonly Triple[];
export function mesh(
  data:
    | { positions: Coordinates; triangles: Coordinates; normals?: Coordinates }
    | { isBufferGeometry: true },
  material?: Ink,
  options?: { flat?: boolean },
): Solid;
export interface Form {
  readonly form: true;
  girth(where: Station): number;
}
export type Strand = Form & Line;
export function limb(from: Point, to: Point, start: Radius, end?: Radius): Strand;
export function egg(at: Point, radii: Triple): Form;
export function egg(bounds: Sides): Form;
export function strand(
  rows: readonly (readonly [Point, Radius])[],
  options?: { waver?: number; broken?: boolean },
): Strand;
export function sections(
  rows: readonly (readonly [Point, Triple])[],
  options?: { square?: number; ends?: string | boolean },
): Strand;
export function blend(soft: number, ...forms: (Form | readonly Form[])[]): Form;
export function grow(form: Form, by: number): Form;
export function without(form: Form, ...others: [...Form[], { soft: number }] | Form[]): Form;
export function without(surface: Loft, ...lines: (Outline | readonly Outline[])[]): Loft;
export function within(surface: Loft, line: Outline): Loft;
export function within(
  form: Form,
  limits: Partial<Sides> | Form | Outline,
  options?: { soft?: number },
): Form;
export function through(form: Form, places: readonly Point[]): Form;
export function relief(
  form: Form,
  rows: readonly (readonly [Bone, number, number, number, Radius])[],
): Form;
export function press(form: Form, path: Path | Point[], options: { wide: number; deep: number }): Form;
export function branch(
  strands: readonly Strand[],
  options: { fill: Form; apart?: number; deep?: number; seed?: number },
): Form & { tips: Place[] };
export function soft(
  form: Form,
  material: Ink,
  options?: { detail?: number; finer?: { near: Thing | Form | Point; reach: number; detail: number }[] },
): Thing;
export interface Outline {
  readonly kind: 'outline';
}
export interface Loft {
  surface(from: Point, toward: Direction): Place;
  at(share: number, degrees: number): Place;
  outline(points: readonly (Span | Triple)[], options?: { middle?: number }): Outline;
}
type Over = Things | Loft;
type Distance = number | ((at: { round: number; along: number }) => number);
export function wrap(
  over: Over,
  options: {
    along: readonly Point[];
    round?: Span;
    off?: Distance;
    thick?: number;
    rim?: number;
    loose?: number;
    corner?: number;
    wide?: number;
    closed?: boolean;
    tip?: number;
  },
  material: Ink,
): Thing & Line;
export function hull(over: Over, options: { along: Point[]; round?: Span; calm?: number }): Loft;
export function layer(
  form: Form,
  options: {
    open: Point[];
    off?: number;
    thick?: number;
    hem?: number;
    slit?: Point | number;
    lap?: number;
    full?: Triple[];
    belt?: [Point, Point];
    pose?: number;
    close?: boolean;
  },
  material: Ink,
): Thing;
export function gather(
  line: Point[],
  options: {
    long: number;
    wide: number;
    flare?: number;
    pleats?: number;
    over?: Things;
    by?: Bone;
    cord?: { radius: number; sag: number };
  },
  material: Ink,
): Thing;
export function sole(
  form: Form,
  options: { from: Point; to: Point; thick: number; arch?: number; rise?: number },
  material: Ink,
): Thing;
export function loft(profile: readonly Span[], options: { turned: true; fair?: number }): Loft;
export function loft(
  curves: readonly (readonly Point[])[],
  options?: { mirrored?: boolean; fair?: number; turned?: false },
): Loft;
export function outline(
  places: readonly (Point | Span)[],
  options?: { from?: Direction; bend?: number; gap?: number },
): Outline;
export function outline(thing: Thing, options: { y: number; off?: number }): Outline;
export function circle(
  at: Point | Span,
  radius: number,
  options?: { from?: Direction; gap?: number },
): Outline;
export function panel(
  surface: Loft,
  material: Ink,
  options?: {
    thick?: number;
    edge?: number;
    lip?: number;
    corner?: number;
    reflect?: number;
    off?: Distance;
    rim?: number;
    slides?: boolean | string;
  },
): Thing;
export function sheet(
  edge: readonly (Point | Span)[],
  material: Ink,
  options?: {
    mirrored?: boolean;
    fold?: number;
    cup?: number;
    curl?: number;
    ripple?: number;
    thick?: number;
  },
): Thing;
export function card(thing: Thing): Thing;
export interface Bone extends Line, Move {}
export function bone(from: Point, to: Point): Bone;
export function chain(
  from: Point,
  way: Direction,
  lengths: number[],
  options?: { curl?: number; toward?: Direction },
): Bone[];
export interface Expression {
  readonly kind: 'expression';
}
export interface Area {
  readonly kind: 'area';
}
export function hair(
  area: Area,
  colour: string,
  options: {
    long: number | ((where: Place) => number);
    apart?: number;
    wide?: number;
    lift?: number;
    comb?: Direction;
    curl?: number;
    gather?: Point;
    drawn?: boolean;
  },
): Thing;
export function pull(face: Thing, options: { go: Point[]; stay: Point[] }): Expression;
export function eye(options: { wide: number; iris: string; slit?: number }): Part;
