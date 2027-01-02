import FastNoiseLite from 'fastnoise-lite';
import { createNoise2D, createNoise3D, createNoise4D } from 'simplex-noise';
import { acceleratedRaycast, MeshBVH } from 'three-mesh-bvh';
import { branch } from '../forms/branch.js';
import { spreadCards } from '../forms/cards.js';
import { cover, dir, Place, vec, type Wrap } from '../forms/cover.js';
import { blend, egg, type Field, grow, limb, strand, without } from '../forms/field.js';
import { path, press, ridges, sections, through } from '../forms/sculpt.js';
import { sheetMesh } from '../forms/sheet.js';
import { timber } from '../forms/wood.js';
import { Key, keyClip, type Options, type Rows, type Turn } from '../moves/keys.js';
import { poseClip } from '../moves/pose.js';
import { need } from '../need.js';
import { anatomy, type Segment } from '../people/anatomy.js';
import { type Drape, drape, garment } from '../people/cloth.js';
import {
  eyeLevel,
  type Profile as FaceProfile,
  features,
  groom,
  type Patch,
} from '../people/features.js';
import { bind, surface as skinBody } from '../people/surface.js';
import { relief } from '../shapes/emboss.js';
import { Loft, loft, pressed, region } from '../shapes/loft.js';
import { ownMesh, random } from '../shapes/mesh.js';
import {
  circle,
  fillet,
  type Outline,
  outline,
  route,
  type Section,
  type Station,
  spring,
  sweep,
  widths,
} from '../shapes/path.js';
import { cut, round, skin } from '../shapes/solid.js';
import { mix, smoothstep } from '../surface/grain.js';
import { looks } from '../surface/looks.js';
import { neighbours } from '../surface/open.js';
import { type Coat, finishSurface, layer, namePaint, paint } from '../surface/paint.js';
import * as available from './three.js';

export { install } from '../shapes/solid.js';

import {
  Box3,
  BoxGeometry,
  BufferGeometry,
  CylinderGeometry,
  DoubleSide,
  Euler,
  ExtrudeGeometry,
  Float32BufferAttribute,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Path,
  Shape as Profile,
  Raycaster,
  SphereGeometry,
  Vector2,
  Vector3,
} from 'three';
import type { Finish, Pair, RecordData, Shape, V } from './data.js';

type P = V | Vector3;
type Ink = Finish | string;
type Bounds = { x: Pair; y: Pair; z: Pair };
type Where = {
  with?: Piece;
  as?: string;
  ground?: boolean;
  turn?: Partial<Record<'x' | 'y' | 'z', number>>;
  at?: P;
  toward?: P | string;
  face?: P | string;
  on?: Place;
  against?: Place;
  into?: Piece | Piece[];
} & Partial<Record<'left' | 'right' | 'top' | 'bottom' | 'front' | 'back' | 'x' | 'y' | 'z', number>>;
const at = vec;
// Remove residuals from rotations at the record boundary, retaining picometre precision.
const component = (x: number) => Math.round(x * 1e12) / 1e12;
const xyz = (p: Vector3): V => [component(p.x), component(p.y), component(p.z)];
const rad = Math.PI / 180;
const centred = (width: number, middle = 0) => [middle - width / 2, middle + width / 2] as Pair;
const spread = (count: number, from: number, to: number) =>
  Array.from({ length: count }, (_, i) =>
    count === 1 ? (from + to) / 2 : from + ((to - from) * i) / (count - 1),
  );
function positive(n: number) {
  if (!Number.isFinite(n) || n <= 0) throw Error('A dimension must be positive and finite.');
  return n;
}
let source = { file: '', line: 1 };
const created = new Set<Piece>();
const anchors = new WeakMap<Vector3, Piece>();
// A side used for a dimension alone is not a join. Keep the measured
// owner only if the new box actually lands on its face at placement.
const sides = new Map<Piece, number>();
function side(piece: Piece, axis: number, high: boolean) {
  sides.set(piece, (sides.get(piece) ?? 0) | (1 << (2 * axis + Number(high))));
  const bounds = piece.bounds;
  return (high ? bounds.max : bounds.min).getComponent(axis);
}
const surfaces = new WeakMap<object, Piece[]>();
function support(p: unknown) {
  if (p instanceof Place) return surfaces.get(p.face) ?? [];
  if (typeof p === 'object' && p !== null) return surfaces.get(p) ?? [];
  return [];
}
function traced<A extends unknown[], B extends Field>(build: (...args: A) => B) {
  return (...args: A) => {
    const form = build(...args);
    const on = new Set<Piece>();
    for (const a of args.flat(3)) for (const owner of support(a)) on.add(owner);
    if (on.size) surfaces.set(form, [...on]);
    return form;
  };
}
function range(value: Section): Pair {
  const result: Pair = typeof value === 'number' ? [0, value] : [value[0], value[1]];
  if (!result.every(Number.isFinite) || result[0] === result[1])
    throw Error('Choose two different finite endpoints.');
  return result;
}
type Pin = { piece: Piece; axis: Line; turns: Pair };
class Control {
  alsoTurns: Pin[] = [];
  constructor(
    readonly piece: Piece,
    readonly toward: Vector3,
    readonly by: Pair,
  ) {}
  also(piece: Piece, { on, turns }: { on: Line; turns: Section }) {
    if (!(on instanceof Line)) throw Error('Give the coupled turn a line for its axis.');
    this.alsoTurns.push({ piece, axis: on, turns: range(turns) });
    return this;
  }
}
type Expression = { kind: 'expression'; piece: Piece; offset: number[] };
class Piece {
  axis?: Vector3;
  rig?: Record<string, Piece>;
  holds(item: Piece) {
    return this.to(0).contact('holds', item);
  }
  letsGo(item: Piece) {
    return this.to(0).contact('letsGo', item);
  }
  closes(item: Piece) {
    return this.to(0).contact('closes', item);
  }
  expressions?: Record<string, number[]>;
  shows(expressions: Record<string, Expression>) {
    for (const [name, expression] of Object.entries(expressions)) {
      if (expression.kind !== 'expression' || !name) throw Error('Choose a name and expression.');
      const { piece, offset } = expression;
      piece.expressions ??= Object.create(null) as Record<string, number[]>;
      piece.expressions[name] = offset;
    }
    return this;
  }
  follows?: Piece;
  binding?: { bones: Bone[]; joints: number[]; weights: number[] };
  keys: { name: string; rows: Rows<Piece>; options: Options }[] = [];
  to(value: P | number | Turn, turn: Turn = {}) {
    return new Key<Piece>(this, value, turn);
  }
  stays() {
    return this.to(0);
  }
  clip(name: string, rows: Rows<Piece>, options: Options = {}) {
    if (!name || this.keys.some((c) => c.name === name)) throw Error('Give each clip its own name.');

    this.keys.push({ name, rows, options });
    return this;
  }

