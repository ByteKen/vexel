import { describe, expect, it } from 'vitest';
import { cursorForHandle } from '@/components/features/chart/drawing-drag-utils';
import {
  captureBarsPattern,
  computeAnchoredVwap,
  computeVolumeProfile,
  evaluateForecastStatus,
  generateGhostFeedBars,
  hitTestForecastOrVolume,
  isForecastOrVolumeKind,
} from '@/lib/drawings/forecast-volume-utils';
import { fixedClickPointCount } from '@/lib/drawings/shape-geometry-utils';
import type { Bar } from '@/lib/market/market.types';
import type { DrawingItem } from '@/lib/drawings/drawing.types';

const SAMPLE_BARS: Bar[] = [
  { time: 100, open: 100, high: 104, low: 98, close: 102, volume: 10 },
  { time: 200, open: 102, high: 108, low: 101, close: 107, volume: 30 },
  { time: 300, open: 107, high: 112, low: 106, close: 110, volume: 50 },
  { time: 400, open: 110, high: 111, low: 103, close: 104, volume: 20 },
  { time: 500, open: 104, high: 116, low: 104, close: 115, volume: 40 },
];

function makeItem(kind: DrawingItem['kind'], overrides: Partial<DrawingItem> = {}): DrawingItem {
  return {
    id: 'fv-1',
    symbol: 'GOLD',
    timeframe: '5m',
    kind,
    p1: { time: 100, price: 100 },
    p2: { time: 500, price: 120 },
    color: '#2962ff',
    opacity: 0.14,
    lineWidth: 1.25,
    lineStyle: 'solid',
    extendRight: false,
    label: '',
    locked: false,
    pinnedToAgent: false,
    createdAtMs: 0,
    ...overrides,
  };
}

describe('forecast-volume-utils', () => {
  it('classifies all 7 new kinds and marks sector as 3-click', () => {
    for (const k of ['forecast', 'bars-pattern', 'ghost-feed', 'sector', 'anchored-vwap', 'frvp', 'anchored-vp'] as const) {
      expect(isForecastOrVolumeKind(k)).toBe(true);
    }
    expect(isForecastOrVolumeKind('fib')).toBe(false);
    expect(fixedClickPointCount('sector')).toBe(3);
  });

  it('computes cumulative Anchored VWAP and ±1σ bands from anchor bar onward', () => {
    const pts = computeAnchoredVwap(SAMPLE_BARS, 200);
    expect(pts).toHaveLength(4);
    const tp0 = (108 + 101 + 107) / 3;
    expect(pts[0].vwap).toBeCloseTo(tp0, 5);
    expect(pts[0].upper).toBeCloseTo(tp0, 5);
    const last = pts[pts.length - 1];
    expect(last.upper).toBeGreaterThan(last.vwap);
    expect(last.lower).toBeLessThan(last.vwap);
  });

  it('computes Volume Profile POC and 70% Value Area conserving total volume', () => {
    const vp = computeVolumeProfile(SAMPLE_BARS, 100, 500, 16, 0.7);
    expect(vp).not.toBeNull();
    const sum = vp!.rows.reduce((s, r) => s + r.total, 0);
    expect(sum).toBeCloseTo(150, 3);
    expect(vp!.vahPrice).toBeGreaterThanOrEqual(vp!.pocPrice);
    expect(vp!.pocPrice).toBeGreaterThanOrEqual(vp!.valPrice);
    const vaSum = vp!.rows.filter((r) => r.inValueArea).reduce((s, r) => s + r.total, 0);
    expect(vaSum).toBeGreaterThanOrEqual(150 * 0.7 - 1e-6);
  });

  it('evaluates forecast success, failure, and in-progress states accurately', () => {
    expect(evaluateForecastStatus(SAMPLE_BARS, { time: 100, price: 102 }, { time: 400, price: 111 })).toBe('SUCCESS');
    expect(evaluateForecastStatus(SAMPLE_BARS, { time: 100, price: 102 }, { time: 400, price: 125 })).toBe('FAILURE');
    expect(evaluateForecastStatus(SAMPLE_BARS, { time: 100, price: 102 }, { time: 900, price: 125 })).toBe('IN_PROGRESS');
  });

  it('captures normalized Bars pattern and generates deterministic Ghost feed candles', () => {
    const cap = captureBarsPattern(SAMPLE_BARS, 100, 300, 100);
    expect(cap).not.toBeNull();
    expect(cap!.patternBars).toHaveLength(3);
    expect(cap!.p1.time).toBe(400);
    for (const pb of cap!.patternBars) {
      expect(pb.l).toBeGreaterThanOrEqual(0);
      expect(pb.h).toBeLessThanOrEqual(1);
    }

    const g1 = generateGhostFeedBars('seed-abc', { time: 500, price: 115 }, { time: 1500, price: 130 }, 100, 5);
    const g2 = generateGhostFeedBars('seed-abc', { time: 500, price: 115 }, { time: 1500, price: 130 }, 100, 5);
    expect(g1).toEqual(g2);
    expect(g1[g1.length - 1].close).toBeCloseTo(130, 5);
  });

  it('hit-tests anchored-vwap anchor, frvp edges with vertical bounds, and sector wedge interior', () => {
    const coords = { p1: { x: 100, y: 200 }, p2: { x: 260, y: 140 }, slY: 240, tpY: 120, canvasWidth: 800, canvasHeight: 600 };
    expect(hitTestForecastOrVolume({ x: 102, y: 310 }, makeItem('anchored-vwap'), coords, 9, 7)?.handle).toBe('p1');
    expect(hitTestForecastOrVolume({ x: 259, y: 300 }, makeItem('frvp'), coords, 9, 7)?.handle).toBe('p2');
    expect(hitTestForecastOrVolume({ x: 180, y: 180 }, makeItem('frvp'), coords, 9, 7)?.handle).toBe('body');
    expect(hitTestForecastOrVolume({ x: 180, y: 40 }, makeItem('frvp'), coords, 9, 7)).toBeNull();
    const secHit = hitTestForecastOrVolume(
      { x: 140, y: 170 },
      makeItem('sector'),
      { ...coords, path: [{ x: 100, y: 200 }, { x: 100, y: 100 }, { x: 200, y: 200 }] },
      9,
      7,
    );
    expect(secHit?.handle).toBe('body');
  });

  it('returns TradingView-style kind-aware hover and drag cursors', () => {
    expect(cursorForHandle('body', false, 'trendline')).toBe('grab');
    expect(cursorForHandle('body', true, 'trendline')).toBe('grabbing');
    expect(cursorForHandle('p1', false, 'trendline')).toBe('pointer');
    expect(cursorForHandle('p1', false, 'horizontal')).toBe('ns-resize');
    expect(cursorForHandle('p1', false, 'vertical')).toBe('ew-resize');
    expect(cursorForHandle('p1', false, 'anchored-vwap')).toBe('ew-resize');
    expect(cursorForHandle('p2', false, 'frvp')).toBe('ew-resize');
    expect(cursorForHandle('p2', false, 'long-position')).toBe('ew-resize');
    expect(cursorForHandle('tl', false, 'rectangle')).toBe('nwse-resize');
    expect(cursorForHandle('tr', false, 'rectangle')).toBe('nesw-resize');
  });
});
