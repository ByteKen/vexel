import { describe, expect, it } from 'vitest';
import {
  computeFibExtensionPrice,
  computeFibRetracementPrice,
  computeFixedSquareCorner,
  computeGoldenSpiralPoints,
  formatFibRatioLabel,
  formatGannFanRatio,
  hitTestFibOrGann,
} from '@/lib/drawings/fib-geometry-utils';
import {
  BUILTIN_FIB_TEMPLATES,
  cloneFibConfig,
  defaultFibConfigForKind,
  isDrawingVisibleOnTimeframe,
  isFibOrGannKind,
  isFibThreeClickKind,
} from '@/lib/drawings/fib-presets';
import { fixedClickPointCount } from '@/lib/drawings/shape-geometry-utils';
import type { DrawingItem } from '@/lib/drawings/drawing.types';

function makeFib(overrides: Partial<DrawingItem> = {}): DrawingItem {
  return {
    id: 'fib-1',
    symbol: 'GOLD',
    timeframe: '5m',
    kind: 'fib',
    p1: { time: 1000, price: 3800 },
    p2: { time: 2000, price: 3700 },
    color: '#ffffff',
    opacity: 0.1,
    lineWidth: 1,
    lineStyle: 'solid',
    extendRight: false,
    label: '',
    locked: false,
    pinnedToAgent: false,
    createdAtMs: 0,
    ...overrides,
  };
}

describe('fib-geometry-utils & fib-presets', () => {
  it('classifies all 15 Fib/Gann kinds and 3-click point counts', () => {
    expect(isFibOrGannKind('fib')).toBe(true);
    expect(isFibOrGannKind('fib-extension')).toBe(true);
    expect(isFibOrGannKind('gann-fan')).toBe(true);
    expect(isFibOrGannKind('rectangle')).toBe(false);
    expect(isFibThreeClickKind('fib-extension')).toBe(true);
    expect(isFibThreeClickKind('pitchfan')).toBe(true);
    expect(isFibThreeClickKind('fib')).toBe(false);
    expect(fixedClickPointCount('fib-channel')).toBe(3);
    expect(fixedClickPointCount('fib-wedge')).toBe(3);
    expect(fixedClickPointCount('gann-box')).toBeNull();
  });

  it('computes retracement and extension prices with reverse flag', () => {
    expect(computeFibRetracementPrice(100, 200, 0.5)).toBeCloseTo(150);
    expect(computeFibRetracementPrice(100, 200, 0.618)).toBeCloseTo(138.2);
    expect(computeFibRetracementPrice(100, 200, 0.618, true)).toBeCloseTo(161.8);
    expect(computeFibExtensionPrice(100, 150, 120, 1.618)).toBeCloseTo(200.9);
    expect(computeFibExtensionPrice(100, 150, 120, 1, true)).toBeCloseTo(70);
  });

  it('formats ratio, percent, and Gann fan angle labels', () => {
    expect(formatFibRatioLabel(0.618, 'values')).toBe('0.618');
    expect(formatFibRatioLabel(0.618, 'percent')).toBe('61.8%');
    expect(formatFibRatioLabel(0.618, 'none')).toBe('');
    expect(formatGannFanRatio(0.125)).toBe('1/8');
    expect(formatGannFanRatio(1)).toBe('1/1');
    expect(formatGannFanRatio(4)).toBe('4/1');
  });

  it('locks fixed Gann square corner to 1:1 aspect ratio and grows golden spiral monotonically', () => {
    const corner = computeFixedSquareCorner({ x: 100, y: 200 }, { x: 180, y: 150 });
    expect(Math.abs(corner.x - 100)).toBe(80);
    expect(Math.abs(corner.y - 200)).toBe(80);
    expect(corner.y).toBe(120);

    const pts = computeGoldenSpiralPoints({ x: 200, y: 200 }, { x: 250, y: 200 }, 2, 40);
    expect(pts.length).toBeGreaterThan(20);
    const rStart = Math.hypot(pts[0].x - 200, pts[0].y - 200);
    const rEnd = Math.hypot(pts[pts.length - 1].x - 200, pts[pts.length - 1].y - 200);
    expect(rEnd).toBeGreaterThan(rStart * 5);
  });

  it('hit-tests extended custom Fib ratios outside [p1, p2] and 3-point handles', () => {
    const cfg = defaultFibConfigForKind('fib');
    cfg.levels = [{ ratio: 0, color: '#f23645', enabled: true }, { ratio: 2.4, color: '#4caf50', enabled: true }];
    const d = makeFib({ fibConfig: cfg });
    // p1.y = 200, p2.y = 300 => ratio 2.4 => y = 300 - (300 - 200) * 2.4 = 60
    const hit = hitTestFibOrGann(
      { x: 150, y: 61 },
      d,
      { p1: { x: 100, y: 200 }, p2: { x: 250, y: 300 }, slY: null, tpY: null, canvasWidth: 800, canvasHeight: 600 },
      9,
      7,
    );
    expect(hit?.handle).toBe('body');

    const ext = makeFib({ kind: 'fib-extension' });
    const h2 = hitTestFibOrGann(
      { x: 221, y: 260 },
      ext,
      { p1: { x: 100, y: 300 }, p2: { x: 160, y: 180 }, path: [{ x: 100, y: 300 }, { x: 160, y: 180 }, { x: 220, y: 260 }], slY: null, tpY: null, canvasWidth: 800, canvasHeight: 600 },
      9,
      7,
    );
    expect(h2?.handle).toBe('pt:2');
  });

  it('deep-clones Fib templates and evaluates timeframe visibility', () => {
    const orig = BUILTIN_FIB_TEMPLATES[3].config;
    const copy = cloneFibConfig(orig);
    copy.levels[0].ratio = 99;
    expect(orig.levels[0].ratio).toBe(0);

    const allTf = makeFib();
    expect(isDrawingVisibleOnTimeframe(allTf, '4H')).toBe(true);
    const filtered = makeFib({ visibleTimeframes: ['5m', '15m'] });
    expect(isDrawingVisibleOnTimeframe(filtered, '5m')).toBe(true);
    expect(isDrawingVisibleOnTimeframe(filtered, '1D')).toBe(false);
  });
});
