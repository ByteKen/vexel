import type { LineStrokeStyle } from '@/lib/drawings/drawing.types';
import type { OrderSide, SymbolCode, Timeframe } from '@/lib/market/market.types';

export interface AiTimeWindow {
  startTime: number;
  endTime: number;
  label: string;
}

export interface AiPriceLevel {
  price: number;
  label: string;
  kind: 'support' | 'resistance' | 'liquidity' | 'trigger';
  startTime?: number | null;
  timeframe?: string | null;
}

export interface AiPriceZone {
  startTime: number;
  endTime: number;
  low: number;
  high: number;
  label: string;
  kind: 'demand' | 'supply' | 'fvg' | 'poi';
  timeframe?: string | null;
}

export interface AiPathPoint {
  time: number;
  price: number;
}

export interface AiScenarioPath {
  points: AiPathPoint[];
  label: string;
  tone: 'bull' | 'bear' | 'neutral';
}

export type AiExtraDrawingKind =
  | 'frvp' | 'anchored-vp' | 'anchored-vwap'
  | 'trendline' | 'ray' | 'extended-line' | 'horizontal' | 'horizontal-ray' | 'vertical' | 'cross-line'
  | 'arrow' | 'arrow-mark-up' | 'arrow-mark-down'
  | 'parallel-channel' | 'fib' | 'fib-extension' | 'forecast'
  | 'price-range' | 'date-price-range'
  | 'circle' | 'ellipse' | 'triangle' | 'polyline'
  | 'callout' | 'text';

export interface AiExtraDrawing {
  kind: AiExtraDrawingKind;
  p1: AiPathPoint;
  p2?: AiPathPoint | null;
  p3?: AiPathPoint | null;
  points?: AiPathPoint[] | null;
  channelPrice?: number | null;
  label?: string;
  timeframe?: string | null;
  color?: string | null;
  lineStyle?: LineStrokeStyle | null;
  extendRight?: boolean;
  closed?: boolean;
}

export interface AiTradeBox {
  side: OrderSide;
  orderType: 'LIMIT' | 'STOP' | 'MARKET';
  entry: number;
  sl: number;
  tp: number;
  lots: number;
  riskReward: number;
  startTime: number;
  endTime: number;
  citedIds?: string[];
  groundingVerified?: boolean;
}

export interface AiChartPlan {
  id: string;
  symbol: SymbolCode;
  timeframe: Timeframe;
  title: string;
  bias: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
  verdict: 'SETUP' | 'WAIT' | 'NO_SETUP';
  summary: string;
  bullCase?: string | null;
  bearCase?: string | null;
  timeWindow?: AiTimeWindow | null;
  levels: AiPriceLevel[];
  zones: AiPriceZone[];
  paths: AiScenarioPath[];
  drawings?: AiExtraDrawing[];
  tradeBox?: AiTradeBox | null;
  replaceExisting?: boolean;
  createdAtUtc: string;
}

export interface PlanConvertOptions {
  anchorTime: number;
  stepSec?: number;
  fallbackHigh?: number;
  fallbackLow?: number;
  nowMs?: number;
}

export { aiChartPlanToDrawings, getSymbolAiDrawingIds, resolveReplacedAiDrawingIds } from './ai-chart-plan-convert';
