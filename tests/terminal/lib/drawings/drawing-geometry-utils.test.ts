import { describe, expect, it } from 'vitest';
import { applyBoxHandleResize } from '@/lib/drawings/box-handle-utils';
import {
  computeFibLevels,
  computeMeasureMetrics,
  formatElapsedDuration,
  hitTestDrawing,
  serializePinnedDrawingsForAgent,
  snapPriceToOhlc,
} from '@/lib/drawings/drawing-geometry-utils';
import { evaluatePositionTrail } from '@/lib/drawings/position-trail-utils';
import type { DrawingItem } from '@/lib/drawings/drawing.types';

function makeDrawing(overrides: Partial<DrawingItem>): DrawingItem {
  return {
    id: 'drw-1',
    symbol: 'XAUUSD',
    timeframe: '15m',
    kind: 'trendline',
    p1: { time: 1000, price: 3720 },
    p2: { time: 1900, price: 3740 },
    color: '#ffffff',
    opacity: 0.1,
    lineWidth: 1.25,
    lineStyle: 'solid',
    extendRight: false,
    label: '',
    locked: false,
    pinnedToAgent: false,
    createdAtMs: 1,
    ...overrides,
  };
}

describe('drawing-geometry-utils', () => {
  it('snaps cursor to nearest candle OHLC price within threshold', () => {
    const bar = { time: 1000, open: 3730, high: 3738, low: 3726, close: 3735, volume: 100 };
    const priceToY = (p: number) => 500 - (p - 3720) * 10; // 10px per dollar

    const nearHigh = snapPriceToOhlc(3737.4, priceToY(3737.4), bar, priceToY, 12);
    expect(nearHigh).toEqual({ price: 3738, snapped: true, anchorType: 'H' });

    const tooFar = snapPriceToOhlc(3750, priceToY(3750), bar, priceToY, 12);
    expect(tooFar.snapped).toBe(false);
    expect(tooFar.price).toBe(3750);
  });

  it('hit-tests trendline anchors and body plus position-rr TP/SL handles', () => {
    const line = makeDrawing({ kind: 'trendline' });
    const coords = { p1: { x: 100, y: 200 }, p2: { x: 300, y: 100 }, slY: null, tpY: null, canvasWidth: 800 };

    expect(hitTestDrawing({ x: 103, y: 198 }, line, coords)?.handle).toBe('p1');
    expect(hitTestDrawing({ x: 200, y: 151 }, line, coords)?.handle).toBe('body');
    expect(hitTestDrawing({ x: 200, y: 220 }, line, coords)).toBeNull();

    const rr = makeDrawing({ kind: 'position-rr', slPrice: 3715, tpPrice: 3750 });
    const rrCoords = { p1: { x: 200, y: 200 }, p2: { x: 320, y: 200 }, slY: 260, tpY: 110, canvasWidth: 800 };
    expect(hitTestDrawing({ x: 260, y: 112 }, rr, rrCoords)?.handle).toBe('tp');
    expect(hitTestDrawing({ x: 260, y: 258 }, rr, rrCoords)?.handle).toBe('sl');
    expect(hitTestDrawing({ x: 240, y: 170 }, rr, rrCoords)?.handle).toBe('body');
  });

  it('computes Fibonacci retracements and ruler metrics accurately', () => {
    const fibs = computeFibLevels(3700, 3800);
    expect(fibs.find((f) => f.ratio === 0.5)?.price).toBeCloseTo(3750, 4);
    expect(fibs.find((f) => f.ratio === 0.618)?.price).toBeCloseTo(3738.2, 4);

    const m = computeMeasureMetrics({ time: 900, price: 3700 }, { time: 4500, price: 3715 }, { pipSize: 0.1 }, 900);
    expect(m.deltaPrice).toBeCloseTo(15, 4);
    expect(m.deltaPips).toBeCloseTo(150, 4);
    expect(m.barCount).toBe(4);
  });

  it('serializes only pinned drawings for vexel.market_context.v1', () => {
    const list = [
      makeDrawing({ id: 'ob-1', kind: 'order-block', p1: { time: 1, price: 3728 }, p2: { time: 2, price: 3722 }, label: '15m OB', pinnedToAgent: true }),
      makeDrawing({ id: 'skip-1', kind: 'horizontal', pinnedToAgent: false }),
      makeDrawing({ id: 'rr-1', kind: 'position-rr', p1: { time: 1, price: 3730 }, slPrice: 3720, tpPrice: 3760, pinnedToAgent: true }),
    ];
    const out = serializePinnedDrawingsForAgent(list, 2);
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({ id: 'ob-1', type: 'ORDER_BLOCK', range: [3722, 3728], mid_ce: 3725 });
    expect(out[1]).toMatchObject({ id: 'rr-1', type: 'POSITION_RR', rr: 3 });
  });

  it('hit-tests new TradingView tools (vertical, horizontal-ray, short-position, channel) and formats durations', () => {
    const vLine = makeDrawing({ kind: 'vertical', p2: undefined });
    expect(hitTestDrawing({ x: 152, y: 400 }, vLine, { p1: { x: 150, y: 120 }, p2: null, slY: null, tpY: null, canvasWidth: 800, canvasHeight: 600 })?.handle).toBe('p1');

    const hRay = makeDrawing({ kind: 'horizontal-ray', p2: undefined });
    const hCoords = { p1: { x: 200, y: 180 }, p2: null, slY: null, tpY: null, canvasWidth: 800 };
    expect(hitTestDrawing({ x: 120, y: 180 }, hRay, hCoords)).toBeNull();
    expect(hitTestDrawing({ x: 340, y: 181 }, hRay, hCoords)?.handle).toBe('p1');

    const shortPos = makeDrawing({ kind: 'short-position', slPrice: 3740, tpPrice: 3680 });
    expect(hitTestDrawing({ x: 260, y: 92 }, shortPos, { p1: { x: 200, y: 200 }, p2: { x: 320, y: 200 }, slY: 90, tpY: 320, canvasWidth: 800 })?.handle).toBe('sl');

    const ch = makeDrawing({ kind: 'parallel-channel', slPrice: 3710 });
    expect(hitTestDrawing({ x: 200, y: 200 }, ch, { p1: { x: 100, y: 200 }, p2: { x: 300, y: 100 }, slY: 250, tpY: null, canvasWidth: 800 })?.handle).toBe('sl');

    expect(formatElapsedDuration(2700)).toBe('45m');
    expect(formatElapsedDuration(9900)).toBe('2h 45m');
    expect(formatElapsedDuration(93600)).toBe('1d 2h');
  });

  it('evaluates live trail progress and stops on TP or SL hit for long and short positions', () => {
    const bars = [
      { time: 900, open: 3680, high: 3682, low: 3675, close: 3676, volume: 100 },
      { time: 1800, open: 3676, high: 3692, low: 3674, close: 3690, volume: 100 },
      { time: 2700, open: 3690, high: 3715, low: 3688, close: 3712, volume: 100 },
    ];
    // Future box not reached yet
    expect(evaluatePositionTrail(bars, 3600, 9000, 3680, 3660, 3720, false)).toBeNull();
    // Open loss on first bar
    const openLoss = evaluatePositionTrail(bars.slice(0, 1), 900, 3600, 3680, 3670, 3710, false)!;
    expect(openLoss.status).toBe('OPEN');
    expect(openLoss.inProfit).toBe(false);
    expect(openLoss.rMultiple).toBeCloseTo(-0.4, 2);
    // TP hit on bar 3 (long)
    const tpHit = evaluatePositionTrail(bars, 900, 5400, 3680, 3670, 3710, false)!;
    expect(tpHit.status).toBe('TP_HIT');
    expect(tpHit.exitTime).toBe(2700);
    expect(tpHit.rMultiple).toBeCloseTo(3.0, 2);
    // Stop hit on bar 2 (short)
    const shortSl = evaluatePositionTrail(bars, 900, 5400, 3680, 3690, 3650, true)!;
    expect(shortSl.status).toBe('STOP_HIT');
    expect(shortSl.exitTime).toBe(1800);
    expect(shortSl.rMultiple).toBeCloseTo(-1.0, 2);
  });

  it('hit-tests all 8 box handles, direct border edges, body, and extendRight omissions', () => {
    const rect = makeDrawing({ kind: 'rectangle', extendRight: false });
    const coords = { p1: { x: 100, y: 100 }, p2: { x: 300, y: 200 }, slY: null, tpY: null, canvasWidth: 800 };

    // 4 corners
    expect(hitTestDrawing({ x: 100, y: 100 }, rect, coords)?.handle).toBe('tl');
    expect(hitTestDrawing({ x: 300, y: 100 }, rect, coords)?.handle).toBe('tr');
    expect(hitTestDrawing({ x: 100, y: 200 }, rect, coords)?.handle).toBe('bl');
    expect(hitTestDrawing({ x: 300, y: 200 }, rect, coords)?.handle).toBe('br');
    // 4 midpoint squares
    expect(hitTestDrawing({ x: 200, y: 100 }, rect, coords)?.handle).toBe('top');
    expect(hitTestDrawing({ x: 200, y: 200 }, rect, coords)?.handle).toBe('bottom');
    expect(hitTestDrawing({ x: 100, y: 150 }, rect, coords)?.handle).toBe('left');
    expect(hitTestDrawing({ x: 300, y: 150 }, rect, coords)?.handle).toBe('right');
    // Direct border grabs away from midpoints
    expect(hitTestDrawing({ x: 145, y: 103 }, rect, coords)?.handle).toBe('top');
    expect(hitTestDrawing({ x: 255, y: 197 }, rect, coords)?.handle).toBe('bottom');
    expect(hitTestDrawing({ x: 103, y: 125 }, rect, coords)?.handle).toBe('left');
    expect(hitTestDrawing({ x: 297, y: 175 }, rect, coords)?.handle).toBe('right');
    // Interior and outside
    expect(hitTestDrawing({ x: 200, y: 150 }, rect, coords)?.handle).toBe('body');
    expect(hitTestDrawing({ x: 50, y: 150 }, rect, coords)).toBeNull();

    // extendRight hides right-edge handles while keeping left/top/bottom usable
    const ext = makeDrawing({ kind: 'order-block', extendRight: true });
    expect(hitTestDrawing({ x: 300, y: 100 }, ext, coords)?.handle).toBe('top');
    expect(hitTestDrawing({ x: 798, y: 150 }, ext, coords)?.handle).toBe('body');
    expect(hitTestDrawing({ x: 100, y: 150 }, ext, coords)?.handle).toBe('left');
    expect(hitTestDrawing({ x: 450, y: 100 }, ext, coords)?.handle).toBe('top');
  });

  it('resizes only dragged box edges while preserving normal and inverted anchor polarity', () => {
    const normal = makeDrawing({
      kind: 'rectangle',
      p1: { time: 1000, price: 3750 },
      p2: { time: 2000, price: 3720 },
    });
    expect(applyBoxHandleResize(normal, 'left', { time: 1200, price: 3999 }, 2)).toEqual({
      p1: { time: 1200, price: 3750 },
      p2: { time: 2000, price: 3720 },
    });
    expect(applyBoxHandleResize(normal, 'right', { time: 2500, price: 3600 }, 2)).toEqual({
      p1: { time: 1000, price: 3750 },
      p2: { time: 2500, price: 3720 },
    });
    expect(applyBoxHandleResize(normal, 'top', { time: 9999, price: 3765.126 }, 2)).toEqual({
      p1: { time: 1000, price: 3765.13 },
      p2: { time: 2000, price: 3720 },
    });
    expect(applyBoxHandleResize(normal, 'bottom', { time: 9999, price: 3710 }, 2)).toEqual({
      p1: { time: 1000, price: 3750 },
      p2: { time: 2000, price: 3710 },
    });
    expect(applyBoxHandleResize(normal, 'tl', { time: 800, price: 3780 }, 2)).toEqual({
      p1: { time: 800, price: 3780 },
      p2: { time: 2000, price: 3720 },
    });

    // Inverted p1 (bottom-right) and p2 (top-left)
    const inverted = makeDrawing({
      kind: 'fvg',
      p1: { time: 2000, price: 3720 },
      p2: { time: 1000, price: 3750 },
    });
    expect(applyBoxHandleResize(inverted, 'left', { time: 900, price: 3800 }, 2)).toEqual({
      p1: { time: 2000, price: 3720 },
      p2: { time: 900, price: 3750 },
    });
    expect(applyBoxHandleResize(inverted, 'top', { time: 500, price: 3760 }, 2)).toEqual({
      p1: { time: 2000, price: 3720 },
      p2: { time: 1000, price: 3760 },
    });
    expect(applyBoxHandleResize(inverted, 'br', { time: 2600, price: 3705 }, 2)).toEqual({
      p1: { time: 2600, price: 3705 },
      p2: { time: 1000, price: 3750 },
    });
  });
});
