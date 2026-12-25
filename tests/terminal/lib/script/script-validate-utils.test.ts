import { describe, expect, it } from 'vitest';
import { getSymbolSpec } from '@/constants/symbols';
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
});
