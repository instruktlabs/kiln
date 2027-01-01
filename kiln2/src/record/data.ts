export type V = [number, number, number];
export type Pair = [number, number];
export interface Shape {
  box?: boolean;
  positions: number[];
  normals: number[];
  indices: number[];
}
export interface Finish {
  color: string;
  rough?: number;
  metal?: number;
}
export interface Thing {
  name: string;
  parent: number;
  matrix: number[];
  shape?: number;
  surface?: number;
}
export interface RecordData {
  draft: boolean;
  shapes: Shape[];
  surfaces: Finish[];
  things: Thing[];
  moves: { id: number; pivot: V; axis: V; degrees: number }[];
  intos: { id: number; targets: number[] }[];
  clears: { a: number[]; b: number[]; gap: number }[];
  joins: unknown[];
  stated: unknown[];
}
