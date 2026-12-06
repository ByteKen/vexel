import { describe, expect, it } from 'vitest';
import { computeVisibleBarsPriceRange } from '@/components/features/chart/chart-viewport-utils';
import {
  isPriceRangePlausible,
  sanitizeWorkspacePrefs,
  upsertViewportMap,
} from '@/lib/persistence/chart-state-storage';
import type { ChartViewportState } from '@/lib/persistence/chart-state-storage';
import type { Bar } from '@/lib/market/market.types';

const makeBars = (low: number, high: number): Bar[] => [
  { time: 1_700_000_000, open: low, high, low, close: (low + high) / 2, volume: 100 },
  { time: 1_700_000_900, open: (low + high) / 2, high: high + 2, low: low - 2, close: high, volume: 120 },
];

describe('chart-state-storage', () => {
  it('sanitizes persisted workspace preferences and drops invalid values', () => {
    const clean = sanitizeWorkspacePrefs({
      symbol: 'NAS100',
      timeframe: '4H',
      chartPanMode: 'free',
      showEma: false,
      blotterHeight: 999,
      rightDockTab: 'bogus',
      blotterTab: 'history',
    });
    expect(clean.symbol).toBe('NAS100');
    expect(clean.timeframe).toBe('4H');
    expect(clean.chartPanMode).toBe('free');
    expect(clean.showEma).toBe(false);
    expect(clean.blotterHeight).toBe(620);
    expect(clean.rightDockTab).toBeUndefined();
    expect(clean.blotterTab).toBe('history');
  });

  it('prunes saved viewports using LRU timestamp order', () => {
    const entry = (updatedAtMs: number): ChartViewportState => ({
      barSpacing: 8,
      rightOffset: 12,
      updatedAtMs,
    });
    let map: Record<string, ChartViewportState> = {
      'A:15m': entry(10),
      'B:15m': entry(30),
      'C:15m': entry(20),
    };
    map = upsertViewportMap(map, 'D:15m', entry(40), 3);
    expect(Object.keys(map).sort()).toEqual(['B:15m', 'C:15m', 'D:15m']);
  });

  it('allows generous free-pan ranges while rejecting cross-symbol stale ranges', () => {
    const goldBars = makeBars(3620, 3680);
    expect(isPriceRangePlausible({ from: 3500, to: 3800 }, goldBars)).toBe(true);
    expect(isPriceRangePlausible({ from: 3750, to: 3900 }, goldBars)).toBe(true);
    expect(isPriceRangePlausible({ from: 1.05, to: 1.12 }, goldBars)).toBe(false);
    expect(isPriceRangePlausible({ from: 3680, to: 3620 }, goldBars)).toBe(false);

    // GOLD scale (3700..3810) rejected for BTCUSD (45308..45902), and fallback fits BTC bars cleanly
    const btcBars = makeBars(45308.75, 45902.35);
    expect(isPriceRangePlausible({ from: 3700, to: 3810 }, btcBars)).toBe(false);
    const fitted = computeVisibleBarsPriceRange(btcBars, { from: 0, to: 1 })!;
    expect(fitted.from).toBeLessThan(45306.75);
    expect(fitted.to).toBeGreaterThan(45904.35);
    expect(isPriceRangePlausible(fitted, btcBars)).toBe(true);
    // Out-of-bounds future whitespace logical range falls back to recent candles
    const fallback = computeVisibleBarsPriceRange(btcBars, { from: 50, to: 120 })!;
    expect(isPriceRangePlausible(fallback, btcBars)).toBe(true);
  });
});
