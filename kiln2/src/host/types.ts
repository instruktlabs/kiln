export interface Job {
  entry: string;
  files: Record<string, string>;
  sizes?: Record<string, unknown>;
  steps?: number;
  draft?: boolean;
}
export interface View {
  from?: [number, number, number];
  cut?: { axis: 'x' | 'y' | 'z'; at: number };
  light?: 'sun' | 'side' | 'flat' | 'stripes';
  clay?: boolean;
  squares?: boolean;
  ground?: 'dark' | 'light';
}