  joints: { a: Piece; b: Piece; on: Piece; slides: boolean }[] = [];
  drives: Control[] = [];
  spins: Pin[] = [];
  spin(piece: Piece, { on, turns = 360 }: { on: Line; turns?: Section }) {
    if (!(on instanceof Line)) throw Error('Give the spin a line for its axis.');
    const pin = { piece, axis: on, turns: range(turns) };
    this.spins.push(pin);
    return pin;
  }
  join(a: Piece, b: Piece, via: { on: Piece } | { slides: Piece }) {
    const slides = 'slides' in via,
      on = slides ? via.slides : via.on;
    if (!(a instanceof Piece && b instanceof Piece && on instanceof Piece) || a === b)
      throw Error('Join two distinct pieces at a joint.');
    if (slides && !(on instanceof Line)) throw Error('A slide needs a line for its axis.');
    this.joints.push({ a, b, on, slides });
    return this;
  }
  drive(piece: Piece, { toward, by }: { toward: P | string; by: Section }) {
    const d = dir(toward);
    if (d.lengthSq() < 0.99) throw Error('A drive needs a direction.');
    const control = new Control(piece, d, range(by));
    this.drives.push(control);
    return control;
  }
  template?: Piece;
  cardPaint?: (draft: boolean) => Finish;
  breeze?: NonNullable<RecordData['sway']>;
  sway(wind: NonNullable<RecordData['sway']>) {
    if (![wind.top, wind.boughs, wind.leaves].every((n) => Number.isFinite(n) && n >= 0))
      throw Error('Wind distances must be non-negative.');
    this.breeze = { ...wind };
    return this;
  }
  budget?: RecordData['use'];
  use(budget: NonNullable<RecordData['use']>) {
    for (const [key, n] of Object.entries(budget)) {
      if (!['close', 'seen', 'triangles', 'megabytes'].includes(key))
        throw Error('Unknown use option ' + key + '.');
      if (!Number.isFinite(n) || n <= 0) throw Error(key + ' must be positive.');
    }
    this.budget = { ...budget };
    return this;
  }
  offers: string[] = [];
  touches: Piece[] = [];
  fitted: Piece[] = [];
  measured?: Map<Piece, number>;
  source = source;
  anchors: Piece[] = [];
  name = '';
  explicit = false;
  matrix = new Matrix4();
  children: Piece[] = [];
  parent?: Piece;
  targets: Piece[] = [];
  moves: { pins: Line[]; piece: Piece; pivot: Vector3; degrees: number; axis: Vector3 }[] = [];
  clears: { a: Piece[]; b: Piece[]; gap: number }[] = [];
  constructor(
    public geometry?: BufferGeometry,
    public ink: Ink = '#959595',
  ) {
    created.add(this);
  }
  scale(factor: number) {
    positive(factor);
    // Bake a uniform size into the finished part. Keep every node rigid so
    // distances, hinge pivots and contact bounds stay in the same units.
    function resize(piece: Piece) {
      const m = piece.matrix.elements;
      for (let i = 12; i < 15; i++) m[i] *= factor;
      const g = piece.geometry;
      if (g) {
        g.scale(factor, factor, factor);
        g.boundsTree?.refit();
        if (g.userData.ring) g.userData.ring = g.userData.ring.map((v: number) => v * factor);
        if (g.userData.wrapClearance !== undefined) g.userData.wrapClearance *= factor;
        if (g instanceof CylinderGeometry || g instanceof SphereGeometry)
          g.userData.scale = (g.userData.scale ?? 1) * factor;
      }
      if (piece instanceof Line) {
        piece.long *= factor;
        for (const p of piece.path ?? []) p.multiplyScalar(factor);
      }
      for (const movement of piece.moves) movement.pivot.multiplyScalar(factor);
      for (const name of piece.offers) {
        const place = Reflect.get(piece, name);
        for (const p of [place].flat()) if (p instanceof Vector3) p.multiplyScalar(factor);
      }
      for (const child of piece.children) resize(child);
    }
    resize(this);
    return this;
  }
  paint(coat: Coat) {
    if (!this.geometry) throw Error('Choose a surface to paint.');
    this.ink = layer(typeof this.ink === 'string' ? paint(this.ink) : this.ink, coat);
    return this;
  }
  cut(...tools: Piece[]) {
    if (!this.geometry) throw Error('Choose a solid to cut.');
    for (const tool of tools) {
      if (!tool.geometry || tool.parent || tool === this)
        throw Error('Cut with a separate, unplaced solid.');
      this.geometry = cut(
        this.geometry,
        tool.geometry.clone().applyMatrix4(this.world.invert().multiply(tool.world)),
      );
      created.delete(tool);
    }
    return this;
  }
  round(radius: number) {
    if (!this.geometry) throw Error('Choose a solid to round.');
    this.geometry = round(this.geometry, positive(radius));
    return this;
  }
  get world(): Matrix4 {
    return this.parent ? this.parent.world.multiply(this.matrix) : this.matrix.clone();
  }
  get bounds(): Box3 {
    const b = new Box3();
    if (this.geometry) {
      this.geometry.computeBoundingBox();
      if (this.geometry.boundingBox) b.copy(this.geometry.boundingBox).applyMatrix4(this.world);
    }
    for (const c of this.children) b.union(c.bounds);
    return b;
  }
  surface(from: P, way: P | string) {
    return outermost(this, from, way, true);
  }
  get left() {
    return side(this, 0, false);
  }
  get right() {
    return side(this, 0, true);
  }
  get bottom() {
    return side(this, 1, false);
  }
  get top() {
    return side(this, 1, true);
  }
  get back() {
    return side(this, 2, false);
  }
  get front() {
    return side(this, 2, true);
  }
  get mid() {
    return new Place(this.bounds.getCenter(new Vector3()));
  }
  get size() {
    return this.bounds.getSize(new Vector3());
  }
  add<T extends Piece>(piece: T, w: Where = {}) {
    for (let p: Piece | undefined = this; p; p = p.parent)
      if (p === piece) throw Error('A part cannot contain itself.');
    if (piece.parent) throw Error('This piece is already placed. Make another copy.');
    if (w.turn)
      piece.matrix.premultiply(
        new Matrix4().makeRotationFromEuler(
          new Euler((w.turn.x ?? 0) * rad, (w.turn.y ?? 0) * rad, (w.turn.z ?? 0) * rad),
        ),
      );
    const v = w.on ? vec(w.on) : w.at ? at(w.at) : new Vector3(w.x ?? 0, w.y ?? 0, w.z ?? 0);
    if (w.on || w.toward) {
      const y = w.on
        ? vec(w.on.face)
        : w.toward instanceof Place
          ? vec(w.toward).sub(v)
          : dir(need(w.toward, 'aim direction'));
      if (y.lengthSq() < 1e-16) throw Error('Choose a target away from the origin.');
      y.normalize();
      let front = dir(w.face ?? 'z');
      if (Math.abs(front.dot(y)) > 0.999999) front = new Vector3(0, -Math.sign(y.z), 0);
      const x = new Vector3().crossVectors(y, front).normalize();
      piece.matrix.premultiply(new Matrix4().makeBasis(x, y, new Vector3().crossVectors(x, y)));
      if (w.on) piece.touches.push(...support(w.on));
    }
    if (w.left !== undefined) v.x = w.left - piece.left;
    if (w.right !== undefined) v.x = w.right - piece.right;
    if (w.bottom !== undefined) v.y = w.bottom - piece.bottom;
    if (w.top !== undefined) v.y = w.top - piece.top;
    if (w.front !== undefined) v.z = w.front - piece.front;
    if (w.back !== undefined) v.z = w.back - piece.back;
    piece.matrix.premultiply(new Matrix4().makeTranslation(v.x, v.y, v.z));
    if (w.against) {
      piece.touches.push(...support(w.against));
      const z = w.against.face.clone().normalize();
      const y = Math.abs(z.y) > 0.99 ? dir('z') : dir('y');
      const x = new Vector3().crossVectors(y, z).normalize();
      y.crossVectors(z, x);
      const contact = vec(w.against).addScaledVector(z, -piece.back);
      piece.matrix.premultiply(new Matrix4().makeBasis(x, y, z).setPosition(contact));
    }
    if (w.as) {
      piece.name = w.as;
      piece.explicit = true;
    }
    if (w.with) piece.follows = w.with;
    if (w.into) piece.targets = [w.into].flat();
    this.children.push(piece);
    piece.parent = this;
    if (piece.measured) {
      const bounds = piece.bounds;
      for (const [owner, mask] of piece.measured) {
        if (owner === piece || !owner.geometry) continue;
        const other = owner.bounds;
        const overlap = bounds.clone().intersect(other.clone().expandByScalar(1e-6));
        if (overlap.isEmpty()) continue;
        for (let k = 0; k < 6; k++) {
          if (!(mask & (1 << k))) continue;
          const axis = k >> 1;
          const fixed = (k % 2 ? other.max : other.min).getComponent(axis);
          const end = (k % 2 ? bounds.min : bounds.max).getComponent(axis);
          if (Math.abs(end - fixed) > 1e-6) continue;
          const width = overlap.getSize(new Vector3());
          if (width.getComponent((axis + 1) % 3) > 1e-6 && width.getComponent((axis + 2) % 3) > 1e-6) {
            piece.fitted.push(owner);
            break;
          }
        }
      }
      delete piece.measured;
    }
    return piece;
  }
  offer(places: Record<string, Piece | Control | Loft | P | (Piece | P)[]>) {
    const one = (v: P | Piece) =>
      v instanceof Piece ? v : v instanceof Place ? v.clone() : new Place(vec(v));
    for (const [name, value] of Object.entries(places)) {
      if (name in this) throw Error(`${name} already belongs to the part.`);
      if (value instanceof Piece && !value.name) value.name = name;
      this.offers.push(name);
      Object.defineProperty(this, name, {
        value:
          value instanceof Control || value instanceof Loft
            ? value
            : Array.isArray(value) && typeof value[0] !== 'number'
              ? (value as (Piece | P)[]).map(one)
              : one(value as Piece | P),
        enumerable: true,
      });
    }
    return this;
  }
  hinge(
    piece: Piece,
    { on, opens, toward }: { on: Line | Line[] | P; opens: Section; toward?: string },
  ) {
    if (on instanceof Vector3 || (Array.isArray(on) && typeof on[0] === 'number')) {
      if (vec(on as P).distanceTo(new Vector3().setFromMatrixPosition(piece.world)) > 1e-6)
        throw Error('Place the moving part at the pivot first.');
      piece.axis = direction(toward ?? '+x');
      range(opens);
      return piece;
    }
    if (typeof opens !== 'number') throw Error('Give a pin hinge its maximum angle.');
    const rods = on as Line | Line[];
    const pins = [rods].flat(),
      pivot = pins[0].start;
    const axis = pins[0].end.sub(pivot).normalize();
    for (const pin of pins)
      for (const p of [pin.start, pin.end]) {
        if (p.sub(pivot).cross(axis).length() > 1e-6)
          throw Error('The hinge pins must lie on one axis.');
      }
    const dir = piece.mid.sub(pivot);
    const side = new Vector3().crossVectors(axis, dir);
    const sign = toward ? Math.sign(side.dot(direction(toward))) || 1 : 1;
    this.moves.push({ pins, piece, pivot, axis, degrees: sign * opens });
  }
  clear(a: Piece | Piece[], b: Piece | Piece[], gap: number) {
    this.clears.push({ a: [a].flat(), b: [b].flat(), gap });
  }
}
function direction(axis: string) {
  const v = new Vector3();
  const i = 'xyz'.indexOf(axis.slice(-1));
  return v.setComponent(i, axis.startsWith('-') ? -1 : 1);
}
function box(bounds: V | Bounds, ink?: Ink) {
  const [x, y, z] = Array.isArray(bounds)
    ? bounds.map((v) => centred(v))
    : [bounds.x, bounds.y, bounds.z];
  const piece = new Piece(new BoxGeometry(...[x, y, z].map(([a, b]) => positive(b - a))), ink);
  if (sides.size) piece.measured = new Map(sides);
  piece.matrix.makeTranslation((x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2);
  return piece;
}
class Line extends Piece {
  constructor(a: P, b: P, make: (length: number) => BufferGeometry, ink?: Ink, up?: string | V) {
    const from = at(a),
      to = at(b),
      length = positive(from.distanceTo(to));
    super(make(length), ink);
    for (const p of [a, b]) {
      if (Array.isArray(p)) continue;
      const owner = anchors.get(p);
      if (owner) this.anchors.push(owner);
    }
    const y = to.clone().sub(from).normalize();
    const guide = up
      ? typeof up === 'string'
        ? direction(up)
        : at(up)
      : direction(Math.abs(y.y) > 0.999 ? 'z' : 'y');
    const x = new Vector3().crossVectors(y, guide).normalize();
    const z = new Vector3().crossVectors(x, y);
    this.matrix.makeBasis(x, y, z).setPosition(from.lerp(to, 0.5));
    this.long = length;
  }
  long: number;
  path?: Vector3[];
  get start() {
    return this.along(0);
  }
  get end() {
    return this.along(1);
  }
  along(where: Station, opts?: { round?: number; lean?: number }) {
    const m = this.world;
    const pts = this.path ?? [new Vector3(0, -this.long / 2, 0), new Vector3(0, this.long / 2, 0)];
    const p = route(pts.map((a) => vec(a).applyMatrix4(m))).along(where, opts);
    anchors.set(p, this);
    return p;
  }
}
class Bone extends Piece {
  readonly long: number;
  readonly delta: Vector3;
  constructor(from: P, to: P) {
    super();
    this.delta = vec(to).sub(vec(from));
    this.long = positive(this.delta.length());
    this.matrix.setPosition(vec(from));
  }
  get start() {
    return this.along(0);
  }
  get end() {
    return this.along(1);
  }
  along(station: Station, options?: { round?: number; lean?: number }) {
    const m = this.world;
    return route([new Vector3().applyMatrix4(m), this.delta.clone().applyMatrix4(m)]).along(
      station,
      options,
    );
  }
}
function chain(
  from: P,
  way: P | string,
  lengths: number[],
  { curl = 0, toward = '-z' }: { curl?: number; toward?: string | P } = {},
) {
  const axis = dir(way),
    bend = axis.clone().cross(dir(toward));
  if (curl && bend.lengthSq() < 1e-10) throw Error('Choose a curl direction across the bone.');
  const result: Bone[] = [];
  const p = vec(from);
  for (const length of lengths) {
    const next = p.clone().addScaledVector(axis, positive(length));
    const bone = new Bone(p, next);
    if (result.length) bone.follows = result[result.length - 1];
    result.push(bone);
    p.copy(next);
    axis.applyAxisAngle(bend.normalize(), rad * curl);
  }
  return result;
}
function head(profile: FaceProfile = {}) {
  const root = new Piece(),
    { g, ...moves } = features(profile);
  const face = root.add(new Piece(g, paint(profile.tone ?? '#bb896e', { rough: 0.59 })), { as: 'face' });
  for (const s of [-1, 1]) {
    const side = s === 1 ? 'left_' : 'right_';
    const x = s * 0.0315;
    const eye = root.add(ball([x, eyeLevel, 0.073], 0.012, '#d1c1ae'), { as: side + 'eye', into: face });
    const lens = root.add(
      ball([x, eyeLevel, 0.0783], 0.0078, paint(profile.iris ?? '#597153', { rough: 0.22 })),
      { as: side + 'iris', into: eye },
    );
    const pupil = root.add(ball([x, eyeLevel, 0.08325], 0.0031, paint('#130f0d', { rough: 0.16 })), {
      as: side + 'pupil',
      into: lens,
    });
    root.add(ball([x - 0.0015, eyeLevel + 0.002, 0.0856], 0.0007, '#eeece5'), {
      as: side + 'glint',
      into: pupil,
    });
  }
  const patch = (zone: Patch['zone']): Patch => ({ zone, g, kind: 'area' });
  const expression = (offset: number[]): Expression => ({ piece: face, offset, kind: 'expression' });
  return Object.assign(root, {
    looks: {
      blink: expression(moves.blink),
      smile: expression(moves.smile),
      stern: expression(moves.stern),
    },
    scalp: patch('scalp'),
    brows: patch('brows'),
    lashes: patch('lashes'),
    beard: patch('beard'),
    chin: new Place(new Vector3(0, 0.007, 0.085)),
    forehead: new Place(new Vector3(0, 0.174, 0.093)),
    nape: new Place(new Vector3(0, 0.056, -0.07)),
  });
}
function hair(area: Patch, colour: string, options: Parameters<typeof groom>[1]) {
  return new Piece(groom(area, options), paint(colour, { rough: 0.8, fuzz: 0.22 }));
}
const underArm = new WeakMap<Piece, { form: Field; pad: number }>();
const tailoring = new WeakMap<Field, { bones: Bone[]; links: Segment[]; skin: Piece; torso: Field }>();
function clothes(f: Field, cut: Parameters<typeof garment>[1], ink: Ink) {
  const g = garment(f, cut),
    piece = new Piece(g, ink),
    rig = tailoring.get(f);
  if (rig) {
    piece.binding = { bones: rig.bones, ...bind(g, rig.links) };
    piece.touches = [rig.skin];
    underArm.set(piece, { form: rig.torso, pad: (cut.off ?? 0.005) + (cut.thick ?? 0.003) });
  }
  return piece;
}
function gather(line: P[], options: Drape & { by?: Bone; over?: Piece | Piece[] }, ink: Ink) {
  const g = drape(line, options),
    piece = new Piece(g, ink);
  piece.name = 'cloak';
  piece.explicit = true;
  if (options.by) {
    const n = g.getAttribute('position').count;
    piece.binding = {
      bones: [options.by],
      joints: new Array(n * 4).fill(0),
      weights: Array.from({ length: n * 4 }, (_, i) => (i % 4 === 0 ? 1 : 0)),
    };
  }
  if (options.over) piece.touches = [options.over].flat();
  if (options.cord) {
    const a = vec(line[0]),
      b = vec(line[line.length - 1]),
      mid = a.clone().lerp(b, 0.5);
    mid.y -= options.cord.sag;
    mid.z += 0.064;
    const cord = tube([a, mid, b], options.cord.radius, ink);
    piece.add(cord, { as: 'cord', ...(options.by ? { with: options.by } : {}) });
  }
  return piece;
}
function bodyScale({ age = 36, female = false, build = 1 } = {}) {
  if (!Number.isFinite(age) || age < 0 || !Number.isFinite(build) || build <= 0)
    throw Error('Choose a positive build and a finite age.');
  const gain = 1 + Math.max(-0.1, Math.min(0.1, (age - 36) * 0.001));
  const wide = (y: number) =>
    gain * build * (female ? 1.075 - 0.22 * Math.min(1, Math.max(0, (y - 0.94) / 0.45)) : 1);
  const position = (p: Place) => new Vector3(p.x * wide(p.y), p.y, p.z * gain * build);

  return { wide, position, gain, build };
}
type Proportions = Parameters<typeof bodyScale>[0];
function detached(options: Proportions) {
  const { position } = bodyScale(options);
  const { links } = anatomy();
  return (name: string) => {
    const b = need(
      links.find((link) => link.name === name),
      'limb ' + name,
    );
    return new Bone(position(b.start), position(b.end));
  };
}
function separateArm(options?: Proportions) {
  const joint = detached(options);
  const upper = joint('upper'),
    fore = joint('fore'),
    hand = joint('palm');
  fore.follows = upper;
  hand.follows = fore;
  return { upper, fore, hand, elbow: fore };
}
function body(options?: Proportions) {
  const { wide, position, gain, build } = bodyScale(options);
  const { links, flesh, torso } = anatomy();
  const root = new Piece(),
    bones: Bone[] = [],
    map = new Map<Segment, Bone>();
  const byName: Record<string, Bone> = Object.create(null);
  const shape = skinBody(flesh, 0.011);
  const p = shape.getAttribute('position');
  for (let i = 0; i < p.count; i++)
    p.setXYZ(i, p.getX(i) * wide(p.getY(i)), p.getY(i), p.getZ(i) * gain * build);
  shape.computeVertexNormals();
  function sized(f: Field): Field {
    const bounds = f.bounds.clone();
    const x = Math.max(wide(0.94), wide(1.4));
    bounds.min.multiply(new Vector3(x, 1, gain * build));
    bounds.max.multiply(new Vector3(x, 1, gain * build));
    return {
      form: true,
      bounds,
      sample: (x, y, z) =>
        f.sample(x / wide(y), y, z / (gain * build)) * Math.min(1, wide(y), gain * build),
    };
  }
  for (const link of links) {
    const b = root.add(new Bone(position(link.start), position(link.end)), { as: link.name });
    if (link.parent) b.follows = need(map.get(link.parent), 'parent joint');
    byName[link.name] = b;
    bones.push(b);
    map.set(link, b);
  }
  for (const b of bones) b.rig = byName;
  const skin = root.add(new Piece(shape, '#ac7659'), { as: 'flesh' });
  skin.binding = {
    bones,
    ...bind(
      shape,
      links.map((l, i) => ({ ...l, start: bones[i].start, end: bones[i].end, long: bones[i].long })),
    ),
  };
  const form = sized(flesh);
  tailoring.set(form, {
    bones,
    skin,
    torso: sized(torso),
    links: links.map((l, i) => ({
      ...l,
      start: bones[i].start,
      end: bones[i].end,
      long: bones[i].long,
    })),
  });
  const arm = (prefix: string) => ({
    upper: byName[prefix + 'upper'],
    fore: byName[prefix + 'fore'],
    elbow: byName[prefix + 'fore'],
    hand: byName[prefix + 'palm'],
  });
  const leg = (prefix: string) => ({
    thigh: byName[prefix + 'thigh'],
    shin: byName[prefix + 'shin'],
    knee: byName[prefix + 'shin'],
    foot: byName[prefix + 'foot'],
  });
  return Object.assign(root, {
    hips: byName.hips,
    chest: byName.chest,
    neck: byName.neck,
    stands: (p: P = [0, 0, 0], { turn = 0 } = {}) => {
      const v = vec(p);
      return [
        byName.hips.to(v.clone().add(new Vector3(0, 0.96, 0)), { turn }),
        byName.foot.to(v.clone().add(new Vector3(0.092, 0, 0))),
        byName.right_foot.to(v.clone().add(new Vector3(-0.092, 0, 0))),
      ];
    },
    leftArm: arm(''),
    rightArm: arm('right_'),
    leftLeg: leg(''),
    rightLeg: leg('right_'),
    flesh: skin,
    form,
    torso: sized(torso),
  });
}
function routed(g: BufferGeometry, points: Vector3[], ink?: Ink) {
  const piece = new Piece(g, ink);
  Object.setPrototypeOf(piece, Line.prototype);
  return Object.assign(piece, { long: route(points).long, path: points });
}
function tube(places: P[], radius: Section, ink?: Ink, { bend = 3 * Math.max(...widths(radius)) } = {}) {
  if (places.length > 2 && bend <= Math.max(...widths(radius)))
    throw Error('Choose a bend larger than the tube radius.');
  const path = fillet(places.map(vec), bend);
  const piece = routed(sweep(path, radius), path, ink);
  for (const p of [places[0], places[places.length - 1]])
    if (p instanceof Vector3) {
      const owner = anchors.get(p);
      if (owner) piece.anchors.push(owner);
    }
  return piece;
}
function seats(p: Piece | P) {
  if (p instanceof Line) return [p.start, p.end].map(vec);
  if (!(p instanceof Piece)) return [vec(p)];
  if (!p.geometry) return [vec(p.mid)];
  p.geometry.computeBoundingBox();
  const box = need(p.geometry.boundingBox, 'piece bounds');
  return [box.min.y, box.max.y].map((y) => box.getCenter(new Vector3()).setY(y).applyMatrix4(p.world));
}
function coil(a: Piece | P, b: Piece | P, options: Parameters<typeof spring>[2], ink?: Ink) {
  const [from, to] = seats(a)
    .flatMap((v) => seats(b).map((w) => [v, w]))
    .sort(([v, w], [x, y]) => v.distanceTo(w) - x.distanceTo(y))[0];
  const piece = routed(spring(from, to, options), [from, to], ink);
  for (const seat of [a, b]) if (seat instanceof Piece) piece.anchors.push(seat);
  return piece;
}
function bar(a: P, b: P, s: { width: Section; depth: Section; up?: string | V }, ink?: Ink) {
  const w = widths(s.width),
    d = widths(s.depth);
  if (typeof s.width === 'number' && typeof s.depth === 'number') {
    const width = positive(s.width),
      depth = positive(s.depth);
    return new Line(a, b, (h) => new BoxGeometry(width, h, depth), ink, s.up);
  }
  return new Line(
    a,
    b,
    (h) => {
      const g = new BoxGeometry(1, h, 1),
        p = g.getAttribute('position');
      for (let i = 0; i < p.count; i++) {
        const end = p.getY(i) > 0 ? 1 : 0;
        p.setXYZ(i, p.getX(i) * positive(w[end]), p.getY(i), p.getZ(i) * positive(d[end]));
      }
      g.computeVertexNormals();
      return new BufferGeometry().copy(g);
    },
    ink,
    s.up,
  );
}
function rod(a: P, b: P, r: number | Pair, ink?: Ink, { sides = 24 } = {}) {
  if (!Number.isInteger(sides) || sides < 3 || sides > 4096) throw Error('Choose 3 to 4096 sides.');
  const [from, to] = typeof r === 'number' ? [r, r] : r;
  if (!Number.isFinite(from + to) || Math.min(from, to) < 0 || Math.max(from, to) <= 0)
    throw Error('Choose two nonnegative radii with at least one positive.');
  return new Line(a, b, (h) => new CylinderGeometry(to, from, h, sides), ink);
}
function ring(
  a: P,
  b: P,
  { inner, outer }: { inner: Section; outer: Section },
  ink?: Ink,
  { sides = 24 } = {},
) {
  if (typeof inner !== 'number' || typeof outer !== 'number') {
    const inside = widths(inner),
      outside = widths(outer);
    for (const i of [0, 1]) {
      positive(inside[i]);
      positive(outside[i] - inside[i]);
    }
    if (!Number.isInteger(sides) || sides < 3 || sides > 4096) throw Error('Choose 3 to 4096 sides.');
    return new Line(
      a,
      b,
      (h) => {
        const pos: number[] = [],
          idx: number[] = [];
        for (let i = 0; i <= sides; i++) {
          const u = (2 * Math.PI * i) / sides;
          for (const [r, y] of [
            [outside, -h / 2],
            [outside, h / 2],
            [inside, h / 2],
            [inside, -h / 2],
          ] as const)
            pos.push(r[0] * Math.sin(u), y, r[1] * Math.cos(u));
          if (i)
            for (let j = 0; j < 4; j++) {
              const x = (i - 1) * 4 + j,
                y = (i - 1) * 4 + ((j + 1) % 4);
              idx.push(x, x + 4, y, x + 4, y + 4, y);
            }
        }
        const g = new BufferGeometry();
        g.setIndex(idx);
        g.setAttribute('position', new Float32BufferAttribute(pos, 3));
        const flat = g.toNonIndexed();
        flat.computeVertexNormals();
        return flat;
      },
      ink,
    );
  }
  positive(inner);
  positive(outer - inner);
  return new Line(
    a,
    b,
    (h) => {
      const curves = [
        [outer, -h / 2],
        [outer, h / 2],
        [inner, h / 2],
        [inner, -h / 2],
        [outer, -h / 2],
      ];
      const g = new LatheGeometry(
        curves.map(([r, y]) => new Vector2(r, y)),
        sides,
      );
      const flat = g.toNonIndexed();
      flat.computeVertexNormals();
      flat.userData.ring = [inner, outer];
      return flat;
    },
    ink,
  );
}
function shape(g: BufferGeometry): Shape {
  const positions = Array.from(g.getAttribute('position').array);
  const indices = g.index
    ? Array.from(g.index.array)
    : Array.from({ length: positions.length / 3 }, (_, i) => i);
  if (!g.hasAttribute('normal')) g.computeVertexNormals();
  const normals = Array.from(g.getAttribute('normal').array, (v) => (Math.abs(v) < 1e-14 ? 0 : v));
  if (!positions.every(Number.isFinite) || !normals.every(Number.isFinite))
    throw Error('The mesh contains an invalid point or normal.');
  const data: Shape = { positions, indices, normals, box: g instanceof BoxGeometry };
  if (g.userData.wrapClearance !== undefined) data.wrapClearance = g.userData.wrapClearance;
  if (g.userData.ring) data.ring = g.userData.ring;
  if (g instanceof SphereGeometry) data.ball = g.parameters.radius * (g.userData.scale ?? 1);
  if (g instanceof CylinderGeometry && g.parameters.radiusTop === g.parameters.radiusBottom)
    data.rod = g.parameters.radiusTop * (g.userData.scale ?? 1);
  return data;
}
function finish(root: unknown, draft: boolean) {
  if (!(root instanceof Piece)) return root;
  const whole = root;
  const record: RecordData = {
    draft,
    ...(root.breeze ? { sway: root.breeze } : {}),
    ...(root.budget ? { use: root.budget } : {}),
    shapes: [],
    surfaces: [],
    things: [],
    moves: [],
    intos: [],
    clears: [],
    joins: [],
    unused: [],
    stated: [],
  };
  const ids = new Map<Piece, number>();
  function table<T>(list: T[]) {
    const keys = new Map<string, number>();
    return (v: T) => {
      const key = JSON.stringify(v);
      let index = keys.get(key);
      if (index === undefined) {
        index = list.push(v) - 1;
        keys.set(key, index);
      }
      return index;
    };
  }
  const geometry = table(record.shapes),
    surface = table(record.surfaces);
  function visit(p: Piece, parent: number) {
    const id = record.things.length;
    ids.set(p, id);
    const name = p.name || (p.geometry ? 'piece' : 'part') + id;
    const t = { name, parent, source: p.source, matrix: p.matrix.toArray() };
    if (p.geometry) {
      const data = shape(p.geometry);
      // Morph displacements and joint samples are float32 attributes in the delivered file.
      if (p.expressions)
        data.targets = Object.fromEntries(
          Object.entries(p.expressions).map(([name, offsets]) => [name, offsets.map(Math.fround)]),
        );
      if (p.geometry.hasAttribute('color'))
        data.colors = Array.from(p.geometry.getAttribute('color').array);
      if (p.binding)
        data.skin = {
          joints: p.binding.joints,
          weights: p.binding.weights,
          bones: p.binding.bones.map((b) => {
            const i = ids.get(b);
            if (i === undefined) throw Error('Add the skeleton before its skin.');
            return i;
          }),
        };
      if (p.cardPaint) {
        for (const [key, attr] of [
          ['colors', 'color'],
          ['uv', 'uv'],
          ['wind', 'wind'],
          ['tangents', 'tangent'],
        ] as const)
          data[key] = Array.from(p.geometry.getAttribute(attr).array);
      }
      const coat = p.cardPaint
        ? p.cardPaint(draft)
        : finishSurface(
            data,
            typeof p.ink === 'string' ? paint(p.ink) : p.ink,
            () => neighbours(whole, p),
            p.geometry,
            draft,
          );
      if (data.colors) data.colors = data.colors.map(Math.fround);
      if (!coat.sheet) delete data.ball;
      record.things.push({
        ...t,
        shape: geometry(data),
        surface: surface(p.geometry.userData.flat ? { ...coat, flat: true } : coat),
      });
    } else record.things.push(t);
    for (const c of p.children) visit(c, id);
  }
  visit(root, -1);
  const index = (piece: Piece) => {
    const n = ids.get(piece);
    if (n === undefined) throw Error('Reference to a piece outside this part.');
    return n;
  };
  for (const [p, id] of ids) {
    if (!p.follows) continue;
    const parent = index(p.follows);
    if (parent >= id) throw Error('Add the supporting joint before its attachment.');
    const t = record.things[id];
    t.parent = parent;
    t.matrix = p.follows.world.invert().multiply(p.world).toArray();
  }
  for (const p of ids.keys())
    for (const c of p.keys) {
      record.clips ??= [];
      const keys = c.rows.flatMap(([, ...keys]) => keys);
      const rig = keys.find((k) => k.mover?.rig && (k.action || typeof k.value !== 'number'))?.mover.rig;
      if (c.options.mirrored && !rig) throw Error('Mirrored motion needs paired joints.');
      const clip = rig
        ? poseClip(c.name, c.rows, c.options, record, index, rig)
        : keyClip(c.name, c.rows, c.options, record, index);
      for (const track of clip.tracks) {
        track.translations = track.translations.map(Math.fround);
        track.rotations = track.rotations.map((v) => (Math.abs(v) < 1e-14 ? 0 : Math.fround(v)));
      }
      record.clips.push(clip);
    }
  const templates = new Set<Piece>();
  for (const piece of ids.keys()) {
    let origin = piece.template;
    while (origin && !templates.has(origin)) {
      templates.add(origin);
      origin = origin.template;
    }
  }
  for (const p of created)
    if (!p.parent && !ids.has(p) && !templates.has(p)) {
      record.unused.push({
        name: p.name || (p instanceof Line && p.geometry instanceof BoxGeometry ? 'bar' : 'piece'),
        source: p.source,
      });
    }
  const mechanism: NonNullable<RecordData['mechanism']> = { joints: [], drives: [], spins: [] };
  const movers = new Set<Piece>();
  for (const p of ids.keys()) for (const j of p.joints) movers.add(j.a);
  function shaft({ piece, axis, turns }: Pin) {
    index(axis);
    return {
      id: index(piece),
      at: xyz(axis.along(0.5)),
      axis: xyz(vec(axis.end).sub(axis.start).normalize()),
      turns,
    };
  }
  for (const [p, id] of ids) {
    for (const { a, b, on, slides } of p.joints) {
      index(on);
      const pin = on instanceof Line;
      mechanism.joints.push({
        a: index(a),
        b: index(b),
        at: xyz(pin ? on.along(0.5) : on.mid),
        kind: slides ? 'slide' : pin ? 'pin' : 'ball',
        ...(pin ? { axis: xyz(vec(on.end).sub(on.start).normalize()) } : {}),
      });
    }
    for (const spin of p.spins) mechanism.spins.push(shaft(spin));
    for (const d of p.drives) {
      let carrier: Piece | undefined = d.piece;
      while (carrier && !movers.has(carrier)) carrier = carrier.parent;
      if (!carrier) throw Error('Join the moving part before driving it.');
      mechanism.drives.push({
        id: index(carrier),
        at: xyz(d.piece.mid),
        toward: xyz(vec(d.toward).transformDirection(p.world)),
        by: d.by,
        also: d.alsoTurns.map(shaft),
      });
    }
    for (const owner of p.touches)
      if (ids.has(owner)) record.joins.push({ a: id, b: index(owner), surface: true });
    for (const other of p.fitted)
      if (ids.has(other)) record.joins.push({ a: id, b: index(other), fitted: true });
    for (const anchor of p.anchors) record.joins.push({ a: id, b: index(anchor) });
    if (p.targets.length) record.intos.push({ id, targets: p.targets.map(index) });
    for (const m of p.moves)
      record.moves.push({
        id: index(m.piece),
        pins: m.pins.map(index),
        pivot: xyz(m.pivot),
        axis: xyz(m.axis),
        degrees: m.degrees,
      });
    for (const c of p.clears) record.clears.push({ a: c.a.map(index), b: c.b.map(index), gap: c.gap });
  }
  if (mechanism.joints.length || mechanism.spins.length || mechanism.drives.length)
    record.mechanism = mechanism;
  for (const thing of record.things) thing.matrix = thing.matrix.map(component);
  return record;
}
for (const cls of [Piece, Line, Control]) {
  Object.freeze(cls.prototype);
  Object.freeze(cls);
}
function turned(rows: Pair[], ink?: Ink, { sides = 32 } = {}) {
  if (
    rows.length < 2 ||
    rows.some(([x, y]) => x < 0 || !Number.isFinite(x + y)) ||
    !Number.isInteger(sides) ||
    sides < 3 ||
    sides > 4096
  )
    throw Error('Use a finite profile with nonnegative radii and at least three sides.');
  const profile = rows.slice();
  const a = rows[0],
    b = rows[rows.length - 1];
  if (a[0] !== b[0] || a[1] !== b[1]) {
    if (a[0]) profile.unshift([0, a[1]]);
    if (b[0]) profile.push([0, b[1]]);
  }
  let area = 0;
  for (let i = 1; i < profile.length; i++)
    area += profile[i - 1][0] * profile[i][1] - profile[i][0] * profile[i - 1][1];
  if (Math.abs(area) < 1e-16) throw Error('Give the turned profile a nonzero cross section.');
  if (area < 0) profile.reverse();
  const g = new LatheGeometry(
    profile.map(([r, y]) => new Vector2(r, y)),
    sides,
  );
  // A lathe emits a collapsed triangle in every quad whose end touches the axis.
  const pos = g.toNonIndexed().getAttribute('position');
  const vertices: number[] = [];
  for (let i = 0; i < pos.count; i += 3) {
    const a = new Vector3().fromBufferAttribute(pos, i),
      b = new Vector3().fromBufferAttribute(pos, i + 1),
      c = new Vector3().fromBufferAttribute(pos, i + 2);
    if (b.clone().sub(a).cross(c.clone().sub(a)).lengthSq() > 1e-28)
      vertices.push(...xyz(a), ...xyz(b), ...xyz(c));
  }
  const flat = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(vertices, 3));
  flat.computeVertexNormals();
  flat.userData.profile = rows;
  return new Piece(flat, ink);
}
const mat = new MeshBasicMaterial({ side: DoubleSide });
function outermost(over: Piece | Piece[], from: P, way: P | string, nearest = false) {
  const direction = dir(way),
    ray = new Raycaster(vec(from), direction);
  const meshes: Mesh[] = [];
  const owners = new Map<Mesh, Piece>();
  function collect(piece: Piece) {
    if (piece.geometry) {
      const mesh = new Mesh(piece.geometry, mat);
      // Indirect mode leaves the authored index order and shared normals intact.
      if (piece.geometry.getAttribute('position').count > 256) {
        if (!piece.geometry.boundsTree)
          piece.geometry.boundsTree = new MeshBVH(piece.geometry, { indirect: true });
        mesh.raycast = acceleratedRaycast;
      }
      mesh.matrixWorld.copy(piece.world);
      owners.set(mesh, piece);
      meshes.push(mesh);
    }
    for (const child of piece.children) collect(child);
  }
  for (const item of [over].flat()) collect(item);
  const hit = ray
    .intersectObjects(meshes, false)
    .at(nearest || (over instanceof Piece && over.binding) ? 0 : -1);
  if (!hit)
    throw Error(
      'This ray from ' +
        vec(from).toArray().join(',') +
        ' toward ' +
        direction.toArray().join(',') +
        ' misses the surface. Move the start inside the form.',
    );
  const place = new Place(hit.point, direction);
  const owner = owners.get(hit.object as Mesh);
  if (owner) surfaces.set(place.face, [owner]);
  return place;
}
function wrap(over: Piece | Piece[], options: Wrap, ink: Ink) {
  const guide = over instanceof Piece ? underArm.get(over) : undefined;
  // A ray through the shoulder of a sleeved garment can exit at the wrist.
  // For centre lines inside the trunk, fit to its own cross section.
  const g = cover(options, (p, d) => {
    if (guide && guide.form.sample(p.x, p.y, p.z) > 0) {
      let a = 0,
        b = guide.form.bounds.getSize(new Vector3()).length();
      for (let i = 0; i < 17; i++) {
        const t = (a + b) * 0.5,
          q = p.clone().addScaledVector(d, t);
        if (guide.form.sample(q.x, q.y, q.z) > 0) a = t;
        else b = t;
      }
      return new Place(p.clone().addScaledVector(d, b + guide.pad), d);
    }
    return outermost(over, p, d);
  });
  const piece = new Piece(g, ink);
  piece.touches = [over].flat();
  return piece;
}
function ball(p: P, r: number, ink?: Ink) {
  const piece = new Piece(new SphereGeometry(positive(r), 24, 16), ink);
  piece.touches = support(p);
  piece.matrix.setPosition(vec(p));
  return piece;
}
function soft(f: Field, ink: Ink, { detail = 0.015 } = {}) {
  const piece = new Piece(f.wood ? timber(f.wood) : skin(f, detail), ink);
  piece.touches = support(f);
  return piece;
}
function mesh(input: Parameters<typeof ownMesh>[0], ink?: Ink, { flat = false } = {}) {
  const g = ownMesh(input);
  g.userData.flat = flat;
  return new Piece(g, ink);
}
// Conjugate local transforms so the exported nodes are still proper rotations.
// Reflect the local vertices too, reversing each triangle only once.
function copyTree(item: Piece | Field, flip: boolean, uneven = 0) {
  const reflect = new Matrix4().makeScale(-1, 1, 1);
  const point = (v: Vector3) => new Vector3(flip ? -v.x : v.x, v.y, v.z);
  if (!(item instanceof Piece)) {
    if (!item?.form) throw Error('Choose a part, solid or form to copy.');
    const bounds = item.bounds.clone();
    if (!Number.isFinite(uneven) || uneven < 0) throw Error('Choose a non-negative variation.');
    if (flip) bounds.applyMatrix4(reflect).expandByScalar(uneven);
    const f: Field = {
      ...item,
      bounds,
      sample: (x, y, z) =>
        item.sample(flip ? -x : x, y, z) + uneven * Math.sin(19 * y + 11 * z) * Math.sin(13 * x - 7 * z),
    };
    if ('points' in item && Array.isArray(item.points)) {
      const s = item as Field & ReturnType<typeof route>;
      Object.assign(f, route(s.points.map(point), s.radii));
    }
    surfaces.set(f, support(item));
    return f;
  }
  const copies = new Map<Piece, Piece>();
  function copy(p: Piece): Piece {
    const g = p.geometry?.clone();
    if (flip && g) {
      g.applyMatrix4(reflect);
      if (!g.index) g.setIndex(Array.from({ length: g.getAttribute('position').count }, (_, i) => i));
      const idx = g.index;
      if (idx)
        for (let i = 0; i < idx.count; i += 3) {
          const j = idx.getX(i + 1);
          idx.setX(i + 1, idx.getX(i + 2));
          idx.setX(i + 2, j);
        }
    }
    const t = new Piece(g, p.ink);
    if (p instanceof Line) {
      Object.setPrototypeOf(t, Line.prototype);
      Object.assign(t, { long: p.long, path: p.path?.map(point) });
    }
    copies.set(p, t);
    t.source = p.source;
    t.name = p.name;
    t.explicit = p.explicit && p !== item;
    t.matrix.copy(p.matrix);
    if (flip) t.matrix.premultiply(reflect).multiply(reflect);
    for (const child of p.children) {
      const c = copy(child);
      c.parent = t;
      t.children.push(c);
    }
    return t;
  }
  const root = copy(item);
  root.template = item;
  const ref = (p: Piece) => copies.get(p) ?? p;
  const controls = new Map<Control, Control>();
  const pin = ({ piece, axis, turns }: Pin): Pin => ({
    piece: ref(piece),
    axis: ref(axis) as Line,
    turns: flip ? [-turns[0], -turns[1]] : [...turns],
  });
  for (const [p, t] of copies) {
    t.joints = p.joints.map((j) => ({ a: ref(j.a), b: ref(j.b), on: ref(j.on), slides: j.slides }));
    t.spins = p.spins.map(pin);
    t.drives = p.drives.map((d) => {
      const c = new Control(ref(d.piece), point(d.toward), [...d.by]);
      c.alsoTurns = d.alsoTurns.map(pin);
      controls.set(d, c);
      return c;
    });
  }
  for (const [p, t] of copies) {
    t.anchors = p.anchors.map(ref);
    t.targets = p.targets.map(ref);
    t.touches = p.touches.map(ref);
    t.fitted = p.fitted.map(ref);
    t.moves = p.moves.map((m) => ({
      pins: m.pins.map((pin) => ref(pin) as Line),
      piece: ref(m.piece),
      pivot: point(m.pivot),
      axis: point(m.axis),
      degrees: flip ? -m.degrees : m.degrees,
    }));
    t.clears = p.clears.map((c) => ({ a: c.a.map(ref), b: c.b.map(ref), gap: c.gap }));
    for (const name of p.offers) {
      const v = Reflect.get(p, name);
      const map = (a: Piece | Place) =>
        a instanceof Piece ? ref(a) : new Place(point(a), point(a.face));
      t.offer({
        [name]:
          v instanceof Control
            ? (controls.get(v) ?? v)
            : v instanceof Loft
              ? v
              : Array.isArray(v)
                ? v.map(map)
                : map(v),
      });
    }
  }
  return root;
}
function plate(
  line: Pair[] | Outline,
  depth: Pair,
  ink?: Ink,
  {
    holes = [],
    rounding = 0,
    axis = Array.isArray(line) ? 'z' : line.axis,
  }: { holes?: (Pair[] | Outline)[]; rounding?: number; axis?: 'x' | 'y' | 'z' } = {},
) {
  function points(boundary: Pair[] | Outline) {
    if (!Array.isArray(boundary) && boundary.axis !== axis)
      throw Error('Plate outlines must share one projection axis.');
    const list = Array.isArray(boundary) ? boundary : boundary.points;
    if (
      !Array.isArray(list) ||
      list.length < 3 ||
      !list.every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite))
    )
      throw Error('A plate outline needs three or more points.');
    return list.map(([x, y]) => new Vector2(x, y));
  }
  if (!['x', 'y', 'z'].includes(axis)) throw Error('Choose x, y or z for the plate axis.');
  const profile = new Profile(points(line));
  for (const hole of holes) profile.holes.push(new Path(points(hole)));
  const thickness = positive(Math.abs(depth[1] - depth[0]));
  if (!(rounding >= 0 && 2 * rounding < thickness))
    throw Error('Choose rounding less than half the plate thickness.');
  const g = new ExtrudeGeometry(profile, {
    depth: thickness - 2 * rounding,
    bevelEnabled: rounding > 0,
    bevelThickness: rounding,
    bevelSize: rounding,
    bevelOffset: -rounding,
    bevelSegments: 3,
  });
  // Keep the profile and its thickness near the origin. Store the large
  // translation on the node, before any float32 rounding of the depth.
  const offset = (depth[0] + depth[1]) / 2;
  g.translate(0, 0, rounding - thickness / 2);
  if (axis !== 'z') {
    const pos = g.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i),
        y = pos.getY(i),
        z = pos.getZ(i);
      if (axis === 'x') pos.setXYZ(i, z, y, x);
      else pos.setXYZ(i, x, z, y);
    }
    // Exchanging axes also reverses the winding.
    g.setIndex(
      Array.from({ length: pos.count }, (_, i) => (i % 3 === 0 ? i : i % 3 === 1 ? i + 1 : i - 1)),
    );
    g.computeVertexNormals();
  }
  const piece = new Piece(g, ink);
  piece.matrix.setPosition(new Vector3().setComponent('xyz'.indexOf(axis), offset));
  return piece;
}
function around(count: number, thing: Piece, { about = 'y' } = {}) {
  if (!Number.isInteger(count) || count < 1 || count > 4096)
    throw Error('Choose a whole number of copies from 1 to 4096.');
  if (!['x', 'y', 'z'].includes(about)) throw Error('Choose x, y or z for the rotation axis.');
  const group = new Piece();
  for (let i = 0; i < count; i++) {
    const p = i === 0 ? thing : copyTree(thing, false);
    if (!(p instanceof Piece)) throw Error('Choose a solid or part to repeat.');
    group.add(p, { turn: { [about]: (360 * i) / count } });
  }
  return group;
}
function aim(round: number, up = 0): V {
  if (!Number.isFinite(round) || !Number.isFinite(up)) throw Error('Choose finite angles in degrees.');
  const r = Math.cos(up * rad);
  return [r * Math.sin(round * rad), Math.sin(up * rad), r * Math.cos(round * rad)];
}
function emboss(on: Piece, blocks: (Pair[] | Outline)[], opts: Parameters<typeof relief>[2]) {
  const piece = new Piece(relief(on.geometry?.userData.profile, blocks, opts), on.ink);
  piece.matrix.copy(on.matrix);
  piece.touches.push(on);
  return piece;
}
function card(subject: Piece) {
  if (!(subject instanceof Piece) || subject.parent)
    throw Error('Choose a whole unplaced part for the card.');
  return { subject };
}
function scatter(
  cards: ReturnType<typeof card>[],
  places: Parameters<typeof spreadCards>[1],
  options?: Parameters<typeof spreadCards>[2],
) {
  const subjects = [cards].flat().map((c) => c.subject);
  const { g, paint } = spreadCards(subjects, places, options);
  for (const subject of subjects) created.delete(subject);
  const piece = new Piece(g);
  piece.cardPaint = paint;
  return piece;
}
function eye({ wide, iris, slit = 1 }: { wide: number; iris: string; slit?: number }) {
  const r = positive(wide) / 2;
  if (!(slit > 0 && slit <= 1)) throw Error('Use an eye opening above zero and at most one.');
  const group = new Piece();
  const sclera = group.add(ball([0, 0, 0], r, '#e9dfce'), { as: 'sclera' });
  const lens = group.add(ball([0, 0, 0.55 * r], 0.58 * r, paint(iris, { rough: 0.24 })), {
    as: 'iris',
    into: sclera,
  });
  const pupil = group.add(ball([0, 0, 0.92 * r], 0.245 * r, '#12100e'), { as: 'pupil', into: lens });
  for (const p of [sclera, lens, pupil]) p.geometry?.scale(1, slit, 1);
  return group;
}
function pull(face: Piece, { go, stay }: { go: P[]; stay: P[] }): Expression {
  if (!go.length || go.length % 2) throw Error('Give pairs of start and end points to pull.');
  const piece = face.geometry ? face : face.children.find((p) => p.geometry);
  const vertices = piece?.geometry?.getAttribute('position');
  if (!vertices || !piece) throw Error('Choose a piece with a surface to pull.');
  const inverse = piece.world.clone().invert(),
    local = (p: P) => vec(p).applyMatrix4(inverse);
  const pins = stay.map(local).map((p) => ({ p, move: new Vector3() }));
  for (let i = 0; i < go.length; i += 2) {
    const p = local(go[i]);
    pins.push({ p, move: local(go[i + 1]).sub(p) });
  }
  const offset: number[] = [],
    v = new Vector3(),
    d = new Vector3();
  for (let i = 0; i < vertices.count; i++) {
    v.fromBufferAttribute(vertices, i);
    d.set(0, 0, 0);
    let total = 0;
    for (const pin of pins) {
      const weight = 1 / Math.max(v.distanceToSquared(pin.p), 1e-16) ** 2;
      total += weight;
      d.addScaledVector(pin.move, weight);
    }
    offset.push(...d.divideScalar(total).toArray());
  }
  return { piece, offset, kind: 'expression' };
}
function hull(
  over: Piece | Piece[] | Loft,
  { along, round = [-180, 180], calm = 0.003 }: { along: P[]; round?: Pair; calm?: number },
) {
  if (
    along.length < 2 ||
    !Number.isFinite(calm) ||
    calm < 0 ||
    round[1] <= round[0] ||
    round[1] - round[0] > 360
  )
    throw Error('Choose two centres, a sweep up to 360 degrees and nonnegative smoothing.');
  const centres = along.map(vec);
  const count = Math.max(4, Math.ceil((round[1] - round[0]) / 6));
  const rows = centres.map((p, i) => {
    const axis = centres[Math.min(i + 1, centres.length - 1)]
      .clone()
      .sub(centres[Math.max(i - 1, 0)])
      .normalize();
    const side = dir(Math.abs(axis.y) > 0.99 ? 'z' : 'y')
        .cross(axis)
        .normalize(),
      up = axis.clone().cross(side);
    return Array.from({ length: count + 1 }, (_, n) => {
      const angle = (round[0] + ((round[1] - round[0]) * n) / count) * rad;
      const d = up.clone().multiplyScalar(Math.cos(angle)).addScaledVector(side, Math.sin(angle));
      return over instanceof Loft ? over.surface(p, d) : outermost(over, p, d);
    });
  });
  return loft(rows, { fair: calm });
}
function sole(
  form: Field,
  {
    from,
    to,
    thick,
    arch = 0,
    rise = 0,
  }: { from: P; to: P; thick: number; arch?: number; rise?: number },
  ink: Ink,
) {
  const a = vec(from),
    b = vec(to),
    axis = b.clone().sub(a);
  positive(thick);
  const side = new Vector3(axis.z, 0, -axis.x);
  positive(side.length());
  side.normalize();
  const max = form.bounds.getSize(new Vector3()).length();
  const top = form.bounds.max.y,
    bottom = form.bounds.min.y;
  const edge: Pair[] = [];
  for (const sign of [1, -1]) {
    for (let n = 0; n <= 32; n++) {
      const t = sign === 1 ? n / 32 : 1 - n / 32,
        p = a.clone().lerp(b, t);
      let lo = 0,
        hi = max;
      for (let k = 0; k < 14; k++) {
        const r = (lo + hi) / 2;
        let hit = false;
        for (let j = 0; j <= 24; j++)
          if (
            form.sample(
              p.x + sign * r * side.x,
              bottom + ((top - bottom) * j) / 24,
              p.z + sign * r * side.z,
            ) > 0
          ) {
            hit = true;
            break;
          }
        if (hit) lo = r;
        else hi = r;
      }
      if (lo === 0) throw Error('Keep the sole centre line under the foot.');
      const w = lo * (1 - 0.11 * Math.abs(2 * t - 1) ** 6);
      edge.push([p.x + sign * w * side.x, p.z + sign * w * side.z]);
    }
  }
  const out = plate(edge, [a.y - thick, a.y], ink, { axis: 'y' });
  const positions = out.geometry?.getAttribute('position');
  if (positions && out.geometry) {
    for (let i = 0; i < positions.count; i++) {
      const t = Math.max(
        0,
        Math.min(
          1,
          ((positions.getX(i) - a.x) * axis.x + (positions.getZ(i) - a.z) * axis.z) /
            (axis.x ** 2 + axis.z ** 2),
        ),
      );
      positions.setY(
        i,
        positions.getY(i) + axis.y * t + arch * Math.sin(Math.PI * t) ** 2 + rise * t ** 4,
      );
    }
    out.geometry.computeVertexNormals();
    out.geometry.computeBoundingBox();
  }
  return out;
}

