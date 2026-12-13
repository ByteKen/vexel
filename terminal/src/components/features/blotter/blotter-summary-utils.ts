import { getSymbolSpec } from '@/constants/symbols';
import { tickBus } from '@/lib/market/tick-bus';
import { calculatePositionPnl, formatMoney, formatSignedMoney, formatSignedPct } from '@/lib/risk/risk-utils';
import type { PaperAccountState } from '@/lib/backtest/backtest.types';
import type { TradeHistoryRecord } from '@/lib/drawings/drawing.types';
import type { Position } from '@/lib/market/market.types';

export interface BlotterSummarySnapshot {
  equityText: string;
  dayPnlText: string;
  dayPnlColor: string;
  ddLabelText: string;
  ddBarWidthPct: number;
}

export function mapPaperTradesToHistory(paper: PaperAccountState, symbol: string): TradeHistoryRecord[] {
  return paper.closedTrades.map((t) => ({
    id: t.id,
    symbol,
    side: t.side,
    lots: t.lots,
    entry: t.entryPrice,
    exit: t.exitPrice,
    realizedPnl: t.netPnl,
    rMultiple: t.rMultiple,
    closedAtUtc: new Date(t.exitTime * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z'),
    note: t.exitComment,
  }));
}

export function computeBlotterSummary(params: {
  replayActive: boolean;
  replayPaper: PaperAccountState;
  positions: readonly Position[];
  balance: number;
  liveEquity: number | null;
  connected: boolean;
  realizedDayPnl: number;
  maxDd: number;
}): BlotterSummarySnapshot {
  const { replayActive, replayPaper, positions, balance, liveEquity, connected, realizedDayPnl, maxDd } = params;
  if (replayActive) {
    const net = replayPaper.equity - replayPaper.initialCapital;
    const pct = replayPaper.initialCapital > 0 ? (net / replayPaper.initialCapital) * 100 : 0;
    const usedDd = pct < 0 ? Math.min(maxDd, Math.abs(pct)) : 0;
    return {
      equityText: formatMoney(replayPaper.equity),
      dayPnlText: `${formatSignedMoney(net)} (${formatSignedPct(pct)})`,
      dayPnlColor: net >= 0 ? 'var(--candle-bull-bright)' : 'var(--candle-bear-bright)',
      ddLabelText: `${usedDd.toFixed(1)}% / ${maxDd.toFixed(1)}%`,
      ddBarWidthPct: Math.min(100, (usedDd / maxDd) * 100),
    };
  }

  let floating = 0;
  for (const pos of positions) {
    const spec = getSymbolSpec(pos.symbol);
    const mark = tickBus.getLatest(pos.symbol)?.mid;
    floating += mark !== undefined ? calculatePositionPnl(pos, mark, spec) : (pos.profit ?? 0);
  }
  const hasAcct = connected || liveEquity !== null;
  const equity = positions.length > 0 ? balance + floating : (liveEquity ?? balance);
  const dayPnl = realizedDayPnl + floating;
  const dayPct = balance > 0 ? (dayPnl / balance) * 100 : 0;
  const usedDd = dayPct < 0 ? Math.min(maxDd, Math.abs(dayPct)) : 0;

  return {
    equityText: hasAcct ? formatMoney(equity) : '—',
    dayPnlText: hasAcct ? `${formatSignedMoney(dayPnl)} (${formatSignedPct(dayPct)})` : '—',
    dayPnlColor: !hasAcct ? 'var(--ink-muted)' : dayPnl >= 0 ? 'var(--candle-bull-bright)' : 'var(--candle-bear-bright)',
    ddLabelText: `${usedDd.toFixed(1)}% / ${maxDd.toFixed(1)}%`,
    ddBarWidthPct: Math.min(100, (usedDd / maxDd) * 100),
  };
}
