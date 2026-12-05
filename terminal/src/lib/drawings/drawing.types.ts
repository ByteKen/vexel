import type { OrderSide, SymbolCode, Timeframe } from '@/lib/market/market.types';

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
  | 'fib'
  | 'rectangle'
  | 'order-block'
  | 'fvg'
  | 'long-position'
  | 'short-position'
  | 'position-rr'
  | 'price-range'
  | 'date-range'
  | 'date-price-range'
  | 'brush'
  | 'highlighter'
  | 'text'
  | 'callout'
  | 'measure';

export type LineStrokeStyle = 'solid' | 'dashed' | 'dotted';

export type BoxHandleId = 'tl' | 'tr' | 'bl' | 'br' | 'top' | 'bottom' | 'left' | 'right';

export type HandleId = 'body' | 'p1' | 'p2' | 'sl' | 'tp' | BoxHandleId;

export interface ChartPoint {
  time: number; // UTC unix seconds (supports projected future timestamps)
  price: number;
}

export interface ScreenPoint {
  x: number;
  y: number;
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
  color: string;
  opacity: number;
  lineWidth: number;
  lineStyle: LineStrokeStyle;
  extendRight: boolean;
  label: string;
  locked: boolean;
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
