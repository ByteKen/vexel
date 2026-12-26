import type { Bar } from '@/lib/market/market.types';
import type { BacktestConfig, BacktestMetrics, EquityPoint, SimulatedTrade } from './backtest.types';

function round2(n: number): number {
  return Number.isFinite(n) ? Number(n.toFixed(2)) : 0;
}

export function filterBarsByDateRange(
  bars: readonly Bar[],
  fromDate: string,
  toDate: string,
): { bars: Bar[]; startOffset: number } {
  if (!fromDate && !toDate) return { bars: [...bars], startOffset: 0 };
  const fromSec = fromDate ? Math.floor(Date.parse(`${fromDate}T00:00:00Z`) / 1000) : Number.NEGATIVE_INFINITY;
  const toSec = toDate ? Math.floor(Date.parse(`${toDate}T23:59:59Z`) / 1000) : Number.POSITIVE_INFINITY;
  const startOffset = bars.findIndex((b) => b.time >= fromSec);
  if (startOffset < 0) return { bars: [], startOffset: 0 };
  const out: Bar[] = [];
  for (let i = startOffset; i < bars.length; i += 1) {
    if (bars[i].time <= toSec) out.push(bars[i]);
  }
  return { bars: out, startOffset };
}

/** Applies the exact BacktestConfig window (date range or trailing maxBars) to a candle slice. */
export function sliceBarsForBacktestConfig(
  rawBars: readonly Bar[],
  config: Pick<BacktestConfig, 'fromDate' | 'toDate' | 'maxBars'>,
): readonly Bar[] {
  if (config.fromDate.trim() || config.toDate.trim()) {
    return filterBarsByDateRange(rawBars, config.fromDate.trim(), config.toDate.trim()).bars;
  }
  if (config.maxBars !== null && config.maxBars > 0 && rawBars.length > config.maxBars) {
    return rawBars.slice(-config.maxBars);
  }
  return rawBars;
}

export function computeBacktestMetrics(
  trades: readonly SimulatedTrade[],
  equityCurve: readonly EquityPoint[],
  initialCapital: number,
  finalEquity: number,
): BacktestMetrics {
  let grossProfit = 0;
  let grossLoss = 0;
  let totalCommission = 0;
  let winningTrades = 0;
  let losingTrades = 0;
  let breakevenTrades = 0;
  let longTrades = 0;
  let shortTrades = 0;
  let longWins = 0;
  let shortWins = 0;
  let sumR = 0;
  let rCount = 0;
  let maxConsecutiveWins = 0;
  let maxConsecutiveLosses = 0;
  let curWins = 0;
  let curLosses = 0;

  for (const t of trades) {
    totalCommission += t.commission;
    if (t.side === 'LONG') longTrades += 1;
    else shortTrades += 1;

    if (t.netPnl > 0.004) {
      grossProfit += t.netPnl;
      winningTrades += 1;
      if (t.side === 'LONG') longWins += 1;
      else shortWins += 1;
      curWins += 1;
      curLosses = 0;
      if (curWins > maxConsecutiveWins) maxConsecutiveWins = curWins;
    } else if (t.netPnl < -0.004) {
      grossLoss += Math.abs(t.netPnl);
      losingTrades += 1;
      curLosses += 1;
      curWins = 0;
      if (curLosses > maxConsecutiveLosses) maxConsecutiveLosses = curLosses;
    } else {
      breakevenTrades += 1;
      curWins = 0;
      curLosses = 0;
    }

    if (Number.isFinite(t.rMultiple) && t.rMultiple !== 0) {
      sumR += t.rMultiple;
      rCount += 1;
    }
  }

  let peak = initialCapital;
  let maxDrawdownUsd = 0;
  let maxDrawdownPct = 0;
  for (const pt of equityCurve) {
    if (pt.equity > peak) peak = pt.equity;
    const ddUsd = Math.max(0, peak - pt.equity);
    const ddPct = peak > 0 ? (ddUsd / peak) * 100 : 0;
    if (ddUsd > maxDrawdownUsd) maxDrawdownUsd = ddUsd;
    if (ddPct > maxDrawdownPct) maxDrawdownPct = ddPct;
  }

  const totalTrades = trades.length;
  const netProfit = finalEquity - initialCapital;
  const netProfitPct = initialCapital > 0 ? (netProfit / initialCapital) * 100 : 0;
  const winRatePct = totalTrades > 0 ? (winningTrades / totalTrades) * 100 : 0;
  const avgWin = winningTrades > 0 ? grossProfit / winningTrades : 0;
  const avgLoss = losingTrades > 0 ? grossLoss / losingTrades : 0;
  const payoffRatio = avgLoss > 0 ? avgWin / avgLoss : avgWin > 0 ? 99.99 : 0;
  const profitFactor = grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? 99.99 : 0;
  const expectancyUsd = totalTrades > 0 ? (grossProfit - grossLoss) / totalTrades : 0;
  const avgRMultiple = rCount > 0 ? sumR / rCount : 0;

  // Per-trade return Sharpe-like ratio (mean / stdev * sqrt(N))
  let sharpeRatio = 0;
  if (totalTrades >= 2 && initialCapital > 0) {
    const rets = trades.map((t) => t.netPnl / initialCapital);
    const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
    const variance = rets.reduce((a, r) => a + (r - mean) * (r - mean), 0) / (rets.length - 1);
    const std = Math.sqrt(variance);
    if (std > 1e-9) sharpeRatio = (mean / std) * Math.sqrt(rets.length);
  }

  return {
    initialCapital: round2(initialCapital),
    finalEquity: round2(finalEquity),
    netProfit: round2(netProfit),
    netProfitPct: round2(netProfitPct),
    grossProfit: round2(grossProfit),
    grossLoss: round2(grossLoss),
    totalCommission: round2(totalCommission),
    profitFactor: round2(Math.min(99.99, profitFactor)),
    totalTrades,
    winningTrades,
    losingTrades,
    breakevenTrades,
    winRatePct: round2(winRatePct),
    avgWin: round2(avgWin),
    avgLoss: round2(avgLoss),
    payoffRatio: round2(Math.min(99.99, payoffRatio)),
    expectancyUsd: round2(expectancyUsd),
    avgRMultiple: round2(avgRMultiple),
    maxDrawdownUsd: round2(maxDrawdownUsd),
    maxDrawdownPct: round2(maxDrawdownPct),
    maxConsecutiveWins,
    maxConsecutiveLosses,
    sharpeRatio: round2(sharpeRatio),
    longTrades,
    shortTrades,
    longWinRatePct: longTrades > 0 ? round2((longWins / longTrades) * 100) : 0,
    shortWinRatePct: shortTrades > 0 ? round2((shortWins / shortTrades) * 100) : 0,
  };
}

