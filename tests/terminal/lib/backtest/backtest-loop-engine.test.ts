import { describe, expect, it } from 'vitest';
import { getSymbolSpec } from '@/constants/symbols';
import {
  computeUlcerIndex,
  LOOP_CRITERIA_CATALOG,
  parseGoalCriteriaHints,
} from '@/lib/backtest/backtest-loop-criteria';
import {
  downsampleEquityPct,
  evaluateInSampleGate,
  evaluateOosGate,
  generateParamSweepVariants,
  splitBarsForOos,
} from '@/lib/backtest/backtest-loop-engine';
import { formatLoopFollowUpMarkdown, rankClosestRunnerUps } from '@/lib/backtest/backtest-loop-summary';
import { DEFAULT_LOOP_CONFIG, DEFAULT_LOOP_CRITERIA } from '@/lib/backtest/backtest-loop.types';
import { DEFAULT_BACKTEST_CONFIG } from '@/lib/backtest/backtest.types';
import { runStrategyBacktest } from '@/lib/backtest/strategy-backtest-runner';
import type { BacktestMetrics, BacktestReport } from '@/lib/backtest/backtest.types';
import type { Bar } from '@/lib/market/market.types';

function makeSyntheticBars(count: number): Bar[] {
  const bars: Bar[] = [];
  let price = 2400;
  for (let i = 0; i < count; i += 1) {
    const wave = Math.sin(i / 14) * 12 + Math.cos(i / 5) * 4 + (i % 7 === 0 ? 6 : -2);
    const open = price;
    const close = Math.max(100, open + wave * 0.25 + 0.15);
    const high = Math.max(open, close) + 4 + (i % 4);
    const low = Math.min(open, close) - 4 - ((i + 2) % 4);
    bars.push({
      time: 1_700_000_000 + i * 900,
      open: Number(open.toFixed(2)),
      high: Number(high.toFixed(2)),
      low: Number(low.toFixed(2)),
      close: Number(close.toFixed(2)),
      volume: 100 + (i % 50) * 10,
    });
    price = close;
  }
  return bars;
}

function makeMockReport(overrides: Partial<BacktestMetrics>, error: string | null = null): BacktestReport {
  return {
    scriptId: 's1',
    scriptName: 'Candidate',
    symbol: 'GOLD',
    timeframe: '15m',
    dataSourceLabel: 'MT5',
    totalBars: 500,
    evaluatedBars: 500,
    fromTime: 1_700_000_000,
    toTime: 1_700_450_000,
    config: DEFAULT_BACKTEST_CONFIG,
    metrics: {
      initialCapital: 10_000,
      finalEquity: 12_000,
      netProfit: 2_000,
      netProfitPct: 20,
      grossProfit: 3_500,
      grossLoss: 1_500,
      totalCommission: 30,
      profitFactor: 2.1,
      totalTrades: 45,
      winningTrades: 26,
      losingTrades: 19,
      breakevenTrades: 0,
      winRatePct: 57.8,
      avgWin: 135,
      avgLoss: 79,
      payoffRatio: 1.71,
      expectancyUsd: 44.4,
      avgRMultiple: 0.56,
      maxDrawdownUsd: 620,
      maxDrawdownPct: 6.2,
      maxConsecutiveWins: 5,
      maxConsecutiveLosses: 3,
      sharpeRatio: 1.85,
      longTrades: 24,
      shortTrades: 21,
      longWinRatePct: 58,
      shortWinRatePct: 57,
      ...overrides,
    },
    trades: [],
    equityCurve: [
      { barIndex: 0, time: 1_700_000_000, equity: 10_000, drawdownUsd: 0, drawdownPct: 0 },
      { barIndex: 250, time: 1_700_200_000, equity: 11_000, drawdownUsd: 165, drawdownPct: 1.5 },
      { barIndex: 499, time: 1_700_400_000, equity: 12_000, drawdownUsd: 60, drawdownPct: 0.5 },
    ],
    openPosition: null,
    durationMs: 5,
    error,
  };
}

const SAMPLE_PINE_STRATEGY = [
  '//@version=5',
  'strategy("Donchian Sweep Sample", overlay=true)',
  'chLen = input.int(20, "Channel Length", minval=10, maxval=50, step=10)',
  'rr = input.float(2.0, "Risk:Reward", minval=1.5, maxval=3.0, step=0.5)',
  'atr = ta.atr(14)',
  'hi = ta.highest(high, chLen)[1]',
  'lo = ta.lowest(low, chLen)[1]',
  'if strategy.position_size == 0 and close > hi',
  '    sl = close - atr * 1.5',
  '    strategy.entry("LONG", strategy.long)',
  '    strategy.exit("LX", "LONG", stop=sl, limit=close + (close - sl) * rr)',
].join('\n');

