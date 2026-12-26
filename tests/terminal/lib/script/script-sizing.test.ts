import { describe, expect, it } from 'vitest';
import { getSymbolSpec } from '@/constants/symbols';
import { buildLoopAccountContext } from '@/lib/backtest/backtest-loop-telemetry';
import { DEFAULT_BACKTEST_CONFIG } from '@/lib/backtest/backtest.types';
import { runStrategyBacktest } from '@/lib/backtest/strategy-backtest-runner';
import type { Bar } from '@/lib/market/market.types';

function makeGoldBars(): Bar[] {
  const base = Date.UTC(2026, 0, 5, 8, 0) / 1000;
  // Bar 0-2 stable around 3600, bar 3 enters at 3600, bar 4 dips to 3570 hitting SL at 3575 (stopDist = 25).
  const candles: Array<[number, number, number, number]> = [
    [3598, 3604, 3594, 3600],
    [3600, 3605, 3595, 3600],
    [3600, 3606, 3594, 3600],
    [3600, 3605, 3595, 3600],
    [3598, 3601, 3570, 3578],
    [3578, 3585, 3574, 3582],
  ];
  return candles.map(([open, high, low, close], i) => ({
    time: base + i * 900, open, high, low, close, volume: 1000,
  }));
}

describe('Pine position sizing, syminfo.pointvalue, and Risk % mode', () => {
  const goldSpec = getSymbolSpec('GOLD');
  const zeroCostBase = { ...DEFAULT_BACKTEST_CONFIG, spreadPips: 0, commissionPerLot: 0, slippagePips: 0 };

  it('exposes syminfo.pointvalue = 100 on GOLD lots so dynamic qty sizes to exact 1% risk', () => {
    const code = `
//@version=5
strategy("PointValue Test", overlay=true)
if bar_index == 3
    stopDist = 25.0
    lotQty = (strategy.equity * 0.01) / (stopDist * syminfo.pointvalue)
    strategy.entry("L", strategy.long, qty=lotQty)
    strategy.exit("XL", "L", stop=close - stopDist, limit=close + 50.0)
`;
    const report = runStrategyBacktest({
      scriptId: 'pv-test', scriptName: 'PV', code, inputOverrides: {},
      bars: makeGoldBars(), symbol: 'GOLD', timeframe: '15m', spec: goldSpec,
      dataSourceLabel: 'TEST', config: { ...zeroCostBase, initialCapital: 10_000, sizingMode: 'lots' },
    });
    expect(report.error).toBeNull();
    expect(report.trades).toHaveLength(1);
    // $100 / (25 * 100) = 0.04 lots -> $25 drop * 0.04 * 100 = -$100.00 (-1.0% DD)
    expect(report.trades[0].lots).toBeCloseTo(0.04, 4);
    expect(report.trades[0].netPnl).toBeCloseTo(-100, 1);
    expect(report.metrics.maxDrawdownPct).toBeCloseTo(1.0, 1);
  });

  it('auto-sizes entries in Risk % mode from strategy.exit stop even if script passes oversized qty', () => {
    const code = `
//@version=5
strategy("Oversized Pine Script", overlay=true)
if bar_index == 3
    // Simulates a TradingView script passing 5 ounces as raw qty without syminfo.pointvalue
    strategy.entry("L", strategy.long, qty=5.0)
    strategy.exit("XL", "L", stop=close - 25.0, limit=close + 50.0)
`;
    const report = runStrategyBacktest({
      scriptId: 'risk-test', scriptName: 'Risk', code, inputOverrides: {},
      bars: makeGoldBars(), symbol: 'GOLD', timeframe: '15m', spec: goldSpec,
      dataSourceLabel: 'TEST', config: { ...zeroCostBase, initialCapital: 10_000, sizingMode: 'risk', riskPct: 0.5 },
    });
    expect(report.error).toBeNull();
    expect(report.trades).toHaveLength(1);
    // 0.5% of $10,000 = $50 -> $50 / (25 * 100) = 0.02 lots -> exact -$50.00 (-0.5% DD)
    expect(report.trades[0].lots).toBeCloseTo(0.02, 4);
    expect(report.trades[0].netPnl).toBeCloseTo(-50, 1);
    expect(report.metrics.maxDrawdownPct).toBeCloseTo(0.5, 1);
  });

  it('skips entries when qty <= 0 in lots mode instead of forcing micro-fills', () => {
    const code = `
//@version=5
strategy("Zero Qty Guard", overlay=true)
if bar_index == 3
    strategy.entry("L", strategy.long, qty=0)
`;
    const report = runStrategyBacktest({
      scriptId: 'zero-qty', scriptName: 'Zero', code, inputOverrides: {},
      bars: makeGoldBars(), symbol: 'GOLD', timeframe: '15m', spec: goldSpec,
      dataSourceLabel: 'TEST', config: { ...zeroCostBase, sizingMode: 'lots' },
    });
    expect(report.error).toBeNull();
    expect(report.trades).toHaveLength(0);
    expect(report.openPosition).toBeNull();
  });

  it('evaluates 1-arg and 2-arg math.round cleanly for lot and tick calculations', () => {
    const code = `
//@version=5
strategy("Math Round Lot Test", overlay=true)
if bar_index == 3
    stopDist = 25.0
    lotQty = math.max(0.01, math.round((strategy.equity * 0.01 / (stopDist * syminfo.pointvalue)) * 100) / 100)
    strategy.entry("L", strategy.long, qty=lotQty)
    strategy.exit("XL", "L", stop=close - stopDist, trail_points=math.round(15 / syminfo.mintick), trail_offset=math.round(10 / syminfo.mintick))
`;
    const report = runStrategyBacktest({
      scriptId: 'round-test', scriptName: 'Round', code, inputOverrides: {},
      bars: makeGoldBars(), symbol: 'GOLD', timeframe: '15m', spec: goldSpec,
      dataSourceLabel: 'TEST', config: { ...zeroCostBase, initialCapital: 10_000, sizingMode: 'lots' },
    });
    expect(report.error).toBeNull();
    expect(report.trades).toHaveLength(1);
    expect(report.trades[0].lots).toBeCloseTo(0.04, 4);
    expect(report.trades[0].netPnl).toBeCloseTo(-100, 1);
  });

  it('builds accurate account & volatility context for loop AI in lots and risk modes', () => {
    const bars = makeGoldBars();
    const lotsCtx = buildLoopAccountContext({ ...zeroCostBase, initialCapital: 10_000, defaultLots: 0.1, sizingMode: 'lots' }, goldSpec, bars);
    expect(lotsCtx).toContain('syminfo.pointvalue=100');
    expect(lotsCtx).toContain('mode=lots');
    expect(lotsCtx).toContain('median bar TR=');

    const riskCtx = buildLoopAccountContext({ ...zeroCostBase, initialCapital: 100_000, sizingMode: 'risk', riskPct: 0.5 }, goldSpec, bars);
    expect(riskCtx).toContain('mode=risk');
    expect(riskCtx).toContain('auto 0.5% equity risk/trade');
    expect(riskCtx).toContain('Omit qty=');
  });
});
