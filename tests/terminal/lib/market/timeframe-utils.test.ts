import { describe, expect, it } from 'vitest';
import {
  bucketBarTime,
  formatTimeframeLong,
  mergeLiveTickIntoResampledBar,
  parseTimeframeSpec,
  resampleBars,
  resolveFetchPlan,
  TIMEFRAME_CATALOG,
} from '@/lib/market/timeframe-utils';
import { barTimeMatchesTimeframe } from '@/lib/market/market-series-utils';
import { useTimeframePrefsStore } from '@/stores/timeframe-prefs-state';
import type { Bar } from '@/lib/market/market.types';

describe('timeframe-utils', () => {
  it('exposes all 21 native MT5 timeframes plus preset 45m', () => {
    expect(TIMEFRAME_CATALOG.filter((t) => t.native)).toHaveLength(21);
    expect(TIMEFRAME_CATALOG.find((t) => t.id === '45m')?.native).toBe(false);
  });

  it('distinguishes 1m (minute) from 1M (month) and maps monthly wire token to MN1', () => {
    const min = parseTimeframeSpec('1m');
    const mon = parseTimeframeSpec('1M');
    expect(min).toMatchObject({ id: '1m', count: 1, unit: 'm', seconds: 60 });
    expect(mon).toMatchObject({ id: '1M', count: 1, unit: 'M', seconds: 2_592_000 });
    expect(parseTimeframeSpec('MN1')?.id).toBe('1M');
    expect(parseTimeframeSpec('3mo')?.id).toBe('3M');
    expect(parseTimeframeSpec('0m')).toBeNull();
    expect(parseTimeframeSpec('9999m')).toBeNull();

    expect(resolveFetchPlan('1m')).toMatchObject({ wireTf: '1m', isResampled: false, ratio: 1 });
    expect(resolveFetchPlan('1M')).toMatchObject({ wireTf: 'MN1', isResampled: false, ratio: 1 });
    expect(formatTimeframeLong('45m')).toBe('45 minutes');
    expect(formatTimeframeLong('3M')).toBe('3 months');
  });

  it('chooses the largest clean native MT5 base timeframe for resampled intervals', () => {
    expect(resolveFetchPlan('45m')).toMatchObject({ nativeTf: '15m', wireTf: '15m', ratio: 3, isResampled: true });
    expect(resolveFetchPlan('90m')).toMatchObject({ nativeTf: '30m', wireTf: '30m', ratio: 3, isResampled: true });
    expect(resolveFetchPlan('7m')).toMatchObject({ nativeTf: '1m', wireTf: '1m', ratio: 7, isResampled: true });
    expect(resolveFetchPlan('10H')).toMatchObject({ nativeTf: '2H', wireTf: '2H', ratio: 5, isResampled: true });
    expect(resolveFetchPlan('2D')).toMatchObject({ nativeTf: '1D', wireTf: '1D', ratio: 2, isResampled: true });
    expect(resolveFetchPlan('3M')).toMatchObject({ nativeTf: '1M', wireTf: 'MN1', ratio: 3, isResampled: true });
  });

  it('resamples 15m OHLCV bars into exact 45m candles and merges live tick rollover', () => {
    const t0 = Date.UTC(2026, 0, 5, 0, 0, 0) / 1000;
    const bars15: Bar[] = [
      { time: t0, open: 100, high: 105, low: 98, close: 102, volume: 10 },
      { time: t0 + 900, open: 102, high: 108, low: 101, close: 106, volume: 20 },
      { time: t0 + 1800, open: 106, high: 107, low: 103, close: 104, volume: 15 },
      { time: t0 + 2700, open: 104, high: 110, low: 103, close: 109, volume: 30 },
    ];
    const bars45 = resampleBars(bars15, '45m');
    expect(bars45).toEqual([
      { time: t0, open: 100, high: 108, low: 98, close: 104, volume: 45 },
      { time: t0 + 2700, open: 104, high: 110, low: 103, close: 109, volume: 30 },
    ]);

    const sameBucket = mergeLiveTickIntoResampledBar(
      bars45[1],
      { time: t0 + 3600, open: 109, high: 112, low: 108, close: 111, volume: 12 },
      113,
      '45m',
    );
    expect(sameBucket).toMatchObject({ time: t0 + 2700, open: 104, high: 113, low: 103, close: 113 });

    const nextBucket = mergeLiveTickIntoResampledBar(
      sameBucket,
      { time: t0 + 5400, open: 113, high: 114, low: 112, close: 112.5, volume: 5 },
      112.2,
      '45m',
    );
    expect(nextBucket).toEqual({ time: t0 + 5400, open: 113, high: 114, low: 112, close: 112.2, volume: 5 });
  });

  it('buckets monthly and quarterly bars on UTC calendar month boundaries', () => {
    const feb = Date.UTC(2026, 1, 1, 0, 0, 0) / 1000;
    const apr = Date.UTC(2026, 3, 1, 0, 0, 0) / 1000;
    expect(bucketBarTime(feb, '3M')).toBe(Date.UTC(2026, 0, 1, 0, 0, 0) / 1000);
    expect(bucketBarTime(apr, '3M')).toBe(Date.UTC(2026, 3, 1, 0, 0, 0) / 1000);
    expect(barTimeMatchesTimeframe(feb, 2_592_000)).toBe(true);
    expect(barTimeMatchesTimeframe(feb + 86_400, 2_592_000)).toBe(false);
  });

  it('persists starred favorites and custom intervals while keeping at least one favorite', () => {
    const store = useTimeframePrefsStore.getState();
    const added = store.addCustomInterval(7, 'm');
    expect(added).toEqual({ ok: true, id: '7m' });
    expect(useTimeframePrefsStore.getState().customIntervals).toContain('7m');
    expect(useTimeframePrefsStore.getState().favorites).toContain('7m');

    store.removeCustomInterval('7m');
    expect(useTimeframePrefsStore.getState().customIntervals).not.toContain('7m');
    expect(useTimeframePrefsStore.getState().favorites).not.toContain('7m');

    const favs = [...useTimeframePrefsStore.getState().favorites];
    for (const f of favs) useTimeframePrefsStore.getState().toggleFavorite(f);
    expect(useTimeframePrefsStore.getState().favorites.length).toBe(1);
  });
});
