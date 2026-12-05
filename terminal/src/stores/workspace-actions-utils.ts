import { getSymbolSpec } from '@/constants/symbols';
import { parseTradeDate, toLocalDateKey } from '@/lib/history/performance-calendar-utils';
import { calculatePositionPnl, calculateRMultiple } from '@/lib/risk/risk-utils';
import type { TradeHistoryRecord } from '@/lib/drawings/drawing.types';
import type { BridgeLogEntry, OrderSide, Position, SymbolCode } from '@/lib/market/market.types';

export interface TicketPreset {
  symbol: SymbolCode;
  side: OrderSide;
  orderType: 'MARKET' | 'LIMIT' | 'STOP';
  entry: number;
  sl: number;
  tp: number;
  lots: number;
}

export interface OrderOpenParams {
  symbol: SymbolCode;
  side: OrderSide;
  orderType?: 'MARKET' | 'LIMIT' | 'STOP';
  lots: number;
  entry: number;
  sl?: number;
  tp?: number;
}

export function utcClock(): string {
  return new Date().toISOString().slice(11, 19);
}

export function utcIsoTimestamp(): string {
  return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
}

export function mergeMt5Deals(
  existing: TradeHistoryRecord[],
  incoming: TradeHistoryRecord[],
): TradeHistoryRecord[] {
  const byId = new Map<string, TradeHistoryRecord>();
  const all = [...existing, ...incoming];
  for (const rec of all) {
    if (!rec.id.startsWith('trd-seed-')) byId.set(rec.id, rec);
  }
  // Second pass: drop matching optimistic local manual-close rows once real MT5 broker deal exists
  const brokerDeals = Array.from(byId.values()).filter((r) => r.id.startsWith('mt5-deal-'));
  for (const deal of brokerDeals) {
    const dealMs = parseTradeDate(deal.closedAtUtc)?.getTime();
    if (dealMs === undefined) continue;
    for (const [id, cur] of byId.entries()) {
      if (!id.startsWith('trd-')) continue;
      if (cur.symbol !== deal.symbol || cur.side !== deal.side) continue;
      if (Math.abs(cur.lots - deal.lots) > 0.005) continue;
      const curMs = parseTradeDate(cur.closedAtUtc)?.getTime();
      if (curMs !== undefined && Math.abs(dealMs - curMs) <= 180_000) byId.delete(id);
    }
  }
  return Array.from(byId.values())
    .sort((a, b) => {
      const ta = parseTradeDate(a.closedAtUtc)?.getTime() ?? 0;
      const tb = parseTradeDate(b.closedAtUtc)?.getTime() ?? 0;
      if (tb !== ta) return tb - ta;
      return b.id.localeCompare(a.id);
    })
    .slice(0, 500);
}

export function computeTodayRealizedPnl(
  records: TradeHistoryRecord[],
  now: Date = new Date(),
): number {
  const todayKey = toLocalDateKey(now);
  let sum = 0;
  for (const rec of records) {
    const dt = parseTradeDate(rec.closedAtUtc);
    if (dt && toLocalDateKey(dt) === todayKey) sum += rec.realizedPnl;
  }
  return Number(sum.toFixed(2));
}

export function applyClosePosition(
  positions: Position[],
  id: string,
  markPrice: number,
  fraction: number,
  rttMs?: number,
): {
  nextPositions: Position[];
  realized: number;
  log: BridgeLogEntry;
  historyRecord: TradeHistoryRecord;
} | null {
  const target = positions.find((p) => p.id === id);
  if (!target) return null;

  const spec = getSymbolSpec(target.symbol);
  const closeLots =
    fraction >= 1 ? target.lots : Math.max(0.01, Math.round(target.lots * fraction * 100) / 100);
  const remaining = Math.round((target.lots - closeLots) * 100) / 100;
  const closedRatio = target.lots > 0 ? closeLots / target.lots : 1;
  const closedRisk = target.riskUsd * closedRatio;

  const realized = calculatePositionPnl(
    { side: target.side, lots: closeLots, entry: target.entry },
    markPrice,
    spec,
  );
  const rMultiple = calculateRMultiple(realized, closedRisk);

  const nextPositions =
    remaining < 0.01
      ? positions.filter((p) => p.id !== id)
      : positions.map((p) =>
          p.id === id
            ? { ...p, lots: remaining, riskUsd: p.riskUsd * (remaining / target.lots) }
            : p,
        );

  const isoTs = utcIsoTimestamp();
  const historyRecord: TradeHistoryRecord = {
    id: `trd-${Date.now()}-${Math.floor(Math.random() * 99)}`,
    symbol: target.symbol,
    side: target.side,
    lots: closeLots,
    entry: target.entry,
    exit: markPrice,
    realizedPnl: Number(realized.toFixed(2)),
    rMultiple: Number(rMultiple.toFixed(2)),
    closedAtUtc: isoTs,
    note: fraction < 1 ? 'Partial close' : 'Manual close',
  };

  const log: BridgeLogEntry = {
    id: `l-${Date.now()}`,
    tsUtc: utcClock(),
    level: 'FILL',
    message: `Closed ${closeLots.toFixed(2)} ${target.symbol} @ ${markPrice.toFixed(spec.precision)} (${realized >= 0 ? '+' : ''}$${realized.toFixed(2)})`,
    rttMs: rttMs && rttMs > 0 ? rttMs : undefined,
  };

  return { nextPositions, realized, log, historyRecord };
}
