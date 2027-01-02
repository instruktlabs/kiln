export type V = [number, number, number];
export type Pair = [number, number];
export interface Shape {
  targets?: Record<string, number[]>;
  normalTargets?: Record<string, number[]>;
  skin?: { joints: number[]; weights: number[]; bones: number[] };
  colors?: number[];
  wind?: number[];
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
  mask?: number;
  name?: string;
  flat?: boolean;
  coat?: number;
  fuzz?: number;
  seeThrough?: number;
  occlusion?: boolean;
  color: string;
  sheet?: {
    height?: number;
    size: number;
    rgb: string | number[];
    normal?: string | number[];
    orm?: string | number[];
  };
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
export type Shaft = { id: number; at: V; axis: V; turns: Pair };
export interface Mechanism {
  joints: { a: number; b: number; at: V; axis?: V; kind: 'slide' | 'pin' | 'ball' }[];
  drives: { id: number; at: V; toward: V; by: Pair; also: Shaft[] }[];
  spins: Shaft[];
}
export interface RecordData {
  clips?: {
    name: string;
    times: number[];
    tracks: { id: number; translations: number[]; rotations: number[] }[];
    samples?: {
      id: number;
      path: 'translation' | 'rotation' | 'weights';
      times: number[];
      values: number[];
    }[];
    options: object;
  }[];
  sway?: { top: number; boughs: number; leaves: number };
  mechanism?: Mechanism;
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
