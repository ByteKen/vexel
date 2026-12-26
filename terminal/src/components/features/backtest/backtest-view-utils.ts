import { formatMoney } from '@/lib/risk/risk-utils';
import type { EquityPoint, SimulatedTrade, TradeExitReason } from '@/lib/backtest/backtest.types';

export {
  clampBacktestDatePatch,
  computeDateCoverage,
  parseDateBoundaryUtc,
  toIsoDateUtc,
} from './backtest-date-utils';
export type { DateCoverageInfo } from './backtest-date-utils';

export type TradeFilter = 'all' | 'wins' | 'losses' | 'long' | 'short';
export type TradeSortKey = 'num' | 'netPnl' | 'rMultiple';

export const MIN_BACKTEST_BARS = 50;
export const BAR_WINDOW_PRESETS = [
  250, 500, 1_000, 1_500, 3_000, 5_000, 10_000, 15_000, 20_000, 50_000, 100_000, 200_000,
] as const;

export function resolveEffectiveBarCount(loadedBars: number, maxBars: number | null): number {
  if (loadedBars <= 0) return 0;
  if (maxBars === null || maxBars <= 0) return loadedBars;
  return Math.min(loadedBars, Math.max(MIN_BACKTEST_BARS, Math.round(maxBars)));
}

export function stepDownBarWindow(currentBars: number): number {
  for (let i = BAR_WINDOW_PRESETS.length - 1; i >= 0; i -= 1) {
    if (BAR_WINDOW_PRESETS[i] < currentBars) return BAR_WINDOW_PRESETS[i];
  }
  return Math.max(MIN_BACKTEST_BARS, currentBars - 50);
}

export function stepUpBarWindow(currentBars: number, maxCap: number): number {
  const cap = Math.max(MIN_BACKTEST_BARS, maxCap);
  for (const preset of BAR_WINDOW_PRESETS) {
    if (preset > currentBars) return Math.min(cap, preset);
  }
  return cap;
}

export function fmtBarsCompact(count: number): string {
  if (count >= 1_000 && count % 1_000 === 0) return `${count / 1_000}k`;
  if (count >= 1_000 && count % 500 === 0) return `${(count / 1_000).toFixed(1)}k`;
  return count.toLocaleString();
}

export const EQUITY_VIEW_W = 800;
export const EQUITY_VIEW_H = 160;
export const EQUITY_PAD_L = 4;
export const EQUITY_PAD_R = 4;
export const EQUITY_PAD_T = 10;
export const EQUITY_PAD_B = 10;

