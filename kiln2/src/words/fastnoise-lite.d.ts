export default class FastNoiseLite {
  constructor(seed?: number);
  static readonly NoiseType: {
    readonly OpenSimplex2: 'OpenSimplex2';
    readonly OpenSimplex2S: 'OpenSimplex2S';
    readonly Cellular: 'Cellular';
    readonly Perlin: 'Perlin';
    readonly ValueCubic: 'ValueCubic';
    readonly Value: 'Value';
  };
  static readonly RotationType3D: {
    readonly None: 'None';
    readonly ImproveXYPlanes: 'ImproveXYPlanes';
    readonly ImproveXZPlanes: 'ImproveXZPlanes';
  };
  static readonly FractalType: {
    readonly None: 'None';
    readonly FBm: 'FBm';
    readonly Ridged: 'Ridged';
    readonly PingPong: 'PingPong';
    readonly DomainWarpProgressive: 'DomainWarpProgressive';
    readonly DomainWarpIndependent: 'DomainWarpIndependent';
  };
  static readonly CellularDistanceFunction: {
    readonly Euclidean: 'Euclidean';
    readonly EuclideanSq: 'EuclideanSq';
    readonly Manhattan: 'Manhattan';
    readonly Hybrid: 'Hybrid';
  };
  static readonly CellularReturnType: {
    readonly CellValue: 'CellValue';
    readonly Distance: 'Distance';
    readonly Distance2: 'Distance2';
    readonly Distance2Add: 'Distance2Add';
    readonly Distance2Sub: 'Distance2Sub';
    readonly Distance2Mul: 'Distance2Mul';
    readonly Distance2Div: 'Distance2Div';
  };
  static readonly DomainWarpType: {
    readonly OpenSimplex2: 'OpenSimplex2';
    readonly OpenSimplex2Reduced: 'OpenSimplex2Reduced';
    readonly BasicGrid: 'BasicGrid';
  };
  static readonly TransformType3D: {
    readonly None: 'None';
    readonly ImproveXYPlanes: 'ImproveXYPlanes';
    readonly ImproveXZPlanes: 'ImproveXZPlanes';
    readonly DefaultOpenSimplex2: 'DefaultOpenSimplex2';
  };
  SetSeed(v: number): void;
  SetFrequency(v: number): void;
  SetNoiseType(v: (typeof FastNoiseLite)['NoiseType'][keyof (typeof FastNoiseLite)['NoiseType']]): void;
  SetRotationType3D(
    v: (typeof FastNoiseLite)['RotationType3D'][keyof (typeof FastNoiseLite)['RotationType3D']],
  ): void;
  SetFractalType(
    v: (typeof FastNoiseLite)['FractalType'][keyof (typeof FastNoiseLite)['FractalType']],
  ): void;
  SetFractalOctaves(v: number): void;
  SetFractalLacunarity(v: number): void;
  SetFractalGain(v: number): void;
  SetFractalWeightedStrength(v: number): void;
  SetFractalPingPongStrength(v: number): void;
  SetCellularDistanceFunction(
    v: (typeof FastNoiseLite)['CellularDistanceFunction'][keyof (typeof FastNoiseLite)['CellularDistanceFunction']],
  ): void;
  SetCellularReturnType(
    v: (typeof FastNoiseLite)['CellularReturnType'][keyof (typeof FastNoiseLite)['CellularReturnType']],
  ): void;
  SetCellularJitter(v: number): void;
  SetDomainWarpType(
    v: (typeof FastNoiseLite)['DomainWarpType'][keyof (typeof FastNoiseLite)['DomainWarpType']],
  ): void;
  SetDomainWarpAmp(v: number): void;
  GetNoise(x: number, y: number, z?: number): number;
  DomainWrap(coord: { x: number; y: number; z?: number }): void;
}
