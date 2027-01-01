declare class Vector2 {
  constructor(x?: number, y?: number);
  x: number;
  y: number;
  set(x: number, y: number): this;
  setScalar(s: number): this;
  clone(): Vector2;
  copy(v: Vector2): this;
  add(v: Vector2): this;
  addVectors(a: Vector2, b: Vector2): this;
  addScaledVector(v: Vector2, s: number): this;
  addScalar(s: number): this;
  sub(v: Vector2): this;
  subVectors(a: Vector2, b: Vector2): this;
  subScalar(s: number): this;
  multiply(v: Vector2): this;
  multiplyScalar(s: number): this;
  divideScalar(s: number): this;
  dot(v: Vector2): number;
  length(): number;
  lengthSq(): number;
  normalize(): this;
  setLength(length: number): this;
  lerp(v: Vector2, t: number): this;
  lerpVectors(a: Vector2, b: Vector2, t: number): this;
  toArray(): [number, number];
  fromArray(values: ArrayLike<number>, offset?: number): this;
  fromBufferAttribute(buffer: BufferAttribute, index: number): this;
  equals(v: Vector2): boolean;
  min(v: Vector2): this;
  max(v: Vector2): this;
  negate(): this;
  distanceTo(v: Vector2): number;
  distanceToSquared(v: Vector2): number;
  angleTo(v: Vector2): number;
  rotateAround(center: Vector2, angle: number): this;
  cross(v: Vector2): number;
}
export class Vector3 {
  constructor(x?: number, y?: number, z?: number);
  x: number;
  y: number;
  z: number;
  set(x: number, y: number, z: number): this;
  setScalar(s: number): this;
  clone(): Vector3;
  copy(v: Vector3): this;
  add(v: Vector3): this;
  addVectors(a: Vector3, b: Vector3): this;
  addScaledVector(v: Vector3, s: number): this;
  addScalar(s: number): this;
  sub(v: Vector3): this;
  subVectors(a: Vector3, b: Vector3): this;
  subScalar(s: number): this;
  multiply(v: Vector3): this;
  multiplyScalar(s: number): this;
  divideScalar(s: number): this;
  dot(v: Vector3): number;
  length(): number;
  lengthSq(): number;
  normalize(): this;
  setLength(length: number): this;
  lerp(v: Vector3, t: number): this;
  lerpVectors(a: Vector3, b: Vector3, t: number): this;
  toArray(): [number, number, number];
  fromArray(values: ArrayLike<number>, offset?: number): this;
  fromBufferAttribute(buffer: BufferAttribute, index: number): this;
  equals(v: Vector3): boolean;
  min(v: Vector3): this;
  max(v: Vector3): this;
  negate(): this;
  distanceTo(v: Vector3): number;
  distanceToSquared(v: Vector3): number;
  angleTo(v: Vector3): number;
  cross(v: Vector3): this;
  crossVectors(a: Vector3, b: Vector3): this;
  applyAxisAngle(axis: Vector3, angle: number): this;
  applyEuler(e: Euler): this;
  applyQuaternion(q: Quaternion): this;
  applyMatrix4(m: Matrix4): this;
  applyMatrix3(m: Matrix3): this;
  transformDirection(m: Matrix4): this;
  projectOnPlane(normal: Vector3): this;
  setFromSphericalCoords(r: number, phi: number, theta: number): this;
}
export class Vector4 {
  constructor(x?: number, y?: number, z?: number, w?: number);
  x: number;
  y: number;
  z: number;
  w: number;
  set(x: number, y: number, z: number, w: number): this;
  setScalar(s: number): this;
  clone(): Vector4;
  copy(v: Vector4): this;
  add(v: Vector4): this;
  addVectors(a: Vector4, b: Vector4): this;
  addScaledVector(v: Vector4, s: number): this;
  addScalar(s: number): this;
  sub(v: Vector4): this;
  subVectors(a: Vector4, b: Vector4): this;
  subScalar(s: number): this;
  multiply(v: Vector4): this;
  multiplyScalar(s: number): this;
  divideScalar(s: number): this;
  dot(v: Vector4): number;
  length(): number;
  lengthSq(): number;
  normalize(): this;
  setLength(length: number): this;
  lerp(v: Vector4, t: number): this;
  lerpVectors(a: Vector4, b: Vector4, t: number): this;
  toArray(): [number, number, number, number];
  fromArray(values: ArrayLike<number>, offset?: number): this;
  fromBufferAttribute(buffer: BufferAttribute, index: number): this;
  equals(v: Vector4): boolean;
  min(v: Vector4): this;
  max(v: Vector4): this;
  negate(): this;

