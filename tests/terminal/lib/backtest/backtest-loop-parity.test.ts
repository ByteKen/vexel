import { describe, expect, it } from 'vitest';
import {
  alignCriteriaToStressRule,
  parseGoalCriteriaHints,
  propFirmGateDefaults,
  resolvePropFirmRuleForGoal,
} from '@/lib/backtest/backtest-loop-criteria';
import { evaluateOosGate } from '@/lib/backtest/backtest-loop-engine';
import { DEFAULT_LOOP_CONFIG, DEFAULT_LOOP_CRITERIA } from '@/lib/backtest/backtest-loop.types';
import { sliceBarsForBacktestConfig } from '@/lib/backtest/backtest-metrics';
import { DEFAULT_PROP_FIRM_PRESETS } from '@/lib/backtest/backtest-stress-fallback';
import { DEFAULT_BACKTEST_CONFIG } from '@/lib/backtest/backtest.types';
import { useBacktestLoopStore } from '@/stores/backtest-loop-state';
import type { BacktestMetrics, BacktestReport } from '@/lib/backtest/backtest.types';
import type { Bar } from '@/lib/market/market.types';

function makeBars(count: number): Bar[] {
  return Array.from({ length: count }, (_, i) => ({
    time: 1_700_000_000 + i * 900,
    open: 2400, high: 2402, low: 2398, close: 2401, volume: 100,
  }));
}

function makeReport(overrides: Partial<BacktestMetrics>): BacktestReport {
  return {
    scriptId: 's', scriptName: 'Test', symbol: 'GOLD', timeframe: '15m', dataSourceLabel: 'MT5',
    totalBars: 500, evaluatedBars: 500, fromTime: 1_700_000_000, toTime: 1_700_450_000,
    config: DEFAULT_BACKTEST_CONFIG,
    metrics: {
      initialCapital: 10_000, finalEquity: 12_000, netProfit: 2_000, netProfitPct: 20,
      grossProfit: 3_500, grossLoss: 1_500, totalCommission: 20, profitFactor: 2.0,
      totalTrades: 40, winningTrades: 24, losingTrades: 16, breakevenTrades: 0,
      winRatePct: 60, avgWin: 145, avgLoss: 93, payoffRatio: 1.56, expectancyUsd: 50,
      avgRMultiple: 0.6, maxDrawdownUsd: 400, maxDrawdownPct: 4.0,
      maxConsecutiveWins: 4, maxConsecutiveLosses: 2, sharpeRatio: 2.0,
      longTrades: 20, shortTrades: 20, longWinRatePct: 60, shortWinRatePct: 60,
      ...overrides,
    },
    trades: [],
    equityCurve: [
      { barIndex: 0, time: 1_700_000_000, equity: 10_000, drawdownUsd: 0, drawdownPct: 0 },
      { barIndex: 499, time: 1_700_450_000, equity: 12_000, drawdownUsd: 0, drawdownPct: 0 },
    ],
    openPosition: null, durationMs: 4, error: null,
  };
}

