import { describe, expect, it } from 'vitest';
import { getSymbolSpec } from '@/constants/symbols';
import { DEFAULT_BACKTEST_CONFIG } from '@/lib/backtest/backtest.types';
import { resolveEffectiveBarCap, resolveEffectiveMcpBacktestConfig } from '@/lib/script/script-mcp-validate';
import { evaluateScript } from '@/lib/script/script-runtime';
import { validatePineScriptLocally } from '@/lib/script/script-validate-utils';
import type { Bar } from '@/lib/market/market.types';

function makeTrendingBars(count = 60): Bar[] {
  const base = 1_765_000_000;
  const bars: Bar[] = [];
  for (let i = 0; i < count; i += 1) {
    const wave = Math.sin(i / 5) * 12;
    const o = 3600 + wave;
    const c = 3600 + Math.sin((i + 1) / 5) * 12;
    bars.push({
      time: base + i * 900,
      open: o,
      high: Math.max(o, c) + 2.5,
      low: Math.min(o, c) - 2.5,
      close: c,
      volume: 100 + i,
    });
  }
  return bars;
}

describe('script-validate-utils', () => {
  const spec = getSymbolSpec('GOLD');
  const bars = makeTrendingBars(60);

  it('compiles and summarizes outputs for a valid Pine v5 indicator', () => {
    const code = [
      '//@version=5',
      'indicator("Fast EMA", overlay=true)',
      'len = input.int(9, "Length")',
      'plot(ta.ema(close, len), color=color.green)',
    ].join('\n');
    const res = validatePineScriptLocally({ code, bars, symbol: 'GOLD', timeframe: '15m', spec });
    expect(res.ok).toBe(true);
    expect(res.isStrategy).toBe(false);
    expect(res.title).toBe('Fast EMA');
    expect(res.outputs?.plots).toBe(1);
    expect(res.outputs?.inputs).toBe(1);
    expect(res.backtest).toBeNull();
  });

  it('catches syntax/runtime errors with exact line numbers and surfaces compatibility warnings', () => {
    const bad = [
      '//@version=5',
      'indicator("Broken", shortname="BRK")',
      'x = undefined_var + 1',
      'plot(x)',
    ].join('\n');
    const res = validatePineScriptLocally({ code: bad, bars, symbol: 'GOLD', timeframe: '15m', spec });
    expect(res.ok).toBe(false);
    expect(res.error?.line).toBe(3);
    expect(res.warnings.some((w) => w.includes('shorttitle='))).toBe(true);
  });

  it('runs Strategy Tester backtest metrics automatically on valid strategies', () => {
    const strat = [
      '//@version=5',
      'strategy("EMA Cross", overlay=true)',
      'fast = ta.ema(close, 3)',
      'slow = ta.ema(close, 8)',
      'if ta.crossover(fast, slow)',
      '    strategy.entry("Long", strategy.long)',
      'if ta.crossunder(fast, slow)',
      '    strategy.close("Long")',
    ].join('\n');
    const res = validatePineScriptLocally({ code: strat, bars, symbol: 'GOLD', timeframe: '15m', spec, runBacktest: true });
    expect(res.ok).toBe(true);
    expect(res.isStrategy).toBe(true);
    expect(res.backtest).not.toBeNull();
    expect(res.backtest!.totalTrades).toBeGreaterThan(0);
  });

  it('respects custom BacktestConfig (Risk%) and MCP bar/sizing overrides cleanly', () => {
    const cfg = resolveEffectiveMcpBacktestConfig(DEFAULT_BACKTEST_CONFIG, {
      sizingMode: 'risk',
      riskPct: 0.5,
      spreadPips: 2.2,
    });
    expect(cfg.sizingMode).toBe('risk');
    expect(cfg.riskPct).toBe(0.5);
    expect(cfg.spreadPips).toBe(2.2);
    expect(resolveEffectiveBarCap(100_000, 20_000, 120_000)).toBe(100_000);
    expect(resolveEffectiveBarCap(null, null, 85_000)).toBe(20_000);

    const strat = [
      '//@version=5',
      'strategy("Risk Config Check", overlay=true)',
      'if bar_index == 10',
      '    strategy.entry("L", strategy.long)',
      '    strategy.exit("XL", "L", stop=close - 10, limit=close + 20)',
    ].join('\n');
    const res = validatePineScriptLocally({
      code: strat, bars, symbol: 'GOLD', timeframe: '15m', spec, runBacktest: true, config: cfg, dataSource: 'SQLite GOLD 15m',
    });
    expect(res.ok).toBe(true);
    expect(res.dataSource).toBe('SQLite GOLD 15m');
    expect(res.configUsed?.sizingMode).toBe('risk');
    expect(res.configUsed?.riskPct).toBe(0.5);
  });

  it('clamps ta.sar to prior two bars lows/highs per Wilder Parabolic SAR rules', () => {
    const base = 1_765_000_000;
    // Strong rally followed by a sharp lower wick on bar 4 so raw SAR step would overshoot prev2 low if unclamped.
    const sarBars: Bar[] = [
      { time: base, open: 100, high: 102, low: 99, close: 101, volume: 10 },
      { time: base + 900, open: 101, high: 110, low: 100, close: 109, volume: 10 },
      { time: base + 1800, open: 109, high: 120, low: 108, close: 119, volume: 10 },
      { time: base + 2700, open: 119, high: 135, low: 105, close: 132, volume: 10 },
      { time: base + 3600, open: 132, high: 138, low: 106, close: 136, volume: 10 },
    ];
    const code = [
      '//@version=5',
      'indicator("SAR Clamp", overlay=true)',
      'plot(ta.sar(0.2, 0.2, 0.5))',
    ].join('\n');
    const ev = evaluateScript(code, sarBars, { symbol: 'GOLD', timeframe: '15m', mintick: 0.01 });
    expect(ev.ok).toBe(true);
    const pts = ev.plots[0].points.map((p) => p.value);
    // On bar 4 (still bullish, low=106 >= min(105, 108)=105), SAR must stay <= min(bar3.low=105, bar2.low=108) = 105.
    expect(pts[4]).not.toBeNull();
    expect(pts[4]!).toBeLessThanOrEqual(105);
  });
});
