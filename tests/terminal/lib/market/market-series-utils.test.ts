import { describe, expect, it } from 'vitest';
import {
  barTimeMatchesTimeframe,
  buildMarketDataset,
  computeRemainingBarSeconds,
  formatBarCountdown,
  mergeHistoricalBars,
  mergeTailBars,
  resolveBarCountdownText,
  timeframeSeconds,
  upsertLiveBar,
} from '@/lib/market/market-series-utils';
import type { Bar } from '@/lib/market/market.types';

describe('market-series-utils', () => {
  it('maps supported timeframes to unix seconds', () => {
    expect(timeframeSeconds('1m')).toBe(60);
    expect(timeframeSeconds('15m')).toBe(900);
    expect(timeframeSeconds('1H')).toBe(3600);
    expect(timeframeSeconds('1D')).toBe(86400);
  });

  it('sorts, deduplicates bars and computes EMA-21, session VWAP, and openDayPrice', () => {
    const day1 = 1_764_720_000;
    const day2 = day1 + 86_400;
    const bars: Bar[] = [
      { time: day2 + 900, open: 3680, high: 3685, low: 3674, close: 3675, volume: 200 },
      { time: day1, open: 3650, high: 3660, low: 3648, close: 3658, volume: 100 },
      { time: day2, open: 3662, high: 3682, low: 3660, close: 3680, volume: 100 },
      { time: day2, open: 3662, high: 3684, low: 3660, close: 3681, volume: 150 },
    ];

    const ds = buildMarketDataset(bars, 2);
    expect(ds.bars).toHaveLength(3);
    expect(ds.bars[0].time).toBe(day1);
    expect(ds.bars[1].close).toBe(3681);
    expect(ds.openDayPrice).toBe(3662);
    expect(ds.ema21).toHaveLength(3);
    expect(ds.vwap).toHaveLength(3);
    expect(ds.sparkline).toEqual([3658, 3681, 3675]);
  });

  it('merges same-timestamp ticks, appends new bars, and ignores stale timestamps', () => {
    const base: Bar[] = [{ time: 1800, open: 10, high: 12, low: 9, close: 11, volume: 50 }];
    upsertLiveBar(base, { time: 900, open: 8, high: 9, low: 7, close: 8, volume: 10 });
    expect(base).toHaveLength(1);

    upsertLiveBar(base, { time: 1800, open: 10, high: 13, low: 9, close: 12.5, volume: 80 });
    expect(base).toHaveLength(1);
    expect(base[0].close).toBe(12.5);

    upsertLiveBar(base, { time: 2700, open: 12.5, high: 14, low: 12, close: 13, volume: 20 });
    expect(base).toHaveLength(2);
  });

  it('computes and formats remaining candle countdown across intraday and weekly timeframes', () => {
    expect(computeRemainingBarSeconds(1800, 900, 2_363_000)).toBe(337);
    expect(computeRemainingBarSeconds(1800, 900, 2_800_000)).toBe(0);
    expect(formatBarCountdown(337)).toBe('05:37');
    expect(formatBarCountdown(9)).toBe('00:09');
    expect(formatBarCountdown(7_508)).toBe('02:05:08');
    expect(formatBarCountdown(2 * 86_400 + 4 * 3_600 + 12 * 60)).toBe('2d 04:12');
  });

  it('rejects stale cross-timeframe ticks while accepting valid active-timeframe bars', () => {
    const day0 = 1_764_720_000; // midnight UTC
    // Stale 15m bar (14:00) arriving while viewing 1m at 14:07:22 -> rejected
    const bar1400 = day0 + 14 * 3600;
    const now1407 = (bar1400 + 7 * 60 + 22) * 1000;
    expect(barTimeMatchesTimeframe(bar1400, 60, bar1400 + 6 * 60, now1407)).toBe(false);
    expect(barTimeMatchesTimeframe(bar1400, 60, 0, now1407)).toBe(false);
    // Live 1m bar (14:07) at 14:07:22 -> accepted
    expect(barTimeMatchesTimeframe(bar1400 + 7 * 60, 60, bar1400 + 6 * 60, now1407)).toBe(true);
    // Stale 15m bar (14:15) arriving while viewing 1D -> rejected
    expect(barTimeMatchesTimeframe(bar1400 + 900, 86_400, day0, now1407)).toBe(false);
    // Valid 1D bar -> accepted
    expect(barTimeMatchesTimeframe(day0, 86_400, day0, now1407)).toBe(true);
    // Weekly bar (Sunday epoch alignment relative to last weekly bar)
    const sun0 = 3 * 86_400; // 1970-01-04 Sunday
    expect(barTimeMatchesTimeframe(sun0 + 900, 604_800, sun0, 0)).toBe(false);
    expect(barTimeMatchesTimeframe(sun0 + 604_800, 604_800, sun0, 0)).toBe(true);
  });

  it('hides countdown when market is closed, stale, or offline, and renders when live', () => {
    const brokerOffsetSec = 7200; // GMT+2 XMGlobal winter
    // Friday 21:55 UTC (= 23:55 broker) final 5m candle
    const friLast5mBrokerSec = Math.floor(Date.UTC(2026, 11, 4, 23, 55, 0) / 1000);
    const friLastTickBrokerMs = Date.UTC(2026, 11, 4, 23, 58, 30);
    const satMorningUtcMs = Date.UTC(2026, 11, 4, 23, 38, 0); // Sat 07:38 PHT (market closed 98m ago)

    // Closed weekend 5m bar -> hidden
    expect(
      resolveBarCountdownText({
        lastBarTimeSec: friLast5mBrokerSec,
        stepSec: 300,
        utcNowMs: satMorningUtcMs,
        brokerOffsetSec,
        connected: true,
        lastTickBrokerMs: friLastTickBrokerMs,
        lastLiveTickLocalMs: null,
      }),
    ).toBe('');

    // Closed weekend 1W bar (bar end is Sunday, but tick frozen 98m ago) -> hidden
    const sunWeeklyOpenSec = Math.floor(Date.UTC(2026, 10, 29, 0, 0, 0) / 1000);
    expect(
      resolveBarCountdownText({
        lastBarTimeSec: sunWeeklyOpenSec,
        stepSec: 604_800,
        utcNowMs: satMorningUtcMs,
        brokerOffsetSec,
        connected: true,
        lastTickBrokerMs: friLastTickBrokerMs,
        lastLiveTickLocalMs: null,
      }),
    ).toBe('');

    // Uncalibrated fresh weekend launch (offset null, no advancing ticks) -> hidden (no wall-clock modulo loop)
    expect(
      resolveBarCountdownText({
        lastBarTimeSec: friLast5mBrokerSec,
        stepSec: 300,
        utcNowMs: satMorningUtcMs,
        brokerOffsetSec: null,
        connected: true,
        lastTickBrokerMs: friLastTickBrokerMs,
        lastLiveTickLocalMs: null,
      }),
    ).toBe('');

    // Live Friday session 5m bar with 90s remaining -> 01:30
    const liveFriUtcMs = Date.UTC(2026, 11, 4, 21, 58, 30);
    expect(
      resolveBarCountdownText({
        lastBarTimeSec: friLast5mBrokerSec,
        stepSec: 300,
        utcNowMs: liveFriUtcMs,
        brokerOffsetSec,
        connected: true,
        lastTickBrokerMs: friLastTickBrokerMs - 2_000,
        lastLiveTickLocalMs: liveFriUtcMs - 2_000,
      }),
    ).toBe('01:30');

    // Disconnected -> hidden even inside active candle
    expect(
      resolveBarCountdownText({
        lastBarTimeSec: friLast5mBrokerSec,
        stepSec: 300,
        utcNowMs: liveFriUtcMs,
        brokerOffsetSec,
        connected: false,
        lastTickBrokerMs: friLastTickBrokerMs - 2_000,
        lastLiveTickLocalMs: liveFriUtcMs - 2_000,
      }),
    ).toBe('');

    // Live 24/7 crypto on weekend without cached brokerOffsetSec yet -> uses live advancing tick
    const btcBarSec = Math.floor(Date.UTC(2026, 11, 5, 1, 35, 0) / 1000);
    const btcTickMs = Date.UTC(2026, 11, 5, 1, 37, 55);
    expect(
      resolveBarCountdownText({
        lastBarTimeSec: btcBarSec,
        stepSec: 300,
        utcNowMs: satMorningUtcMs,
        brokerOffsetSec: null,
        connected: true,
        lastTickBrokerMs: btcTickMs,
        lastLiveTickLocalMs: satMorningUtcMs - 5_000,
      }),
    ).toBe('02:00');
  });

  it('prepends older paginated bars deduplicated without touching live tail and caps at maxBars', () => {
    const existing: Bar[] = [
      { time: 1800, open: 10, high: 12, low: 9, close: 11, volume: 50 },
      { time: 2100, open: 11, high: 14, low: 10, close: 13.5, volume: 90 },
    ];
    const older: Bar[] = [
      { time: 1500, open: 8, high: 10, low: 7, close: 9, volume: 40 },
      { time: 1200, open: 7, high: 9, low: 6, close: 8, volume: 30 },
      { time: 1800, open: 99, high: 99, low: 99, close: 99, volume: 999 }, // overlapping — must keep live tail
    ];
    const res = mergeHistoricalBars(existing, older, 10);
    expect(res.addedCount).toBe(2);
    expect(res.bars.map((b) => b.time)).toEqual([1200, 1500, 1800, 2100]);
    expect(res.bars[2].close).toBe(11);

    // Enforces maxBars keeping the newest bars
    const capped = mergeHistoricalBars(existing, older, 3);
    expect(capped.addedCount).toBe(1);
    expect(capped.bars.map((b) => b.time)).toEqual([1500, 1800, 2100]);

    // Tail refresh preserves earlier scrolled-back bars while updating overlapping tail
    const refreshed = mergeTailBars(res.bars, [
      { time: 1800, open: 10, high: 12, low: 9, close: 11.2, volume: 55 },
      { time: 2100, open: 11.2, high: 15, low: 11, close: 14, volume: 120 },
      { time: 2400, open: 14, high: 16, low: 13, close: 15, volume: 60 },
    ], 10);
    expect(refreshed.map((b) => b.time)).toEqual([1200, 1500, 1800, 2100, 2400]);
    expect(refreshed[2].close).toBe(11.2);
  });
});
