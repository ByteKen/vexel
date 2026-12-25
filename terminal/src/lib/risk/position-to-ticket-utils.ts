import { calculateRiskMetrics, roundLots } from './risk-utils';
import type { DrawingItem, DrawingKind } from '@/lib/drawings/drawing.types';
import type { OrderSide, OrderType, SymbolSpec } from '@/lib/market/market.types';
import type { TicketPreset } from '@/stores/workspace-actions-utils';

export interface LiveQuoteRef {
  bid: number;
  ask: number;
  mid: number;
}

export interface PositionTicketPlan {
  preset: TicketPreset;
  riskReward: number;
  stopPips: number;
  riskUsd: number;
  summary: string;
}

export function isPositionDrawingKind(kind: DrawingKind): boolean {
  return kind === 'position-rr' || kind === 'long-position' || kind === 'short-position';
}

export function inferOrderTypeFromQuote(
  side: OrderSide,
  entry: number,
  quote: LiveQuoteRef | null,
  pipSize: number,
): OrderType {
  if (!quote || !Number.isFinite(quote.bid) || !Number.isFinite(quote.ask) || quote.bid <= 0 || quote.ask <= 0) {
    return 'LIMIT';
  }
  const ref = side === 'LONG' ? quote.ask : quote.bid;
  const spread = Math.max(pipSize > 0 ? pipSize : 0.0001, Math.abs(quote.ask - quote.bid));
  if (Math.abs(entry - ref) <= spread * 1.5) return 'MARKET';
  if (side === 'LONG') return entry < ref ? 'LIMIT' : 'STOP';
  return entry > ref ? 'LIMIT' : 'STOP';
}

/** Converts a drawn Long/Short Position R:R tool into a risk-sized Execution ticket preset. */
export function buildPositionTicketPreset(params: {
  drawing: DrawingItem;
  spec: SymbolSpec;
  liveQuote: LiveQuoteRef | null;
  accountEquity: number;
  maxLots: number;
  fallbackLots: number;
  defaultRiskPct?: number;
}): PositionTicketPlan | null {
  const { drawing, spec, liveQuote, accountEquity, maxLots, fallbackLots, defaultRiskPct = 0.5 } = params;
  if (!isPositionDrawingKind(drawing.kind)) return null;
  if (drawing.slPrice === undefined || drawing.tpPrice === undefined) return null;

  const entry = drawing.p1.price;
  const sl = drawing.slPrice;
  const tp = drawing.tpPrice;
  if (!Number.isFinite(entry) || !Number.isFinite(sl) || !Number.isFinite(tp) || entry <= 0 || sl <= 0 || tp <= 0) {
    return null;
  }

  const side: OrderSide =
    drawing.kind === 'short-position'
      ? 'SHORT'
      : drawing.kind === 'long-position'
        ? 'LONG'
        : tp >= entry ? 'LONG' : 'SHORT';

  const orderType = inferOrderTypeFromQuote(side, entry, liveQuote, spec.pipSize);
  const safeMaxLots = Number.isFinite(maxLots) && maxLots > 0 ? maxLots : 100;
  const hasEquity = Number.isFinite(accountEquity) && accountEquity > 0;
  const metrics = calculateRiskMetrics({
    equity: hasEquity ? accountEquity : 0,
    riskPct: defaultRiskPct,
    entry,
    stopLoss: sl,
    takeProfit: tp,
    spec,
  });

  const lots = hasEquity && metrics.stopPips > 0
    ? roundLots(Math.min(safeMaxLots, metrics.suggestedLots))
    : roundLots(Math.min(safeMaxLots, fallbackLots > 0 ? fallbackLots : 0.1));
  const riskPct = hasEquity && metrics.stopPips > 0 ? defaultRiskPct : null;
  const rrText = metrics.riskRewardRatio > 0 ? `${metrics.riskRewardRatio.toFixed(2)}R` : '';
  const riskLabel = riskPct !== null ? ` (${riskPct}% risk)` : '';
  const summary = `Send ${side} ${orderType} · ${lots.toFixed(2)} lots${riskLabel}${rrText ? ` · ${rrText}` : ''} to Execution`;

  return {
    preset: {
      symbol: drawing.symbol,
      side,
      orderType,
      entry: Number(entry.toFixed(spec.precision)),
      sl: Number(sl.toFixed(spec.precision)),
      tp: Number(tp.toFixed(spec.precision)),
      lots,
      riskPct,
    },
    riskReward: metrics.riskRewardRatio,
    stopPips: metrics.stopPips,
    riskUsd: metrics.riskUsd,
    summary,
  };
}