type Actor = ReturnType<typeof body>;
type Gait = { speed?: number; quiet?: Actor['leftArm']; tall?: number };
function gait(
  person: Actor,
  kind: 'walk' | 'run' | 'idle',
  { speed = 1, quiet, tall = 1.76 }: Gait = {},
) {
  const scale = positive(tall) / 1.76;
  const jog = kind === 'run',
    still = kind === 'idle';
  const period = (still ? 3.2 : jog ? 0.66 : 1.14) / positive(speed);
  const rows: Rows<Piece> = [];
  for (let i = 0; i <= 16; i++) {
    const phase = i / 16,
      angle = 2 * Math.PI * phase,
      swing = Math.cos(angle);
    const height = still ? 0.945 : jog ? 0.875 : 0.917;
    const keys: Key<Piece>[] = [
      person.hips.to([
        0.022 * Math.sin(angle),
        height + (still ? 0.005 : jog ? 0.047 : 0.02) * Math.sin(angle * (still ? 1 : 2)),
        0,
      ]),
      person.chest.to({ turn: (still ? 2 : 8) * swing, lean: jog ? 11 : 2 }),
    ];
    for (const sign of [-1, 1]) {
      const leg = sign === 1 ? person.leftLeg : person.rightLeg,
        arm = sign === 1 ? person.leftArm : person.rightArm;
      const cycle = (phase + (sign === 1 ? 0 : 0.5)) % 1,
        contact = jog ? 0.34 : 0.6;
      const lift = still ? 0 : Math.max(0, Math.sin((Math.PI * (cycle - contact)) / (1 - contact)));
      const reach = still
        ? 0.035 * sign
        : (jog ? 0.29 : 0.19) *
          scale *
          (cycle < contact
            ? 1 - (2 * cycle) / contact
            : -Math.cos((Math.PI * (cycle - contact)) / (1 - contact)));
      keys.push(leg.foot.to([0.098 * sign, (jog ? 0.25 : 0.114) * lift, reach], { heel: lift * 16 }));
      if (quiet?.hand !== arm.hand)
        keys.push(
          arm.hand.to([0.265 * sign, jog ? 1.17 : 0.95, still ? 0.05 : 0.1 - reach], { thumb: '+z' }),
        );
    }
    rows.push([period * phase, ...keys]);
  }
  person.clip(kind, rows, { repeats: true });
}

