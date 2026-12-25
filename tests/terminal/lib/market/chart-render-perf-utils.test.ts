import { describe, expect, it } from 'vitest';
import {
  computeAdaptiveScriptThrottleMs,
  lowerBoundBarTime,
  mergeBgColorRuns,
  resolveVisibleBarBounds,
  sliceBarsByTimeRange,
} from '@/lib/market/chart-render-perf-utils';
import type { Bar } from '@/lib/market/market.types';

function makeBars(times: number[]): Bar[] {
  return times.map((time) => ({ time, open: 100, high: 101, low: 99, close: 100, volume: 10 }));
}

describe('chart-render-perf-utils', () => {
  it('clamps visible logical ranges safely with overscan padding', () => {
    expect(resolveVisibleBarBounds(0, { from: 0, to: 10 })).toBeNull();
    expect(resolveVisibleBarBounds(200, null)).toEqual({ i0: 0, i1: 199 });
    expect(resolveVisibleBarBounds(200, { from: 10.4, to: 40.2 }, 2)).toEqual({ i0: 8, i1: 43 });
    expect(resolveVisibleBarBounds(200, { from: -50, to: 10 }, 2)).toEqual({ i0: 0, i1: 12 });
    expect(resolveVisibleBarBounds(200, { from: 250, to: 300 }, 2)).toBeNull();
  });

  it('binary-searches and slices sorted bars by timestamp', () => {
    const bars = makeBars([100, 200, 300, 400, 500]);
    expect(lowerBoundBarTime(bars, 50)).toBe(0);
    expect(lowerBoundBarTime(bars, 200)).toBe(1);
    expect(lowerBoundBarTime(bars, 250)).toBe(2);
    expect(lowerBoundBarTime(bars, 999)).toBe(5);

    expect(sliceBarsByTimeRange(bars, 200, 400).map((b) => b.time)).toEqual([200, 300, 400]);
    expect(sliceBarsByTimeRange(bars, 200, 400, true).map((b) => b.time)).toEqual([200, 300]);
    expect(sliceBarsByTimeRange(bars, 600, 700)).toEqual([]);
  });

  it('merges contiguous identical bgcolor bars into single runs within visible bounds', () => {
    const bg = [null, '#0a0', '#0a0', '#0a0', '#a00', '#a00', null, '#0a0'];
    expect(mergeBgColorRuns(bg, 0, 7)).toEqual([
      { startIdx: 1, endIdx: 3, color: '#0a0' },
      { startIdx: 4, endIdx: 5, color: '#a00' },
      { startIdx: 7, endIdx: 7, color: '#0a0' },
    ]);
    expect(mergeBgColorRuns(bg, 2, 4)).toEqual([
      { startIdx: 2, endIdx: 3, color: '#0a0' },
      { startIdx: 4, endIdx: 4, color: '#a00' },
    ]);
  });

  it('scales adaptive live-tick throttle cleanly between 180ms and 800ms', () => {
    expect(computeAdaptiveScriptThrottleMs(0)).toBe(180);
    expect(computeAdaptiveScriptThrottleMs(20)).toBe(180);
    expect(computeAdaptiveScriptThrottleMs(80)).toBe(320);
    expect(computeAdaptiveScriptThrottleMs(400)).toBe(800);
  });
});
