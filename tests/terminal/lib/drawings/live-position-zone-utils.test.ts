import { describe, expect, it } from 'vitest';
import { hitOpenPositionLine } from '@/components/features/chart/drawing-drag-utils';
import { getSymbolSpec } from '@/constants/symbols';
import {
  buildLivePositionOverlays,
  computeLivePositionMetrics,
  resolveLivePositionTimeBounds,
} from '@/lib/drawings/live-position-zone-utils';
import type { ISeriesApi } from 'lightweight-charts';
import type { Bar, Position } from '@/lib/market/market.types';

const GOLD_SPEC = getSymbolSpec('GOLD');

function makePos(overrides: Partial<Position> = {}): Position {
  return {
    id: 'pos-1',
    symbol: 'GOLD',
    side: 'LONG',
    lots: 0.1,
    entry: 3650,
    sl: 3640,
    tp: 3675,
    openedAtUtc: '2026-12-19T10:00:00.000Z',
    riskUsd: 100,
    ...overrides,
  };
}

describe('live-position-zone-utils', () => {
  it('merges staged draft SL/TP onto only the selected open position', () => {
    const positions = [makePos({ id: 'p1' }), makePos({ id: 'p2', side: 'SHORT', sl: 3660, tp: 3630 })];
    const overlays = buildLivePositionOverlays(positions, 'GOLD', 'p1', 3645, 3680);
    expect(overlays).toHaveLength(2);
    expect(overlays[0].sl).toBe(3645);
    expect(overlays[0].tp).toBe(3680);
    expect(overlays[0].slStaged).toBe(true);
    expect(overlays[0].tpStaged).toBe(true);
    expect(overlays[1].sl).toBe(3660);
    expect(overlays[1].slStaged).toBe(false);
  });

  it('computes R:R, live R-multiple, breakeven, and partial-protection visibility', () => {
    const full = buildLivePositionOverlays([makePos()], 'GOLD', null, null, null)[0];
    const m = computeLivePositionMetrics(full, 3660, GOLD_SPEC);
    expect(m.shouldRenderZone).toBe(true);
    expect(m.rr).toBeCloseTo(2.5, 4);
    expect(m.rMultiple).toBeCloseTo(1.0, 4);
    expect(m.inProfit).toBe(true);
    expect(m.entryLabel).toContain('LONG 0.10');
    expect(m.entryLabel).toContain('R:R 2.50');
    expect(m.entryLabel).toContain('+1.00R');
    expect(m.tpLabel).toContain('TP +');
    expect(m.slLabel).toContain('SL -');

    // Breakeven SL shows BE badge cleanly
    const be = buildLivePositionOverlays([makePos({ sl: 3650 })], 'GOLD', 'pos-1', 3650, null)[0];
    const beMetrics = computeLivePositionMetrics(be, 3660, GOLD_SPEC);
    expect(beMetrics.isBreakeven).toBe(true);
    expect(beMetrics.slLabel).toContain('BE');

    // Neither SL nor TP -> does not render a box
    const bare = buildLivePositionOverlays([makePos({ sl: 0, tp: 0 })], 'GOLD', null, null, null)[0];
    expect(computeLivePositionMetrics(bare, 3655, GOLD_SPEC).shouldRenderZone).toBe(false);

    // SL-only renders risk zone without TP badge
    const slOnly = buildLivePositionOverlays([makePos({ tp: 0 })], 'GOLD', null, null, null)[0];
    const slOnlyMetrics = computeLivePositionMetrics(slOnly, 3655, GOLD_SPEC);
    expect(slOnlyMetrics.shouldRenderZone).toBe(true);
    expect(slOnlyMetrics.hasSl).toBe(true);
    expect(slOnlyMetrics.hasTp).toBe(false);
    expect(slOnlyMetrics.tpLabel).toBeNull();
  });

  it('anchors exact ISO timestamps and falls back cleanly for HH:MM:SS MT5 snapshots', () => {
    const stepSec = 900;
    const base = Math.floor(Date.parse('2026-12-19T09:00:00.000Z') / 1000);
    const bars: Bar[] = Array.from({ length: 20 }, (_, i) => ({
      time: base + i * stepSec,
      open: 3650,
      high: 3652,
      low: 3648,
      close: 3651,
      volume: 100,
    }));

    const exact = resolveLivePositionTimeBounds('2026-12-19T10:00:00.000Z', bars, stepSec, 0, true);
    expect(exact?.startTime).toBe(base + 4 * stepSec);
    expect(exact?.endTime).toBe(bars[bars.length - 1].time + 12 * stepSec);

    const fallback = resolveLivePositionTimeBounds('14:22:09', bars, stepSec, 0, false);
    expect(fallback?.startTime).toBe(bars[bars.length - 1].time - 8 * stepSec);
  });

  it('allows SL/TP line dragging only when the position is explicitly selected', () => {
    const pos = makePos({ id: 'pos-1', sl: 3640, tp: 3675 });
    const mockSeries = {
      priceToCoordinate: (p: number) => (p === 3640 ? 300 : p === 3675 ? 100 : 200),
    } as unknown as ISeriesApi<'Candlestick'>;

    // Unselected -> ignored so panning never accidentally grabs SL/TP
    expect(hitOpenPositionLine([pos], 'GOLD', mockSeries, 300, { selectedId: null, draftSl: null, draftTp: null })).toBeNull();
    expect(hitOpenPositionLine([pos], 'GOLD', mockSeries, 100, { selectedId: 'other-pos', draftSl: null, draftTp: null })).toBeNull();

    // Selected -> draggable into staged draft mode
    const hitSl = hitOpenPositionLine([pos], 'GOLD', mockSeries, 302, { selectedId: 'pos-1', draftSl: null, draftTp: null });
    expect(hitSl?.field).toBe('sl');
    expect(hitSl?.isDraft).toBe(true);
  });
});
