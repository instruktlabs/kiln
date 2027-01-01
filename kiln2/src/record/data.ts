export type V = [number, number, number];
export type Pair = [number, number];
export interface Shape {
  box?: boolean;
  ball?: number;
  wrapClearance?: number;
  uv?: number[];
  tangents?: number[];
  ring?: Pair;
  rod?: number;
  positions: number[];
  normals: number[];
  indices: number[];
}
export interface Finish {
  flat?: boolean;
  coat?: number;
  fuzz?: number;
  seeThrough?: number;
  occlusion?: boolean;
  color: string;
  sheet?: { size: number; rgb: number[]; normal?: number[]; orm?: number[] };
  rough?: number;
  metal?: number;
}
export interface Source {
  file: string;
  line: number;
}
export interface Thing {
  source: Source;
  name: string;
  parent: number;
  matrix: number[];
  shape?: number;
  surface?: number;
}
export interface RecordData {
  use?: { close?: number; seen?: number; triangles?: number; megabytes?: number };
  levels?: { name: string; distance: number }[];
  draft: boolean;
  shapes: Shape[];
  surfaces: Finish[];
  things: Thing[];
  moves: { pins: number[]; id: number; pivot: V; axis: V; degrees: number }[];
  intos: { id: number; targets: number[] }[];
  clears: { a: number[]; b: number[]; gap: number }[];
  joins: { a: number; b: number; fitted?: boolean; surface?: boolean }[];
  unused: { name: string; source: Source }[];
  stated: unknown[];
}
