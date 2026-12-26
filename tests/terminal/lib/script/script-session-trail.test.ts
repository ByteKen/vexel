import { describe, expect, it } from 'vitest';
import { getSymbolSpec } from '@/constants/symbols';
import {
  isTransientLoopAiError,
  pickLoopArchetype,
  summarizeTriedFamilies,
} from '@/lib/backtest/backtest-loop-telemetry';
import { DEFAULT_BACKTEST_CONFIG } from '@/lib/backtest/backtest.types';
import { runStrategyBacktest } from '@/lib/backtest/strategy-backtest-runner';
import type { Bar } from '@/lib/market/market.types';

describe('Pine session time built-ins, trailing stops, and loop resilience', () => {
  it('evaluates UTC hour, minute, dayofweek, dayofmonth, and dayofweek.* session filters', () => {
    // 2026-01-05 is a Monday (dayofweek == 2, dayofweek.monday == 2)
    const baseSec = Date.UTC(2026, 0, 5, 6, 0, 0) / 1000;
    const bars: Bar[] = Array.from({ length: 24 }, (_, i) => {
      const px = 2500 + i * 2;
      return { time: baseSec + i * 3600, open: px, high: px + 3, low: px - 1, close: px + 2, volume: 100 };
    });

    const code = [
      '//@version=5',
      'strategy("London Session Filter", overlay=true)',
      'inLondon = hour >= 8 and hour < 11 and dayofweek == dayofweek.monday and hour(time) == hour',
      'if strategy.position_size == 0 and inLondon',
      '    strategy.entry("L", strategy.long)',
      'if strategy.position_size > 0 and hour >= 12',
      '    strategy.close("L")',
    ].join('\n');

    const report = runStrategyBacktest({
      scriptId: 'sess-1', scriptName: 'London Session Filter', code, inputOverrides: {},
      bars, symbol: 'GOLD', timeframe: '1h', spec: getSymbolSpec('GOLD'),
      dataSourceLabel: 'Synthetic', config: DEFAULT_BACKTEST_CONFIG,
    });
    expect(report.error).toBeNull();
    expect(report.trades).toHaveLength(1);
    expect(new Date(report.trades[0].entryTime * 1000).getUTCHours()).toBe(8);
    expect(new Date(report.trades[0].exitTime * 1000).getUTCHours()).toBe(12);
  });

  it('activates and ratchets strategy.exit trailing stops without intrabar lookahead', () => {
    const baseSec = Date.UTC(2026, 0, 5, 8, 0, 0) / 1000;
    const opens  = [100,   100,   101, 105, 111, 116, 117, 112];
    const closes = [100,   100,   104, 110, 115, 118, 113, 110];
    const highs  = [100.5, 100.5, 105, 111, 116, 120, 117, 112];
    const lows   = [99.5,  99.5,  100, 104, 109, 114, 112, 108];
    const bars: Bar[] = closes.map((c, i) => ({
      time: baseSec + i * 900, open: opens[i], high: highs[i], low: lows[i], close: c, volume: 100,
    }));

    // Enter on bar 1 at ~100, activate trail at 108, trail offset = 500 ticks (= $5.00 at 0.01 mintick).
    // Bar 5 reaches high 120 -> ratchets trailStop to 115 for bar 6 -> bar 6 low 112 triggers profitable trail exit!
    const code = [
      '//@version=5',
      'strategy("Trail Test", overlay=true)',
      'if bar_index == 1 and strategy.position_size == 0',
      '    strategy.entry("L", strategy.long)',
      'if strategy.position_size > 0',
      '    strategy.exit("LX", "L", stop=90, trail_price=108, trail_offset=500)',
    ].join('\n');

    const report = runStrategyBacktest({
      scriptId: 'trail-1', scriptName: 'Trail Test', code, inputOverrides: {},
      bars, symbol: 'GOLD', timeframe: '15m', spec: getSymbolSpec('GOLD'),
      dataSourceLabel: 'Synthetic', config: { ...DEFAULT_BACKTEST_CONFIG, spreadPips: 0, slippagePips: 0, commissionPerLot: 0 },
    });
    expect(report.error).toBeNull();
    expect(report.trades).toHaveLength(1);
    expect(report.trades[0].exitBarIndex).toBe(6);
    expect(report.trades[0].exitPrice).toBeCloseTo(115, 1);
    expect(report.trades[0].netPnl).toBeGreaterThan(0);
    // Entry=100, initial stop=90 (1R = $10/oz), trail exit=115 (+$15/oz) -> strictly +1.50R (not distorted by trailed SL)
    expect(report.trades[0].rMultiple).toBeCloseTo(1.5, 2);
    expect(report.metrics.avgRMultiple).toBeCloseTo(1.5, 2);
  });

  it('does not double-charge half-spread on SL fills when spreadPips > 0', () => {
    const baseSec = Date.UTC(2026, 0, 5, 8, 0, 0) / 1000;
    const bars: Bar[] = [
      { time: baseSec, open: 100, high: 101, low: 99, close: 100, volume: 100 },
      { time: baseSec + 900, open: 100, high: 101, low: 99, close: 100, volume: 100 },
      { time: baseSec + 1800, open: 100, high: 100.5, low: 89, close: 92, volume: 100 },
    ];
    const code = [
      '//@version=5',
      'strategy("SL Spread Parity", overlay=true)',
      'if bar_index == 1 and strategy.position_size == 0',
      '    strategy.entry("L", strategy.long)',
      '    strategy.exit("LX", "L", stop=90)',
    ].join('\n');
    const report = runStrategyBacktest({
      scriptId: 'sl-spr', scriptName: 'SL Spread Parity', code, inputOverrides: {},
      bars, symbol: 'GOLD', timeframe: '15m', spec: getSymbolSpec('GOLD'),
      dataSourceLabel: 'Synthetic',
      config: { ...DEFAULT_BACKTEST_CONFIG, spreadPips: 2.0, slippagePips: 0, commissionPerLot: 0 },
    });
    expect(report.error).toBeNull();
    expect(report.trades).toHaveLength(1);
    // GOLD pipSize=0.1 -> halfSpread=0.1. Entry fills at 100.1, SL triggers at bid<=90 and fills cleanly at 90.0 (not 89.9).
    expect(report.trades[0].entryPrice).toBeCloseTo(100.1, 4);
    expect(report.trades[0].exitPrice).toBeCloseTo(90.0, 4);
  });

  it('rotates distinct loop archetypes, summarizes tried families, and detects Cloudflare 530 tunnel blips', () => {
    const a0 = pickLoopArchetype(0);
    const a1 = pickLoopArchetype(1);
    const a2 = pickLoopArchetype(2);
    expect(new Set([a0, a1, a2]).size).toBe(3);

    const fams = summarizeTriedFamilies([
      { name: 'A', family: 'Session ORB', failedGate: 'pf', isPf: 1.1, isDdPct: 5, isTrades: 30, isWinRate: 45 },
      { name: 'B', family: 'Session ORB', failedGate: 'dd', isPf: 1.5, isDdPct: 14, isTrades: 40, isWinRate: 48 },
      { name: 'C', family: 'Volatility Squeeze', failedGate: 'pf', isPf: 1.2, isDdPct: 6, isTrades: 35, isWinRate: 42 },
    ]);
    expect(fams).toEqual(['Session ORB (2)', 'Volatility Squeeze']);

    expect(isTransientLoopAiError('custom (530 <unknown status code>): Cloudflare Tunnel error')).toBe(true);
    expect(isTransientLoopAiError('AI_STREAM_READ: timed out')).toBe(true);
    expect(isTransientLoopAiError('Invalid API key')).toBe(false);
  });
});
