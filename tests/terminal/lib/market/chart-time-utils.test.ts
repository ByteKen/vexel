import { describe, expect, it } from 'vitest';
import {
  buildFutureWhitespace,
  estimateBrokerOffsetSec,
  eventUtcMsToChartSec,
  formatClock12h,
  formatClock12hWithSeconds,
  formatCrosshairTime12h,
  formatTickMark12h,
  futureBarCount,
  getBrokerOffsetSec,
  recordBrokerTickTime,
  snapEventToBarSlot,
} from '@/lib/market/chart-time-utils';

describe('chart-time-utils', () => {
  it('formats 24-hour times as 12-hour AM/PM labels', () => {
    expect(formatClock12h(0, 0)).toBe('12:00 AM');
    expect(formatClock12h(0, 0, true)).toBe('12 AM');
    expect(formatClock12h(0, 15, true)).toBe('12:15 AM');
    expect(formatClock12h(9, 0, true)).toBe('9 AM');
    expect(formatClock12h(12, 0)).toBe('12:00 PM');
    expect(formatClock12h(12, 0, true)).toBe('12 PM');
    expect(formatClock12h(15, 30, true)).toBe('3:30 PM');
    expect(formatClock12h(23, 45)).toBe('11:45 PM');
    expect(formatClock12hWithSeconds(13, 5, 9)).toBe('1:05:09 PM');
  });

  it('formats tick marks and crosshair timestamps without shifting daily dates', () => {
    const dec4Noon = Math.floor(Date.UTC(2026, 11, 4, 14, 30, 0) / 1000);
    expect(formatTickMark12h(dec4Noon, 0, null, false)).toBe('2026');
    expect(formatTickMark12h(dec4Noon, 1, null, false)).toBe('Dec');
    expect(formatTickMark12h(dec4Noon, 2, null, false)).toBe('Dec 4');
    expect(formatTickMark12h(dec4Noon, 3, null, false)).toBe('2:30 PM');
    expect(formatCrosshairTime12h(dec4Noon, null, false)).toBe('Dec 4, 2:30 PM');

    const dec4Midnight = Math.floor(Date.UTC(2026, 11, 4, 0, 0, 0) / 1000);
    expect(formatCrosshairTime12h(dec4Midnight, 7200, true)).toBe('Dec 4, 2026');
    expect(formatTickMark12h(dec4Midnight, 2, 7200, true)).toBe('Dec 4');
  });

  it('estimates MT5 broker timezone offset snapped to 30m and rejects stale weekend quotes', () => {
    const utcNowMs = Date.UTC(2026, 11, 4, 12, 4, 30);
    // XMGlobal GMT+2 broker clock (+7200s) with 3s network jitter
    expect(estimateBrokerOffsetSec(utcNowMs / 1000 + 7197, utcNowMs)).toBe(7200);
    // GMT+0 broker
    expect(estimateBrokerOffsetSec(utcNowMs / 1000 - 2, utcNowMs)).toBe(0);
    // Stale 48h weekend quote
    expect(estimateBrokerOffsetSec(utcNowMs / 1000 - 48 * 3600, utcNowMs)).toBeNull();
  });

  it('builds monotonically increasing future whitespace slots and maps UTC events to chart slots', () => {
    const ws = buildFutureWhitespace(1_000_000, 900, 3);
    expect(ws).toEqual([{ time: 1_000_900 }, { time: 1_001_800 }, { time: 1_002_700 }]);
    expect(futureBarCount('15m')).toBeGreaterThanOrEqual(100);

    const nfpUtcMs = Date.UTC(2026, 11, 4, 13, 30, 0);
    const chartSec = eventUtcMsToChartSec(nfpUtcMs, 7200);
    expect(chartSec).toBe(Date.UTC(2026, 11, 4, 15, 30, 0) / 1000);
    expect(snapEventToBarSlot(chartSec, 3600)).toBe(Date.UTC(2026, 11, 4, 15, 0, 0) / 1000);
    expect(snapEventToBarSlot(chartSec, 900)).toBe(chartSec);
  });

  it('requires two lockstep advancing ticks per symbol before calibrating broker offset', () => {
    const baseUtc = Date.UTC(2026, 11, 4, 14, 0, 0);
    const gmt2Broker = baseUtc + 7200 * 1000;
    // Frozen weekend ticks across different symbols must not calibrate/drift offset
    expect(recordBrokerTickTime(baseUtc - 3600 * 1000, baseUtc, 'SYM_GOLD_WKD')).toBe(false);
    expect(recordBrokerTickTime(baseUtc - 3595 * 1000, baseUtc + 2_000, 'SYM_US30_WKD')).toBe(false);
    expect(recordBrokerTickTime(baseUtc - 3600 * 1000, baseUtc + 5_000, 'SYM_GOLD_WKD')).toBe(false);
    // Two real-time ticks advancing 1:1 on the same symbol calibrate to +7200s
    expect(recordBrokerTickTime(gmt2Broker, baseUtc, 'SYM_LIVE')).toBe(false);
    recordBrokerTickTime(gmt2Broker + 1_500, baseUtc + 1_500, 'SYM_LIVE');
    expect(getBrokerOffsetSec()).toBe(7200);
  });
});