/** Downsamples long equity curves for SVG rendering while preserving endpoints and local extremes. */
export function downsampleEquityCurve(points: readonly EquityPoint[], maxPoints = 320): EquityPoint[] {
  if (points.length <= maxPoints) return [...points];
  const out: EquityPoint[] = [points[0]];
  const bucketSize = (points.length - 2) / (maxPoints - 2);
  for (let b = 0; b < maxPoints - 2; b += 1) {
    const start = Math.floor(1 + b * bucketSize);
    const end = Math.min(points.length - 1, Math.floor(1 + (b + 1) * bucketSize));
    let pick = points[start];
    let maxDev = -1;
    const prevEq = out[out.length - 1].equity;
    for (let i = start; i < end; i += 1) {
      const dev = Math.abs(points[i].equity - prevEq);
      if (dev > maxDev) { maxDev = dev; pick = points[i]; }
    }
    out.push(pick);
  }
  out.push(points[points.length - 1]);
  return out;
}

function csvCell(val: string | number): string {
  const str = String(val);
  return /[",\r\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

export function tradesToCsv(trades: readonly SimulatedTrade[], symbol: string, precision: number): string {
  const header = [
    '#', 'Symbol', 'Side', 'Lots', 'EntryTimeUtc', 'EntryPrice',
    'ExitTimeUtc', 'ExitPrice', 'SL', 'TP', 'GrossPnL', 'Commission',
    'NetPnL', 'RMultiple', 'CumEquity', 'ExitReason', 'EntryNote', 'ExitNote',
  ].join(',');
  const rows = trades.map((t, idx) => [
    idx + 1, symbol, t.side, t.lots.toFixed(2),
    new Date(t.entryTime * 1000).toISOString(), t.entryPrice.toFixed(precision),
    new Date(t.exitTime * 1000).toISOString(), t.exitPrice.toFixed(precision),
    t.sl > 0 ? t.sl.toFixed(precision) : '', t.tp > 0 ? t.tp.toFixed(precision) : '',
    t.grossPnl.toFixed(2), t.commission.toFixed(2), t.netPnl.toFixed(2),
    t.rMultiple.toFixed(2), t.cumEquity.toFixed(2), t.exitReason, t.entryComment, t.exitComment,
  ].map(csvCell).join(','));
  return [header, ...rows].join('\n');
}