describe('backtest-loop engine & criteria', () => {
  it('chronologically splits bars into disjoint In-Sample and Never-Seen OOS segments', () => {
    const bars = makeSyntheticBars(1000);
    const split = splitBarsForOos(bars, 20);
    expect(split.inSampleBars).toHaveLength(800);
    expect(split.oosBarCount).toBe(200);
    expect(split.splitTime).toBe(bars[800].time);
    expect(split.inSampleBars[split.inSampleBars.length - 1].time).toBeLessThan(split.splitTime);
    expect(split.isStartIso).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(split.splitIso).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('extracts Pine input.int/input.float parameters and executes swept overrides cleanly', () => {
    const variants = generateParamSweepVariants(SAMPLE_PINE_STRATEGY, 6);
    expect(variants.length).toBeGreaterThanOrEqual(4);
    expect(variants[0].label).toBe('Default');
    expect(variants[0].overrides).toEqual({});
    expect(Object.keys(variants[1].overrides)).toContain('Channel Length');
    const keys = new Set(variants.map((v) => JSON.stringify(v.overrides)));
    expect(keys.size).toBe(variants.length);

    const bars = makeSyntheticBars(420);
    const spec = getSymbolSpec('GOLD');
    for (const variant of variants.slice(0, 3)) {
      const rep = runStrategyBacktest({
        scriptId: 'sample',
        scriptName: 'Donchian Sweep Sample',
        code: SAMPLE_PINE_STRATEGY,
        inputOverrides: variant.overrides,
        bars,
        symbol: 'GOLD',
        timeframe: '15m',
        spec,
        dataSourceLabel: 'Synthetic',
        config: DEFAULT_BACKTEST_CONFIG,
      });
      expect(rep.error).toBeNull();
      expect(rep.metrics.shortTrades).toBe(0);
    }
  });

  it('enforces custom multi-criteria gates (including Ulcer Index & OOS) and parses prompt hints', () => {
    expect(LOOP_CRITERIA_CATALOG.length).toBeGreaterThanOrEqual(18);
    const parsed = parseGoalCriteriaHints(
      'GOLD 15m sweep reclaim, profit factor 1.6+, drawdown under 9%, win rate 48%, 30+ trades',
      DEFAULT_LOOP_CRITERIA,
    );
    expect(parsed.find((c) => c.id === 'profitFactor')?.threshold).toBe(1.6);
    expect(parsed.find((c) => c.id === 'maxDrawdownPct')?.threshold).toBe(9);
    expect(parsed.find((c) => c.id === 'winRatePct')?.threshold).toBe(48);
    expect(parsed.find((c) => c.id === 'totalTrades')?.threshold).toBe(30);

    const cfg = {
      ...DEFAULT_LOOP_CONFIG,
      criteria: [
        { id: 'totalTrades' as const, op: 'gte' as const, threshold: 20 },
        { id: 'profitFactor' as const, op: 'gte' as const, threshold: 1.5 },
        { id: 'maxDrawdownPct' as const, op: 'lte' as const, threshold: 12 },
        { id: 'ulcerIndex' as const, op: 'lte' as const, threshold: 5 },
      ],
    };

    const tooFew = evaluateInSampleGate(makeMockReport({ totalTrades: 8 }), cfg);
    expect(tooFew.passedInSample).toBe(false);
    expect(tooFew.reachedGate).toBe(0);

    const lowPf = evaluateInSampleGate(makeMockReport({ profitFactor: 1.25 }), cfg);
    expect(lowPf.passedInSample).toBe(false);
    expect(lowPf.reachedGate).toBe(1);

    const highDd = evaluateInSampleGate(makeMockReport({ maxDrawdownPct: 18.4 }), cfg);
    expect(highDd.passedInSample).toBe(false);
    expect(highDd.reachedGate).toBe(2);

    const isPass = evaluateInSampleGate(makeMockReport({ profitFactor: 2.1, maxDrawdownPct: 6.2 }), cfg);
    expect(isPass.passedInSample).toBe(true);
    expect(isPass.isMetrics).not.toBeNull();
    expect(computeUlcerIndex(makeMockReport({}))).toBeLessThan(5);

    const oosFail = evaluateOosGate(
      isPass.isMetrics!,
      isPass.equityCurveIs,
      makeMockReport({ profitFactor: 0.85, netProfitPct: -3.2, totalTrades: 14 }),
      cfg,
    );
    expect(oosFail.reachedGate).toBe(3);

    const oosPass = evaluateOosGate(
      isPass.isMetrics!,
      isPass.equityCurveIs,
      makeMockReport({ profitFactor: 1.95, netProfitPct: 11.4, maxDrawdownPct: 5.1, totalTrades: 16, sharpeRatio: 1.6 }),
      cfg,
    );
    expect(oosPass.reachedGate).toBe(4);
    expect(oosPass.oosHoldUpScore).toBeGreaterThanOrEqual(68);
    expect(oosPass.oosHoldUpScore).toBeLessThanOrEqual(100);
    expect(downsampleEquityPct(makeMockReport({}).equityCurve, 10_000, 3)).toEqual([0, 10, 20]);

    const runnerAttempt = {
      id: 'r1', attemptNo: 7, name: 'Sweep Reclaim', family: 'Sweep', thesis: 'Test',
      code: '', inputOverrides: {}, variantLabel: 'Default', reachedGate: 1 as const,
      failedReason: 'PF 1.34', isMetrics: { profitFactor: 1.34, maxDrawdownPct: 7.2, netProfitPct: 12, winRatePct: 48, sharpeRatio: 1.1, ulcerIndex: 2.1, totalTrades: 85 },
      oosMetrics: null, oosHoldUpScore: 0, equityCurveIs: [0, 12], equityCurveOos: [], timestampMs: 1,
    };
    expect(rankClosestRunnerUps([runnerAttempt], 5)).toHaveLength(1);
    const md = formatLoopFollowUpMarkdown({
      symbol: 'GOLD', timeframe: '15m', barCount: 100_000, elapsedMs: 334_000,
      config: cfg, attempts: [runnerAttempt], winners: [], stopReason: 'time_budget',
    });
    expect(md).toContain('Backtest Loop');
    expect(md).toContain('30m budget reached');
    expect(md).toContain('Sweep Reclaim');
    expect(md).toContain('1.34');
  });
});