export function fmtShortDate(unixSec: number): string {
  if (!unixSec) return '';
  return new Date(unixSec * 1000).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

export function fmtCompactUsd(val: number): string {
  const abs = Math.abs(val);
  if (abs >= 1_000_000) return `$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 100_000) return `$${(abs / 1_000).toFixed(1)}k`;
  return formatMoney(abs);
}

export function fmtSignedCompactUsd(val: number): string {
  const sign = val > 0.004 ? '+' : val < -0.004 ? '-' : '';
  return `${sign}${fmtCompactUsd(val)}`;
}

export function buildEquityCurveGeometry(sampled: readonly EquityPoint[], initialCapital: number) {
  if (sampled.length < 2) return null;
  let minEq = initialCapital;
  let maxEq = initialCapital;
  let maxDd = 0;
  for (const p of sampled) {
    if (p.equity < minEq) minEq = p.equity;
    if (p.equity > maxEq) maxEq = p.equity;
    if (p.drawdownPct > maxDd) maxDd = p.drawdownPct;
  }
  const span = Math.max(maxEq - minEq, initialCapital * 0.004, 1);
  const lo = minEq - span * 0.1;
  const hi = maxEq + span * 0.1;
  const plotW = EQUITY_VIEW_W - EQUITY_PAD_L - EQUITY_PAD_R;
  const plotH = EQUITY_VIEW_H - EQUITY_PAD_T - EQUITY_PAD_B;

  const toX = (i: number) => EQUITY_PAD_L + (i / (sampled.length - 1)) * plotW;
  const toY = (eq: number) => EQUITY_PAD_T + (1 - (eq - lo) / (hi - lo)) * plotH;
  const baseY = toY(initialCapital);

  const coords = sampled.map((p, i) => ({
    x: toX(i),
    y: toY(p.equity),
    xPct: (toX(i) / EQUITY_VIEW_W) * 100,
    yPct: (toY(p.equity) / EQUITY_VIEW_H) * 100,
    p,
  }));
  const linePath = coords.map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L${coords[coords.length - 1].x.toFixed(1)},${baseY.toFixed(1)} L${coords[0].x.toFixed(1)},${baseY.toFixed(1)} Z`;

  const ddScale = maxDd > 0 ? Math.min(34, plotH * 0.28) / maxDd : 0;
  const ddBottom = EQUITY_PAD_T + plotH;
  const ddPath = maxDd > 0
    ? [
        `M${coords[0].x.toFixed(1)},${ddBottom.toFixed(1)}`,
        ...coords.map((c) => `L${c.x.toFixed(1)},${(ddBottom - c.p.drawdownPct * ddScale).toFixed(1)}`),
        `L${coords[coords.length - 1].x.toFixed(1)},${ddBottom.toFixed(1)} Z`,
      ].join(' ')
    : '';

  const lastEq = sampled[sampled.length - 1].equity;
  const firstTime = sampled[0].time;
  const lastTime = sampled[sampled.length - 1].time;
  return {
    coords,
    linePath,
    areaPath,
    ddPath,
    baseY,
    isPositive: lastEq >= initialCapital,
    minEq,
    maxEq,
    maxDd,
    dateSpan: firstTime && lastTime ? `${fmtShortDate(firstTime)} – ${fmtShortDate(lastTime)}` : '',
  };
}

export function fmtTradeUtc(sec: number): string {
  return sec > 0 ? new Date(sec * 1000).toISOString().slice(2, 16).replace('T', ' ') : '—';
}

export function fmtTradeDuration(entrySec: number, exitSec: number): string {
  const diff = Math.max(0, exitSec - entrySec);
  if (diff < 3600) return `${Math.max(1, Math.round(diff / 60))}m`;
  if (diff < 86400) return `${(diff / 3600).toFixed(1)}h`;
  return `${(diff / 86400).toFixed(1)}d`;
}

export function getExitReasonBadgeClass(reason: TradeExitReason): string {
  if (reason === 'tp') return 'border-bull/35 bg-bull/12 text-bull-bright';
  if (reason === 'sl') return 'border-bear/35 bg-bear/12 text-bear-bright';
  if (reason === 'reverse') return 'border-amber-500/35 bg-amber-500/12 text-amber-300';
  return 'border-line bg-elevated text-ink-muted';
}

export function countTradesByFilter(trades: readonly SimulatedTrade[]) {
  let wins = 0;
  let losses = 0;
  let long = 0;
  let short = 0;
  for (const t of trades) {
    if (t.netPnl > 0.004) wins += 1;
    else if (t.netPnl < -0.004) losses += 1;
    if (t.side === 'LONG') long += 1;
    else short += 1;
  }
  return { all: trades.length, wins, losses, long, short };
}

export function filterAndSortTrades(
  trades: readonly SimulatedTrade[],
  filter: TradeFilter,
  sortKey: TradeSortKey,
  sortDir: 'asc' | 'desc',
) {
  const indexed = trades.map((t, i) => ({ num: i + 1, t }));
  const filtered = indexed.filter(({ t }) => {
    if (filter === 'wins') return t.netPnl > 0.004;
    if (filter === 'losses') return t.netPnl < -0.004;
    if (filter === 'long') return t.side === 'LONG';
    if (filter === 'short') return t.side === 'SHORT';
    return true;
  });

  const rows = [...filtered].sort((a, b) => {
    const av = sortKey === 'num' ? a.num : sortKey === 'netPnl' ? a.t.netPnl : a.t.rMultiple;
    const bv = sortKey === 'num' ? b.num : sortKey === 'netPnl' ? b.t.netPnl : b.t.rMultiple;
    return sortDir === 'asc' ? av - bv : bv - av;
  });

  let subsetNet = 0;
  let wins = 0;
  let maxAbsPnl = 1;
  for (const { t } of filtered) {
    subsetNet += t.netPnl;
    if (t.netPnl > 0.004) wins += 1;
    maxAbsPnl = Math.max(maxAbsPnl, Math.abs(t.netPnl));
  }
  return {
    rows,
    subsetNet,
    subsetWinRate: filtered.length > 0 ? (wins / filtered.length) * 100 : 0,
    maxAbsPnl,
  };
}