describe('backtest-loop parity & prop-firm rule alignment', () => {
  it('slices bars identically to BacktestConfig maxBars and date range', () => {
    const bars = makeBars(1_000);
    const tail = sliceBarsForBacktestConfig(bars, { fromDate: '', toDate: '', maxBars: 200 });
    expect(tail).toHaveLength(200);
    expect(tail[0].time).toBe(bars[800].time);
    expect(sliceBarsForBacktestConfig(bars, { fromDate: '', toDate: '', maxBars: null })).toHaveLength(1_000);
  });

  it('discounts small OOS trade counts so 45-trade winners outrank 13-trade spikes', () => {
    const isSnap = { profitFactor: 1.9, maxDrawdownPct: 3.0, netProfitPct: 14, winRatePct: 45, sharpeRatio: 1.6, ulcerIndex: 1.5, totalTrades: 60 };
    const tinySample = evaluateOosGate(
      isSnap, [0, 14],
      makeReport({ profitFactor: 4.12, maxDrawdownPct: 4.0, totalTrades: 13, sharpeRatio: 2.5 }),
      DEFAULT_LOOP_CONFIG,
    );
    const robustSample = evaluateOosGate(
      isSnap, [0, 14],
      makeReport({ profitFactor: 1.85, maxDrawdownPct: 4.0, totalTrades: 45, sharpeRatio: 1.9 }),
      DEFAULT_LOOP_CONFIG,
    );
    expect(tinySample.reachedGate).toBe(4);
    expect(robustSample.reachedGate).toBe(4);
    expect(tinySample.oosHoldUpScore).toBeLessThan(85);
    expect(robustSample.oosHoldUpScore).toBeGreaterThan(tinySample.oosHoldUpScore);
  });

  it('aligns prop-firm gates realistically to the selected firm rule (FTMO vs FundingPips vs Funding Traders)', () => {
    const ftmo2 = DEFAULT_PROP_FIRM_PRESETS[0];
    const fundingPips = DEFAULT_PROP_FIRM_PRESETS[3];
    const fundingTraders = DEFAULT_PROP_FIRM_PRESETS[4];

    expect(propFirmGateDefaults(ftmo2)).toEqual({ maxDdPct: 10, mcDrawdown95Pct: 12, passRatePct: 35, minTrades: 35 });
    expect(propFirmGateDefaults(fundingPips)).toEqual({ maxDdPct: 6, mcDrawdown95Pct: 7, passRatePct: 40, minTrades: 35 });
    expect(propFirmGateDefaults(fundingTraders)).toEqual({ maxDdPct: 8, mcDrawdown95Pct: 9.5, passRatePct: 35, minTrades: 35 });

    expect(resolvePropFirmRuleForGoal('Build a FundingPips 1-step strategy', ftmo2).id).toBe(fundingPips.id);
    expect(resolvePropFirmRuleForGoal('General prop-firm breakout', fundingTraders).id).toBe(fundingTraders.id);

    const parsed = parseGoalCriteriaHints('GOLD 15m prop-firm breakout', DEFAULT_LOOP_CRITERIA, fundingPips);
    expect(parsed.find((r) => r.id === 'maxDrawdownPct')?.threshold).toBe(6);
    expect(parsed.find((r) => r.id === 'mcDrawdown95Pct')?.threshold).toBe(7);
    expect(parsed.find((r) => r.id === 'ftmoPassRatePct')?.threshold).toBe(40);
    expect(parsed.find((r) => r.id === 'totalTrades')?.threshold).toBe(35);

    const aligned = alignCriteriaToStressRule(
      [
        { id: 'maxDrawdownPct', op: 'lte', threshold: 15 },
        { id: 'mcDrawdown95Pct', op: 'lte', threshold: 12 },
        { id: 'ftmoPassRatePct', op: 'gte', threshold: 35 },
      ],
      'Find a FundingPips challenge strategy',
      fundingPips,
    );
    expect(aligned.find((r) => r.id === 'maxDrawdownPct')?.threshold).toBe(6);
    expect(aligned.find((r) => r.id === 'mcDrawdown95Pct')?.threshold).toBe(7);
    expect(aligned.find((r) => r.id === 'ftmoPassRatePct')?.threshold).toBe(40);
  });

  it('resetToWizard clears previous attempts and returns cleanly to the setup wizard', () => {
    useBacktestLoopStore.setState({
      phase: 'done',
      plannedTotal: 11,
      elapsedMs: 1200,
      statusText: 'Complete',
      attempts: [{
        id: 'la-1-1', attemptNo: 1, name: 'Old Strat', family: 'Selected Script', thesis: '',
        code: '', inputOverrides: {}, variantLabel: 'Default', reachedGate: 1, failedReason: 'PF 1.1',
        isMetrics: null, oosMetrics: null, oosHoldUpScore: 0, equityCurveIs: [], equityCurveOos: [], timestampMs: 1,
      }],
    });
    useBacktestLoopStore.getState().resetToWizard();
    const s = useBacktestLoopStore.getState();
    expect(s.phase).toBe('wizard');
    expect(s.attempts).toHaveLength(0);
    expect(s.winners).toHaveLength(0);
    expect(s.plannedTotal).toBeNull();
    expect(s.elapsedMs).toBe(0);
  });
});
