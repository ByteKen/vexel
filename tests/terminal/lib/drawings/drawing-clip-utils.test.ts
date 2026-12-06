import { describe, expect, it } from 'vitest';
import {
  clipHorizontalRange,
  clipParallelChannelToViewport,
  clipSegmentToViewport,
  clipVerticalRange,
  logicalToScreenX,
  timeToLogicalIndex,
} from '@/lib/drawings/drawing-clip-utils';
import { evaluatePositionTrail } from '@/lib/drawings/position-trail-utils';
import type { Bar } from '@/lib/market/market.types';

function bar(time: number, o = 100, h = 105, l = 95, c = 102): Bar {
  return { time, open: o, high: h, low: l, close: c, volume: 50 };
}

describe('drawing-clip-utils (cross-timeframe projection)', () => {
  it('snaps lower-TF timestamps to their containing higher-TF bar and preserves gaps/future offsets', () => {
    const h1Bars = [bar(36000), bar(39600), bar(43200)]; // 10:00, 11:00, 12:00
    // 10:45 on 15m lies inside 10:00 1H bar (index 0)
    expect(timeToLogicalIndex(h1Bars, 3600, 38700)).toBe(0);
    // 12:45 on 15m lies inside current live 12:00 1H bar (index 2)
    expect(timeToLogicalIndex(h1Bars, 3600, 45900)).toBe(2);
    // 14:00 is genuinely future (+2 bars after 12:00)
    expect(timeToLogicalIndex(h1Bars, 3600, 50400)).toBe(4);
    // 08:00 is before first bar (-2 bars before 10:00)
    expect(timeToLogicalIndex(h1Bars, 3600, 28800)).toBe(-2);

    // Weekend gap between Friday 23:00 (0) and Monday 00:00 (49h = 176400s later)
    const gapBars = [bar(0), bar(176400)];
    expect(timeToLogicalIndex(gapBars, 3600, 1800)).toBe(0); // Fri 23:30 inside Fri bar
    const satNoon = timeToLogicalIndex(gapBars, 3600, 46800)!;
    const sunNoon = timeToLogicalIndex(gapBars, 3600, 133200)!;
    expect(satNoon).toBeGreaterThan(0);
    expect(sunNoon).toBeGreaterThan(satNoon);
    expect(sunNoon).toBeLessThan(1);
  });

  it('clips extreme off-screen horizontal/vertical ranges and keeps collapsed HTF boxes visible', () => {
    // Deep negative anchor from switching 1D -> 1m
    const clamped = clipHorizontalRange(-800000, 320, 1000, { minWidth: 6 })!;
    expect(clamped.left).toBe(-4);
    expect(clamped.right).toBe(320);
    expect(clamped.clippedLeft).toBe(true);
    expect(clamped.clippedRight).toBe(false);

    // Completely off-screen box skipped
    expect(clipHorizontalRange(-5000, -100, 1000)).toBeNull();
    expect(clipHorizontalRange(1200, 2000, 1000)).toBeNull();

    // Collapsed 15m rectangle viewed on 1D gets centered minWidth
    const htfRect = clipHorizontalRange(500, 500, 1000, { minWidth: 6 })!;
    expect(htfRect.left).toBe(497);
    expect(htfRect.right).toBe(503);

    // Collapsed 15m position box expands right from entry anchor
    const htfPos = clipHorizontalRange(500, 500, 1000, { minWidth: 48, anchorLeft: true })!;
    expect(htfPos.left).toBe(500);
    expect(htfPos.right).toBe(548);

    // Extreme vertical range clamped cleanly
    const v = clipVerticalRange(-50000, 40000, 600)!;
    expect(v.top).toBe(-4);
    expect(v.bottom).toBe(604);
    expect(clipVerticalRange(-200, -50, 600)).toBeNull();
  });

  it('preserves exact line slope with Liang-Barsky viewport clipping', () => {
    // y = 0.5 * x passing through (0, 0) and (1000, 500), anchored wildly off-screen
    const seg = clipSegmentToViewport({ x: -100000, y: -50000 }, { x: 100000, y: 50000 }, 800, 600, 0)!;
    expect(seg.start.x).toBeCloseTo(0, 4);
    expect(seg.start.y).toBeCloseTo(0, 4);
    expect(seg.end.x).toBeCloseTo(800, 4);
    expect(seg.end.y).toBeCloseTo(400, 4);

    // Segment missing viewport returns null
    expect(clipSegmentToViewport({ x: -500, y: -500 }, { x: -100, y: -200 }, 800, 600, 8)).toBeNull();

    // Parallel channel clips cleanly along X
    const ch = clipParallelChannelToViewport({ x: -1000, y: 100 }, { x: 2000, y: 400 }, 40, 800, 600, 0)!;
    expect(ch.a1.x).toBeCloseTo(0, 4);
    expect(ch.a2.x).toBeCloseTo(800, 4);
    expect(ch.b1.y - ch.a1.y).toBeCloseTo(40, 4);
    expect(ch.b2.y - ch.a2.y).toBeCloseTo(40, 4);
  });

  it('evaluates live position trail on higher-TF containing candle without false pre-entry wick stop-out', () => {
    // 1H bar at 10:00 (36000) dipped to 3630 at 10:05 before user entered LONG at 10:30 (37800) @ 3646
    const h1Bars = [bar(36000, 3650, 3655, 3630, 3652)];
    const trail = evaluatePositionTrail(h1Bars, 37800, 50400, 3646, 3640, 3670, false, 3600)!;
    expect(trail.status).toBe('OPEN');
    expect(trail.inProfit).toBe(true);
    expect(trail.rMultiple).toBeCloseTo(1.0, 2);

    // Subsequent full 1H bar at 11:00 hitting TP DOES trigger TP_HIT
    const withNext = [...h1Bars, bar(39600, 3652, 3675, 3650, 3671)];
    const hit = evaluatePositionTrail(withNext, 37800, 50400, 3646, 3640, 3670, false, 3600)!;
    expect(hit.status).toBe('TP_HIT');
    expect(hit.exitTime).toBe(39600);
  });

  it('interpolates fractional logical indices without tripping lightweight-charts integer-only zero bug', () => {
    // Reproduces lightweight-charts v5 _internal_indexToCoordinate: returns 0 for ANY non-integer!
    const spacing = 8;
    const lwMock = (idx: number): number => (idx % 1 === 0 ? 100 + idx * spacing : 0);

    // Raw 4H future projection 500.4375 would return 0 directly, stretching boxes to canvas left edge
    expect(lwMock(500.4375)).toBe(0);
    expect(logicalToScreenX(500.4375, lwMock)).toBeCloseTo(100 + 500.4375 * spacing, 4);
    expect(logicalToScreenX(499, lwMock)).toBeCloseTo(100 + 499 * spacing, 4);
    expect(logicalToScreenX(-12.5, lwMock)).toBeCloseTo(100 - 12.5 * spacing, 4);
    expect(logicalToScreenX(0.42, lwMock)).toBeCloseTo(100 + 0.42 * spacing, 4);
    expect(logicalToScreenX(Number.NaN, lwMock)).toBeNull();
    expect(logicalToScreenX(500.5, () => null)).toBeNull();
  });

  it('does not trigger position trail until a candle actually touches or gaps across entry', () => {
    // Long limit at PDL (3637.51) while live candles stay strictly above (low 3643.73)
    const aboveBars = [bar(900, 3650.01, 3652.3, 3643.73, 3648.04)];
    expect(evaluatePositionTrail(aboveBars, 900, 13500, 3637.51, 3618, 3657, false, 900)).toBeNull();

    // Short limit at 3680 while candles stay strictly below
    expect(evaluatePositionTrail(aboveBars, 900, 13500, 3680, 3700, 3640, true, 900)).toBeNull();

    // Delayed trigger on bar 2 dipping to 3637 and rebounding to 3648
    const touchedBars = [
      bar(900, 3650, 3652, 3644, 3648),
      bar(1800, 3648, 3649, 3637, 3647.51),
    ];
    const open = evaluatePositionTrail(touchedBars, 900, 13500, 3637.51, 3617.51, 3677.51, false, 900)!;
    expect(open.status).toBe('OPEN');
    expect(open.triggerTime).toBe(1800);
    expect(open.exitTime).toBe(1800);
    expect(open.inProfit).toBe(true);
    expect(open.rMultiple).toBeCloseTo(0.5, 2);

    // Gap-across trigger between bar 1 close (3650) and bar 2 open (3635) across entry 3640
    const gappedBars = [
      bar(900, 3652, 3655, 3648, 3650),
      bar(1800, 3635, 3638, 3632, 3634),
    ];
    const gapped = evaluatePositionTrail(gappedBars, 900, 13500, 3640, 3620, 3680, false, 900)!;
    expect(gapped.status).toBe('OPEN');
    expect(gapped.triggerTime).toBe(1800);
    expect(gapped.inProfit).toBe(false);
  });
});
