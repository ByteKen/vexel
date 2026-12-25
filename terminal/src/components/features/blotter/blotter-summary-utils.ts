import { getSymbolSpec } from '@/constants/symbols';
import { tickBus } from '@/lib/market/tick-bus';
import { calculatePositionPnl, formatMoney, formatSignedMoney, formatSignedPct } from '@/lib/risk/risk-utils';
import type { PaperAccountState } from '@/lib/backtest/backtest.types';
import type { TradeHistoryRecord } from '@/lib/drawings/drawing.types';
import type { Position } from '@/lib/market/market.types';

export interface BlotterSummarySnapshot {
  equityText: string;
  balanceText: string;
  dayPnlText: string;
  dayPnlAmountText: string;
  dayPnlPctText: string;
  dayPnlColor: string;
  floatingText: string;
  floatingColor: string;
  openLotsText: string;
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
  const totalLots = positions.reduce((acc, p) => acc + p.lots, 0);
  const openLotsText = totalLots > 0 ? `${totalLots.toFixed(2)} lots` : 'Flat';

  if (replayActive) {
    const net = replayPaper.equity - replayPaper.initialCapital;
    const floating = replayPaper.equity - replayPaper.balance;
    const pct = replayPaper.initialCapital > 0 ? (net / replayPaper.initialCapital) * 100 : 0;
    const usedDd = pct < 0 ? Math.min(maxDd, Math.abs(pct)) : 0;
    const dayColor = net >= 0 ? 'var(--candle-bull-bright)' : 'var(--candle-bear-bright)';
    const floatColor = Math.abs(floating) < 0.005
      ? 'var(--text-muted)'
      : floating > 0 ? 'var(--candle-bull-bright)' : 'var(--candle-bear-bright)';
    return {
      equityText: formatMoney(replayPaper.equity),
      balanceText: formatMoney(replayPaper.balance),
      dayPnlText: `${formatSignedMoney(net)} (${formatSignedPct(pct)})`,
      dayPnlAmountText: formatSignedMoney(net),
      dayPnlPctText: formatSignedPct(pct),
      dayPnlColor: dayColor,
      floatingText: positions.length > 0 ? formatSignedMoney(floating) : '$0.00',
      floatingColor: floatColor,
      openLotsText,
      ddLabelText: `${usedDd.toFixed(1)}% / ${maxDd.toFixed(1)}%`,
      ddBarWidthPct: maxDd > 0 ? Math.min(100, (usedDd / maxDd) * 100) : 0,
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
  const dayColor = !hasAcct
    ? 'var(--text-muted)'
    : dayPnl >= 0 ? 'var(--candle-bull-bright)' : 'var(--candle-bear-bright)';
  const floatColor = !hasAcct || positions.length === 0 || Math.abs(floating) < 0.005
    ? 'var(--text-muted)'
    : floating > 0 ? 'var(--candle-bull-bright)' : 'var(--candle-bear-bright)';

  return {
    equityText: hasAcct ? formatMoney(equity) : '—',
    balanceText: hasAcct ? formatMoney(balance) : '—',
    dayPnlText: hasAcct ? `${formatSignedMoney(dayPnl)} (${formatSignedPct(dayPct)})` : '—',
    dayPnlAmountText: hasAcct ? formatSignedMoney(dayPnl) : '—',
    dayPnlPctText: hasAcct ? formatSignedPct(dayPct) : '—',
    dayPnlColor: dayColor,
    floatingText: hasAcct ? (positions.length > 0 ? formatSignedMoney(floating) : '$0.00') : '—',
    floatingColor: floatColor,
    openLotsText,
    ddLabelText: `${usedDd.toFixed(1)}% / ${maxDd.toFixed(1)}%`,
    ddBarWidthPct: maxDd > 0 ? Math.min(100, (usedDd / maxDd) * 100) : 0,
  };
}
