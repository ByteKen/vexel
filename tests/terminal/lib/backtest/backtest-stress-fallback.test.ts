import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_PROP_FIRM_PRESETS,
  runJsFallbackPropMatch,
  runJsFallbackStressTest,
} from '@/lib/backtest/backtest-stress-fallback';
import { CUSTOM_RULE_ID, useBacktestStressStore } from '@/stores/backtest-stress-state';
import type { StressTradeInput } from '@/lib/backtest/backtest-stress.types';
import type { BacktestReport } from '@/lib/backtest/backtest.types';

function makeTrades(pnls: number[]): StressTradeInput[] {
  return pnls.map((netPnl, idx) => {
    const t = 1_700_000_000 + idx * 28_800;
    return { netPnl, entryTime: t, exitTime: t + 7_200 };
  });
}

function makeReport(pnls: number[]): BacktestReport {
  return {
    scriptId: 's1',
    scriptName: 'Test Strat',
    symbol: 'GOLD',
    timeframe: '15m',
    dataSourceLabel: 'MT5 GOLD 15m',
    totalBars: 1500,
    evaluatedBars: 1500,
    fromTime: 1_700_000_000,
    toTime: 1_702_000_000,
    config: {
      initialCapital: 10_000,
      defaultLots: 0.1,
      riskPct: 1,
      sizingMode: 'lots',
      spreadPips: 1,
      commissionPerLot: 7,
      slippagePips: 0.2,
      fromDate: '',
      toDate: '',
      maxBars: null,
    },
    metrics: {
      initialCapital: 10_000,
      finalEquity: 12_500,
      netProfit: 2_500,
      netProfitPct: 25,
      grossProfit: 4_000,
      grossLoss: 1_500,
      totalCommission: 40,
      profitFactor: 2.6,
      totalTrades: pnls.length,
      winningTrades: pnls.filter((p) => p > 0).length,
      losingTrades: pnls.filter((p) => p < 0).length,
      breakevenTrades: 0,
      winRatePct: 60,
      avgWin: 200,
      avgLoss: 100,
      payoffRatio: 2,
      expectancyUsd: 80,
      avgRMultiple: 0.8,
      maxDrawdownUsd: 350,
      maxDrawdownPct: 3.5,
      maxConsecutiveWins: 4,
      maxConsecutiveLosses: 2,
      sharpeRatio: 2.1,
      longTrades: pnls.length,
      shortTrades: 0,
      longWinRatePct: 60,
      shortWinRatePct: 0,
    },
    trades: pnls.map((netPnl, i) => ({
      id: `tr-${i}`,
      side: 'LONG',
      lots: 0.1,
      entryBarIndex: i * 5,
      entryTime: 1_700_000_000 + i * 28_800,
      entryPrice: 2500,
      exitBarIndex: i * 5 + 3,
      exitTime: 1_700_000_000 + i * 28_800 + 7_200,
      exitPrice: netPnl > 0 ? 2520 : 2490,
      sl: 2490,
      tp: 2520,
      grossPnl: netPnl + 1,
      commission: 1,
      netPnl,
      rMultiple: netPnl > 0 ? 2 : -1,
      cumEquity: 10_000 + netPnl,
      exitReason: netPnl > 0 ? 'tp' : 'sl',
      entryComment: 'Long',
      exitComment: netPnl > 0 ? 'TP' : 'SL',
    })),
    equityCurve: [],
    openPosition: null,
    durationMs: 12,
    error: null,
  };
}

describe('backtest-stress engine & store', () => {
  beforeEach(() => {
    useBacktestStressStore.getState().clear();
  });

  it('computes deterministic Monte Carlo stress results, CI, fan paths, and sizing sweep', () => {
    const pnls = Array.from({ length: 50 }, (_, i) => (i % 5 < 3 ? 210 : -105));
    const res = runJsFallbackStressTest({
      trades: makeTrades(pnls),
      initialCapital: 10_000,
      rule: DEFAULT_PROP_FIRM_PRESETS[0],
      simulations: 600,
      seed: 42,
    });
    expect(res.passRatePct).toBeGreaterThan(70);
    expect(res.ci95LowPct).toBeLessThanOrEqual(res.passRatePct);
    expect(res.ci95HighPct).toBeGreaterThanOrEqual(res.passRatePct);
    expect(res.samplePaths.length).toBeGreaterThan(10);
    expect(res.sizingSweep).toHaveLength(8);
    const oneX = res.sizingSweep.find((s) => s.multiplier === 1);
    expect(oneX?.passRatePct).toBe(res.passRatePct);
    expect(oneX?.expectedValueUsd).toBe(res.expectedValueUsd);
    expect(res.sizingSweep.filter((s) => s.isBestPass)).toHaveLength(1);
    expect(res.sizingSweep.filter((s) => s.isBestEv)).toHaveLength(1);
  });

  it('matches all 5 prop firms and supports custom rule edits through the store', async () => {
    const pnls = Array.from({ length: 40 }, (_, i) => (i % 3 !== 0 ? 190 : -110));
    const match = runJsFallbackPropMatch(makeTrades(pnls), 10_000, 400, 77);
    expect(match.totalFirms).toBe(5);
    expect(match.matches[0].passRatePct).toBeGreaterThanOrEqual(match.matches[4].passRatePct);

    const report = makeReport(pnls);
    await useBacktestStressStore.getState().evaluateReport(report);
    const st = useBacktestStressStore.getState();
    expect(st.matchSummary?.totalFirms).toBe(5);
    expect(st.activeResult?.passRatePct).toBeGreaterThan(60);

    await useBacktestStressStore.getState().updateCustomRule({ targetPct: 15, maxDdPct: 5, trailingDd: true }, report);
    expect(useBacktestStressStore.getState().selectedRuleId).toBe(CUSTOM_RULE_ID);
    expect(useBacktestStressStore.getState().activeResult?.rule.targetPct).toBe(15);
  });
});
