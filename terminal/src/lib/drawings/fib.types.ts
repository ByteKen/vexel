import type { LineStrokeStyle } from './drawing.types';

export interface FibLevelConfig {
  ratio: number;
  color: string;
  enabled: boolean;
}

export type FibExtendMode = 'none' | 'left' | 'right' | 'both';
export type FibLabelFormat = 'values' | 'percent' | 'none';
export type FibLabelAlign = 'left' | 'center' | 'right';

export interface FibConfig {
  showTrendLine: boolean;
  trendLineColor: string;
  trendLineStyle: LineStrokeStyle;
  levelsLineStyle: LineStrokeStyle;
  levelsLineWidth: number;
  extendMode: FibExtendMode;
  levels: FibLevelConfig[];
  showBackground: boolean;
  backgroundOpacity: number;
  reverse: boolean;
  showPrices: boolean;
  labelFormat: FibLabelFormat;
  labelAlign: FibLabelAlign;
  showLabels: boolean;
}

export interface FibTemplate {
  id: string;
  name: string;
  config: FibConfig;
  builtIn?: boolean;
}

export const FIB_EXTEND_OPTIONS: ReadonlyArray<{ value: FibExtendMode; label: string }> = [
  { value: 'none', label: "Don't extend" },
  { value: 'left', label: 'Extend left' },
  { value: 'right', label: 'Extend right' },
  { value: 'both', label: 'Extend both' },
];

export const FIB_COLOR_PALETTE = [
  '#ffffff', '#d1d4dc', '#9598a1', '#787b86', '#5d606b', '#363a45',
  '#f23645', '#ff5252', '#ff9800', '#e5b84b', '#fbc02d', '#8d6e63',
  '#4caf50', '#089981', '#26a69a', '#00bcd4', '#2962ff', '#5c6bc0',
  '#7e57c2', '#9c27b0', '#e91e63', '#880e4f', '#1b5e20', '#0d47a1',
] as const;
