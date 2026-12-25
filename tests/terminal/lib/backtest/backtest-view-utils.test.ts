import { describe, expect, it } from 'vitest';
import {
  buildEquityCurveGeometry,
  clampBacktestDatePatch,
  computeDateCoverage,
  countTradesByFilter,
  filterAndSortTrades,
  fmtCompactUsd,
  fmtTradeDuration,
  resolveEffectiveBarCount,
  stepDownBarWindow,
  stepUpBarWindow,
} from '@/components/features/backtest/backtest-view-utils';
import type { EquityPoint, SimulatedTrade } from '@/lib/backtest/backtest.types';
import type { Bar } from '@/lib/market/market.types';

function makeTrade(overrides: Partial<SimulatedTrade> = {}): SimulatedTrade {
  return {
    id: 't1',
    side: 'LONG',
    lots: 0.1,
    entryBarIndex: 10,
    entryTime: 1_700_000_000,
    entryPrice: 2600,
    exitBarIndex: 14,
    exitTime: 1_700_003_600,
    exitPrice: 2610,
    sl: 2595,
    tp: 2610,
    grossPnl: 100,
    commission: 0.7,
    netPnl: 99.3,
    rMultiple: 2.0,
    cumEquity: 10_099.3,
    exitReason: 'tp',
    entryComment: 'Long',
    exitComment: 'TP',
    ...overrides,
  };
}

describe('backtest-view-utils', () => {
  it('computes equity curve geometry, drawdown path, and positivity', () => {
    const pts: EquityPoint[] = [
      { barIndex: 0, time: 1_700_000_000, equity: 10_000, drawdownUsd: 0, drawdownPct: 0 },
      { barIndex: 5, time: 1_700_040_000, equity: 9_800, drawdownUsd: 200, drawdownPct: 2.0 },
      { barIndex: 10, time: 1_700_080_000, equity: 10_450, drawdownUsd: 0, drawdownPct: 0 },
    ];
    const geom = buildEquityCurveGeometry(pts, 10_000);
    expect(geom).not.toBeNull();
    expect(geom!.isPositive).toBe(true);
    expect(geom!.minEq).toBe(9_800);
    expect(geom!.maxEq).toBe(10_450);
    expect(geom!.maxDd).toBe(2.0);
    expect(geom!.coords).toHaveLength(3);
    expect(geom!.ddPath.startsWith('M')).toBe(true);
    expect(buildEquityCurveGeometry([pts[0]], 10_000)).toBeNull();
  });

  it('counts, filters, and sorts simulated trades accurately', () => {
    const trades = [
      makeTrade({ id: 't1', side: 'LONG', netPnl: 120, rMultiple: 2.4 }),
      makeTrade({ id: 't2', side: 'SHORT', netPnl: -50, rMultiple: -1.0 }),
      makeTrade({ id: 't3', side: 'SHORT', netPnl: 80, rMultiple: 1.6 }),
    ];
    expect(countTradesByFilter(trades)).toEqual({
      all: 3,
      wins: 2,
      losses: 1,
      long: 1,
      short: 2,
    });

    const shortsDesc = filterAndSortTrades(trades, 'short', 'netPnl', 'desc');
    expect(shortsDesc.rows.map((r) => r.t.id)).toEqual(['t3', 't2']);
    expect(shortsDesc.subsetNet).toBe(30);
    expect(shortsDesc.subsetWinRate).toBe(50);
    expect(shortsDesc.maxAbsPnl).toBe(80);
  });

  it('formats durations and compact USD labels cleanly', () => {
    expect(fmtTradeDuration(1000, 2800)).toBe('30m');
    expect(fmtTradeDuration(0, 7200)).toBe('2.0h');
    expect(fmtTradeDuration(0, 172_800)).toBe('2.0d');
    expect(fmtCompactUsd(1_250_000)).toBe('$1.25M');
    expect(fmtCompactUsd(250_000)).toBe('$250.0k');
  });

  it('steps bar sample window both up and down safely', () => {
    expect(resolveEffectiveBarCount(6_500, null)).toBe(6_500);
    expect(resolveEffectiveBarCount(6_500, 1_500)).toBe(1_500);
    expect(resolveEffectiveBarCount(800, 5_000)).toBe(800);
    expect(stepDownBarWindow(5_000)).toBe(3_000);
    expect(stepDownBarWindow(1_500)).toBe(1_000);
    expect(stepDownBarWindow(250)).toBe(200);
    expect(stepDownBarWindow(50)).toBe(50);
    expect(stepUpBarWindow(1_500, 20_000)).toBe(3_000);
    expect(stepUpBarWindow(1_500, 2_000)).toBe(2_000);
    expect(stepUpBarWindow(15_000, 20_000)).toBe(20_000);
  });

  it('computes date range coverage and flags when earlier history is needed', () => {
    const mkBar = (iso: string): Bar => ({
      time: Math.floor(Date.parse(iso) / 1000),
      open: 100, high: 101, low: 99, close: 100, volume: 10,
    });
    const bars = [mkBar('2025-11-10T00:00:00Z'), mkBar('2025-11-15T00:00:00Z'), mkBar('2025-11-20T00:00:00Z')];

    const covered = computeDateCoverage(bars, '2025-11-12', '2025-11-20');
    expect(covered.dateRangeActive).toBe(true);
    expect(covered.matchedBars).toBe(2);
    expect(covered.needsEarlierHistory).toBe(false);

    const needsMore = computeDateCoverage(bars, '2025-11-01', '');
    expect(needsMore.dateRangeActive).toBe(true);
    expect(needsMore.matchedBars).toBe(3);
    expect(needsMore.needsEarlierHistory).toBe(true);

    // Partial year while typing must not trigger fetch
    const partial = computeDateCoverage(bars, '0002-11-01', '');
    expect(partial.dateRangeActive).toBe(false);
    expect(partial.needsEarlierHistory).toBe(false);
  });

  it('prevents From Date exceeding To Date or latest candle, and To Date going below From Date', () => {
    const bounds = { minDate: '2025-10-01', maxDate: '2025-12-25' };
    // From beyond To -> clamps to To
    expect(clampBacktestDatePatch('fromDate', '2025-12-24', { fromDate: '', toDate: '2025-12-20' }, bounds))
      .toEqual({ fromDate: '2025-12-20' });
    // From beyond latest candle -> clamps to latest candle
    expect(clampBacktestDatePatch('fromDate', '2025-12-30', { fromDate: '', toDate: '' }, bounds))
      .toEqual({ fromDate: '2025-12-25' });
    // To below From -> clamps to From
    expect(clampBacktestDatePatch('toDate', '2025-12-05', { fromDate: '2025-12-10', toDate: '' }, bounds))
      .toEqual({ toDate: '2025-12-10' });
    // To beyond latest candle -> clamps to latest candle
    expect(clampBacktestDatePatch('toDate', '2026-01-05', { fromDate: '2025-12-10', toDate: '' }, bounds))
      .toEqual({ toDate: '2025-12-25' });
  });
});
