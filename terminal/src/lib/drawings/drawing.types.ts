import type { OrderSide, SymbolCode, Timeframe } from '@/lib/market/market.types';
import type { FibConfig } from './fib.types';

export type DrawingKind =
  | 'trendline'
  | 'ray'
  | 'extended-line'
  | 'horizontal'
  | 'horizontal-ray'
  | 'vertical'
  | 'cross-line'
  | 'parallel-channel'
  | 'arrow'
  | 'arrow-marker'
  | 'arrow-mark-up'
  | 'arrow-mark-down'
  | 'fib'
  | 'fib-extension'
  | 'fib-channel'
  | 'fib-time-zone'
  | 'fib-speed-fan'
  | 'fib-trend-time'
  | 'fib-circles'
  | 'fib-spiral'
  | 'fib-arcs'
  | 'fib-wedge'
  | 'pitchfan'
  | 'gann-box'
  | 'gann-square-fixed'
  | 'gann-square'
  | 'gann-fan'
  | 'rectangle'
  | 'rotated-rectangle'
  | 'path'
  | 'circle'
  | 'ellipse'
  | 'polyline'
  | 'triangle'
  | 'arc'
  | 'curve'
  | 'double-curve'
  | 'order-block'
  | 'fvg'
  | 'long-position'
  | 'short-position'
  | 'position-rr'
  | 'forecast'
  | 'bars-pattern'
  | 'ghost-feed'
  | 'sector'
  | 'anchored-vwap'
  | 'frvp'
  | 'anchored-vp'
  | 'price-range'
  | 'date-range'
  | 'date-price-range'
  | 'brush'
  | 'highlighter'
  | 'text'
  | 'callout'
  | 'emoji'
  | 'measure';

export type LineStrokeStyle = 'solid' | 'dashed' | 'dotted';
export type LabelAlignH = 'left' | 'center' | 'right';
export type LabelAlignV = 'top' | 'middle' | 'bottom';

export type BoxHandleId = 'tl' | 'tr' | 'bl' | 'br' | 'top' | 'bottom' | 'left' | 'right';

export type HandleId = 'body' | 'p1' | 'p2' | 'sl' | 'tp' | 'rotate' | BoxHandleId | `pt:${number}`;

export interface ChartPoint {
  time: number; // UTC unix seconds (supports projected future timestamps)
  price: number;
}

export interface ScreenPoint {
  x: number;
  y: number;
}

export interface PatternBar {
  o: number; // normalized 0..1 within captured [minLow, maxHigh]
  h: number;
  l: number;
  c: number;
}

export interface VolumeProfileStyleConfig {
  rows: number;
  valueAreaPct: number;
  upColor: string;
  downColor: string;
  pocColor: string;
  vaLineColor: string;
  showPoc: boolean;
  showVaLines: boolean;
  showVaShade: boolean;
}

export interface PositionStyleConfig {
  tpColor: string;
  slColor: string;
  entryColor: string;
  zoneOpacity: number;
  showTrail: boolean;
  defaultRr: number;
}

export interface DrawingItem {
  id: string;
  symbol: SymbolCode;
  timeframe: Timeframe;
  kind: DrawingKind;
  p1: ChartPoint;
  p2?: ChartPoint;
  slPrice?: number;
  tpPrice?: number;
  path?: ChartPoint[];
  closed?: boolean;
  patternBars?: PatternBar[];
  fibConfig?: FibConfig;
  vpConfig?: VolumeProfileStyleConfig;
  positionConfig?: PositionStyleConfig;
  visibleTimeframes?: Timeframe[];
  color: string;
  opacity: number;
  lineWidth: number;
  lineStyle: LineStrokeStyle;
  extendRight: boolean;
  label: string;
  labelAlignH?: LabelAlignH;
  labelAlignV?: LabelAlignV;
  labelBg?: boolean;
  emojiSize?: number;
  emojiRotation?: number;
  fontSize?: number;
  fontBold?: boolean;
  fontItalic?: boolean;
  locked: boolean;
  hidden?: boolean;
  groupId?: string;
  pinnedToAgent: boolean;
  createdAtMs: number;
}

export interface TradeHistoryRecord {
  id: string;
  symbol: SymbolCode;
  side: OrderSide;
  lots: number;
  entry: number;
  exit: number;
  realizedPnl: number;
  rMultiple: number;
  closedAtUtc: string;
  note?: string;
}

export type JournalOutcome = 'OPEN' | 'WIN' | 'LOSS' | 'BE' | 'MISSED';

export interface JournalEntry {
  id: string;
  symbol: SymbolCode;
  timeframe: Timeframe;
  tag: string;
  grade: 'A+' | 'A' | 'B' | 'C';
  bias: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  note: string;
  pinnedDrawings: number;
  createdAtUtc: string;
  title?: string;
  outcome?: JournalOutcome;
  screenshotDataUrl?: string;
  updatedAtUtc?: string;
}

export interface GhostOrderLine {
  id: string;
  symbol: SymbolCode;
  side: OrderSide;
  lots: number;
  price: number;
  createdAtMs: number;
}

export interface WorkspacePersistedSnapshot {
  drawings: DrawingItem[];
  history: TradeHistoryRecord[];
  journal: JournalEntry[];
}

export const DRAWING_SWATCHES = [
  '#ffffff',
  '#9a9a9a',
  '#089981',
  '#f23645',
  '#2962ff',
  '#e5b84b',
] as const;

export const FIB_RATIOS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1] as const;