  applyMatrix4(m: Matrix4): this;
}
export const MathUtils: {
  clamp(x: number, min: number, max: number): number;
  degToRad(degrees: number): number;
  radToDeg(radians: number): number;
  lerp(a: number, b: number, t: number): number;
  inverseLerp(a: number, b: number, x: number): number;
  mapLinear(x: number, a: number, b: number, c: number, d: number): number;
  pingpong(x: number, length?: number): number;
  euclideanModulo(n: number, m: number): number;
  damp(x: number, y: number, lambda: number, dt: number): number;
};
declare class Matrix {
  elements: number[];
  identity(): this;
  copy(m: this): this;
  clone(): this;
  invert(): this;
  transpose(): this;
  multiply(m: this): this;
  premultiply(m: this): this;
  determinant(): number;
}
export class Matrix3 extends Matrix {
  getNormalMatrix(m: Matrix4): this;
  setFromMatrix4(m: Matrix4): this;
}
export class Matrix4 extends Matrix {
  makeRotationAxis(axis: Vector3, angle: number): this;
  makeRotationX(a: number): this;
  makeRotationY(a: number): this;
  makeRotationZ(a: number): this;
  makeBasis(x: Vector3, y: Vector3, z: Vector3): this;
  makeTranslation(x: number, y: number, z: number): this;
  makeScale(x: number, y: number, z: number): this;
  setPosition(v: Vector3): this;
  setPosition(x: number, y: number, z: number): this;
  compose(p: Vector3, q: Quaternion, s: Vector3): this;
  decompose(p: Vector3, q: Quaternion, s: Vector3): this;
}
export class Euler {
  constructor(x?: number, y?: number, z?: number, order?: string);
  x: number;
  y: number;
  z: number;
  order: string;
  set(x: number, y: number, z: number, order?: string): this;
  setFromQuaternion(q: Quaternion, order?: string): this;
}
export class Quaternion {
  toArray(): [number, number, number, number];
  constructor(x?: number, y?: number, z?: number, w?: number);
  x: number;
  y: number;
  z: number;
  w: number;
  set(x: number, y: number, z: number, w: number): this;
  identity(): this;
  normalize(): this;
  copy(q: Quaternion): this;
  clone(): Quaternion;
  invert(): this;
  setFromAxisAngle(a: Vector3, angle: number): this;
  setFromRotationMatrix(m: Matrix4): this;
  setFromUnitVectors(a: Vector3, b: Vector3): this;
  setFromEuler(e: Euler): this;
  multiply(q: Quaternion): this;
  premultiply(q: Quaternion): this;
  slerp(q: Quaternion, t: number): this;
  angleTo(q: Quaternion): number;
}
declare class Bounds<V> {
  constructor(min?: V, max?: V);
  min: V;
  max: V;
  getSize(target: V): V;
  getCenter(target: V): V;
  setFromPoints(points: V[]): this;
  expandByPoint(p: V): this;
  containsPoint(p: V): boolean;
  distanceToPoint(p: V): number;
  clone(): this;
}
export class Box2 extends Bounds<Vector2> {}
export class Box3 extends Bounds<Vector3> {
  applyMatrix4(m: Matrix4): this;
  intersectsBox(box: Box3): boolean;
}
export class Sphere {
  constructor(center?: Vector3, radius?: number);
  center: Vector3;
  radius: number;
  containsPoint(p: Vector3): boolean;
}
export class Plane {
  constructor(normal?: Vector3, constant?: number);
  normal: Vector3;
  constant: number;
  distanceToPoint(p: Vector3): number;
  setFromCoplanarPoints(a: Vector3, b: Vector3, c: Vector3): this;
}
export class Line3 {
  constructor(start?: Vector3, end?: Vector3);
  start: Vector3;
  end: Vector3;
  distance(): number;
  at(t: number, out: Vector3): Vector3;
}
export class Triangle {
  constructor(a?: Vector3, b?: Vector3, c?: Vector3);
  a: Vector3;
  b: Vector3;
  c: Vector3;
  getArea(): number;
  getNormal(out: Vector3): Vector3;
  closestPointToPoint(point: Vector3, out: Vector3): Vector3;
}
export class Ray {
  constructor(origin?: Vector3, direction?: Vector3);
  origin: Vector3;
  direction: Vector3;
  at(t: number, out: Vector3): Vector3;
  intersectTriangle(a: Vector3, b: Vector3, c: Vector3, cull: boolean, out: Vector3): Vector3 | null;
}
export class Spherical {
  constructor(radius?: number, phi?: number, theta?: number);
  radius: number;
  phi: number;
  theta: number;
  setFromVector3(v: Vector3): this;
}
export class Cylindrical {
  constructor(radius?: number, theta?: number, y?: number);
  radius: number;
  theta: number;
  y: number;
  setFromVector3(v: Vector3): this;
}
export class Curve<V extends Vector2 | Vector3> {
  getPoint(t: number, target?: V): V;
  getPointAt(t: number, target?: V): V;
  getTangent(t: number, target?: V): V;
  getTangentAt(t: number, target?: V): V;
  getPoints(n?: number): V[];
  getSpacedPoints(n?: number): V[];
  getLength(): number;
}
export class CurvePath<V extends Vector2 | Vector3> extends Curve<V> {
  add(c: Curve<V>): void;
  curves: Curve<V>[];
  closePath(): void;
}
export class Path extends CurvePath<Vector2> {
  constructor(points?: Vector2[]);
  moveTo(x: number, y: number): this;
  lineTo(x: number, y: number): this;
  quadraticCurveTo(x1: number, y1: number, x: number, y: number): this;
  bezierCurveTo(x1: number, y1: number, x2: number, y2: number, x: number, y: number): this;
  absarc(x: number, y: number, r: number, start: number, end: number, clockwise?: boolean): this;
}
export class Shape extends Path {
  holes: Path[];
}
export class CatmullRomCurve3 extends Curve<Vector3> {
  constructor(
    points?: Vector3[],
    closed?: boolean,
    type?: 'centripetal' | 'chordal' | 'catmullrom',
    tension?: number,
  );
  points: Vector3[];
  closed: boolean;
  tension: number;
}
export class EllipseCurve extends Curve<Vector2> {
  constructor(
    x?: number,
    y?: number,
    rx?: number,
    ry?: number,
    start?: number,
    end?: number,
    clockwise?: boolean,
    rotation?: number,
  );
}
export class ArcCurve extends Curve<Vector2> {
  constructor(x?: number, y?: number, r?: number, start?: number, end?: number, clockwise?: boolean);
}
export class SplineCurve extends Curve<Vector2> {
  constructor(points?: Vector2[]);
}
export class LineCurve extends Curve<Vector2> {
  constructor(p0?: Vector2, p1?: Vector2);
}
export class QuadraticBezierCurve extends Curve<Vector2> {
  constructor(p0?: Vector2, p1?: Vector2, p2?: Vector2);
}
export class CubicBezierCurve extends Curve<Vector2> {
  constructor(p0?: Vector2, p1?: Vector2, p2?: Vector2, p3?: Vector2);
}
export class LineCurve3 extends Curve<Vector3> {
  constructor(p0?: Vector3, p1?: Vector3);
}
export class QuadraticBezierCurve3 extends Curve<Vector3> {
  constructor(p0?: Vector3, p1?: Vector3, p2?: Vector3);
}
export class CubicBezierCurve3 extends Curve<Vector3> {
  constructor(p0?: Vector3, p1?: Vector3, p2?: Vector3, p3?: Vector3);
}
type Packed =
  | Float32Array
  | Uint16Array
  | Uint32Array
  | Int16Array
  | Int32Array
  | Int8Array
  | Uint8Array
  | Float64Array
  | Uint8ClampedArray;