const kiln = Object.freeze({
  eye,
  hull,
  pull,
  sole,
  path,
  press: traced(press),
  relief: traced(ridges),
  sections: traced(sections),
  through: traced(through),
  hair,
  layer: clothes,
  gather,
  bone: (from: P, to: P) => new Bone(from, to),
  chain,
  sheet: (edge: number[][], ink: Ink, how?: Parameters<typeof sheetMesh>[1]) =>
    new Piece(sheetMesh(edge, how), ink),
  card,
  scatter,
  loft,
  emboss,
  panel: (surface: Loft, ink?: Ink, options?: Parameters<typeof pressed>[1]) =>
    new Piece(pressed(surface, options), ink),
  within: (sheet: Loft, ...lines: (Outline | Outline[])[]) => region(sheet, true, lines),
  plate,
  tube,
  coil,
  outline,
  circle,
  around,
  aim,
  another: (v: Piece | Field) => copyTree(v, false),
  mirrored: (v: Piece | Field, { uneven = 0 } = {}) => copyTree(v, true, uneven),
  mesh,
  random,
  place: (p: P) => new Place(vec(p)),
  ball,
  egg: traced(egg),
  limb: traced(limb),
  strand: traced(strand),
  branch: traced(branch),
  soft,
  blend: traced(blend),
  grow: traced(grow),
  without: (subject: Loft | Field, ...others: (Outline | Outline[] | Field | { soft: number })[]) =>
    subject instanceof Loft
      ? region(subject, false, others as (Outline | Outline[])[])
      : traced(without)(subject, ...(others as (Field | { soft: number })[])),
  outermost,
  wrap,
  turned,
  paint,
  mix,
  smoothstep,
  part: () => new Piece(),
  box,
  bar,
  rod,
  ring,
  centred,
  spread,
});
export const engine = {
  mark: (file: string, line: number) => {
    sides.clear();
    source = { file, line };
  },
  label: (name: string, value: unknown) => {
    namePaint(name, value);
    if (value instanceof Piece && !value.explicit) value.name = name;
    if (Array.isArray(value)) {
      const base = name.replace(/s$/, '');
      for (let i = 0; i < value.length; i++) {
        const item = value[i];
        if (item instanceof Piece && !item.name) item.name = `${base} ${i + 1}`;
      }
    }
    return value;
  },
  packages: Object.assign(Object.create(null), {
    kiln,
    'kiln/looks': looks,
    'kiln/people': Object.freeze({
      body,
      head,
      hair,
      eye,
      pull,
      arm: separateArm,
      hand: (v?: Proportions) => detached(v)('palm'),
      foot: (v?: Proportions) => detached(v)('foot'),
      idle: (person: Actor, v?: Gait) => gait(person, 'idle', v),
      walk: (person: Actor, v?: Gait) => gait(person, 'walk', v),
      run: (person: Actor, v?: Gait) => gait(person, 'run', v),
    }),
    three: Object.freeze({ ...available }),
    'fastnoise-lite': Object.freeze({ default: FastNoiseLite }),
    'simplex-noise': Object.freeze({ createNoise2D, createNoise3D, createNoise4D }),
  }),
  finish,
};