export class BufferAttribute {
  constructor(array: Packed, itemSize: number, normalized?: boolean);
  array: Packed;
  itemSize: number;
  count: number;
  needsUpdate: boolean;
  getX(i: number): number;
  getY(i: number): number;
  getZ(i: number): number;
  getW(i: number): number;
  setXYZ(i: number, x: number, y: number, z: number): this;
  setXY(i: number, x: number, y: number): this;
}
export class Float32BufferAttribute extends BufferAttribute {
  constructor(data: ArrayLike<number> | number, itemSize: number, normalized?: boolean);
}
export class Uint16BufferAttribute extends BufferAttribute {
  constructor(data: ArrayLike<number> | number, itemSize: number, normalized?: boolean);
}
export class Uint32BufferAttribute extends BufferAttribute {
  constructor(data: ArrayLike<number> | number, itemSize: number, normalized?: boolean);
}
export class BufferGeometry {
  readonly isBufferGeometry: true;
  attributes: Record<string, BufferAttribute>;
  index: BufferAttribute | null;
  setAttribute(name: string, attr: BufferAttribute): this;
  getAttribute(name: string): BufferAttribute;
  setIndex(i: number[] | BufferAttribute | null): this;
  computeVertexNormals(): void;
  computeBoundingBox(): void;
  boundingBox: Box3 | null;
  clone(): this;
  toNonIndexed(): BufferGeometry;
  translate(x: number, y: number, z: number): this;
  rotateX(a: number): this;
  rotateY(a: number): this;
  rotateZ(a: number): this;
  scale(x: number, y: number, z: number): this;
  applyMatrix4(m: Matrix4): this;
  center(): this;
}
export class BoxGeometry extends BufferGeometry {
  constructor(
    width?: number,
    height?: number,
    depth?: number,
    widthSegments?: number,
    heightSegments?: number,
    depthSegments?: number,
  );
}
export class CapsuleGeometry extends BufferGeometry {
  constructor(
    radius?: number,
    height?: number,
    capSegments?: number,
    radialSegments?: number,
    heightSegments?: number,
  );
}
export class CircleGeometry extends BufferGeometry {
  constructor(radius?: number, segments?: number, thetaStart?: number, thetaLength?: number);
}
export class ConeGeometry extends BufferGeometry {
  constructor(
    radius?: number,
    height?: number,
    radialSegments?: number,
    heightSegments?: number,
    openEnded?: boolean,
    thetaStart?: number,
    thetaLength?: number,
  );
}
export class CylinderGeometry extends BufferGeometry {
  constructor(
    radiusTop?: number,
    radiusBottom?: number,
    height?: number,
    radialSegments?: number,
    heightSegments?: number,
    openEnded?: boolean,
    thetaStart?: number,
    thetaLength?: number,
  );
}
export class DodecahedronGeometry extends BufferGeometry {
  constructor(radius?: number, detail?: number);
}
export class IcosahedronGeometry extends BufferGeometry {
  constructor(radius?: number, detail?: number);
}
export class OctahedronGeometry extends BufferGeometry {
  constructor(radius?: number, detail?: number);
}
export class PlaneGeometry extends BufferGeometry {
  constructor(width?: number, height?: number, widthSegments?: number, heightSegments?: number);
}
export class RingGeometry extends BufferGeometry {
  constructor(
    innerRadius?: number,
    outerRadius?: number,
    thetaSegments?: number,
    phiSegments?: number,
    thetaStart?: number,
    thetaLength?: number,
  );
}
export class SphereGeometry extends BufferGeometry {
  constructor(
    radius?: number,
    widthSegments?: number,
    heightSegments?: number,
    phiStart?: number,
    phiLength?: number,
    thetaStart?: number,
    thetaLength?: number,
  );
}
export class TetrahedronGeometry extends BufferGeometry {
  constructor(radius?: number, detail?: number);
}
export class TorusGeometry extends BufferGeometry {
  constructor(
    radius?: number,
    tube?: number,
    radialSegments?: number,
    tubularSegments?: number,
    arc?: number,
  );
}
export class TorusKnotGeometry extends BufferGeometry {
  constructor(
    radius?: number,
    tube?: number,
    tubularSegments?: number,
    radialSegments?: number,
    p?: number,
    q?: number,
  );
}
export class LatheGeometry extends BufferGeometry {
  constructor(points?: Vector2[], segments?: number, start?: number, length?: number);
}
export class PolyhedronGeometry extends BufferGeometry {
  constructor(vertices?: number[], indices?: number[], radius?: number, detail?: number);
}
export class TubeGeometry extends BufferGeometry {
  constructor(
    path?: Curve<Vector3>,
    segments?: number,
    radius?: number,
    radial?: number,
    closed?: boolean,
  );
}
export class ShapeGeometry extends BufferGeometry {
  constructor(shapes?: Shape | Shape[], curveSegments?: number);
}
export class ExtrudeGeometry extends BufferGeometry {
  constructor(
    shapes?: Shape | Shape[],
    options?: {
      depth?: number;
      steps?: number;
      curveSegments?: number;
      bevelEnabled?: boolean;
      bevelThickness?: number;
      bevelSize?: number;
      bevelSegments?: number;
      bevelOffset?: number;
      extrudePath?: Curve<Vector3>;
    },
  );
}

// Keep the shared declarations for matrix and bounds methods private.
export { Vector2 };
