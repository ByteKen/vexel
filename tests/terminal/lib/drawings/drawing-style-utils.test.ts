import { describe, expect, it } from 'vitest';
import {
  computeHorizontalLabelAnchor,
  computeSegmentLabelAnchor,
  resolveDrawingLabelStyle,
} from '@/lib/drawings/drawing-label-render-utils';
import {
  applyPositionTargetRr,
  applyStyleDefaultToDraft,
  classifyDrawingFamily,
  computePositionSpawnGeometry,
  DEFAULT_POSITION_STYLE,
  DEFAULT_VP_STYLE,
  extractStyleDefaultFromDrawing,
  matchVpPaletteId,
  resolvePositionStyle,
  resolveVpStyle,
} from '@/lib/drawings/drawing-style-utils';
import type { DrawingItem } from '@/lib/drawings/drawing.types';

function makeDrawing(overrides: Partial<DrawingItem>): DrawingItem {
  return {
    id: 'drw-1',
    symbol: 'GOLD',
    timeframe: '15m',
    kind: 'trendline',
    p1: { time: 1_700_000_000, price: 3600 },
    p2: { time: 1_700_003_600, price: 3620 },
    color: '#ffffff',
    opacity: 0.1,
    lineWidth: 1.5,
    lineStyle: 'solid',
    extendRight: false,
    label: '',
    locked: false,
    pinnedToAgent: false,
    createdAtMs: 1,
    ...overrides,
  };
}

describe('drawing-style-utils', () => {
  it('classifies drawing kinds into the expected tool families', () => {
    expect(classifyDrawingFamily('frvp')).toBe('volume-profile');
    expect(classifyDrawingFamily('anchored-vp')).toBe('volume-profile');
    expect(classifyDrawingFamily('long-position')).toBe('position');
    expect(classifyDrawingFamily('short-position')).toBe('position');
    expect(classifyDrawingFamily('fib')).toBe('fib');
    expect(classifyDrawingFamily('order-block')).toBe('zone');
    expect(classifyDrawingFamily('rectangle')).toBe('zone');
    expect(classifyDrawingFamily('trendline')).toBe('line');
    expect(classifyDrawingFamily('text')).toBe('text');
    expect(classifyDrawingFamily('emoji')).toBe('emoji');
  });

  it('defaults Volume Profile to classic green/red bars with amber POC and resolves palettes', () => {
    const vp = resolveVpStyle({});
    expect(vp).toEqual(DEFAULT_VP_STYLE);
    expect(vp.upColor).toBe('#089981');
    expect(vp.downColor).toBe('#f23645');
    expect(vp.pocColor).toBe('#f59e0b');
    expect(matchVpPaletteId(vp)).toBe('classic');
    expect(matchVpPaletteId({ ...vp, upColor: '#2962ff', downColor: '#e5b84b' })).toBe('ocean');
    expect(matchVpPaletteId({ ...vp, upColor: '#123456', downColor: '#654321' })).toBe('custom');
  });

  it('extracts and applies per-tool style defaults without clobbering geometry', () => {
    const styled = makeDrawing({
      kind: 'frvp',
      extendRight: true,
      vpConfig: { ...DEFAULT_VP_STYLE, rows: 48, valueAreaPct: 80, upColor: '#2962ff', downColor: '#e5b84b' },
      visibleTimeframes: ['15m', '1H'],
    });
    const saved = extractStyleDefaultFromDrawing(styled);
    const freshDraft = makeDrawing({
      id: 'drw-2',
      kind: 'frvp',
      p1: { time: 1_700_100_000, price: 3700 },
    });
    const applied = applyStyleDefaultToDraft(freshDraft, saved);

    expect(applied.id).toBe('drw-2');
    expect(applied.p1.price).toBe(3700);
    expect(applied.extendRight).toBe(true);
    expect(applied.vpConfig?.rows).toBe(48);
    expect(applied.vpConfig?.valueAreaPct).toBe(80);
    expect(applied.visibleTimeframes).toEqual(['15m', '1H']);
    expect(resolvePositionStyle({})).toEqual(DEFAULT_POSITION_STYLE);
  });

  it('defaults drawing labels to transparent background and positions Left/Center/Right + Top/Mid/Bottom', () => {
    const lineStyle = resolveDrawingLabelStyle({ kind: 'trendline' });
    expect(lineStyle.showBg).toBe(false);
    expect(lineStyle.alignH).toBe('center');
    expect(lineStyle.alignV).toBe('top');

    const hLeft = computeHorizontalLabelAnchor(0, 800, 200, 'left', 'top');
    const hRight = computeHorizontalLabelAnchor(0, 800, 200, 'right', 'bottom');
    expect(hLeft).toMatchObject({ x: 8, y: 190, textAlign: 'left' });
    expect(hRight).toMatchObject({ x: 790, y: 211, textAlign: 'right' });

    const segLeft = computeSegmentLabelAnchor({ x: 500, y: 100 }, { x: 100, y: 300 }, 800, 600, 'left', 'top');
    const segRight = computeSegmentLabelAnchor({ x: 500, y: 100 }, { x: 100, y: 300 }, 800, 600, 'right', 'bottom');
    expect(segLeft.x).toBeLessThan(200);
    expect(segLeft.textAlign).toBe('left');
    expect(segRight.x).toBeGreaterThan(450);
    expect(segRight.textAlign).toBe('right');
  });

  it('spawns Long/Short Position scaled to viewport height/width with exact default R:R ratio', () => {
    // High-price symbol (BTCUSD at 90,000, visible range 4,000) must NEVER collapse to 45 pips!
    const geom = computePositionSpawnGeometry({
      entryPrice: 90000,
      isShort: false,
      pipSize: 1,
      precision: 2,
      stepSec: 900,
      defaultRr: 2,
      viewport: { priceSpan: 4000, visibleBars: 120 },
    });
    const risk = 90000 - geom.slPrice;
    const reward = geom.tpPrice - 90000;
    expect(risk).toBeGreaterThanOrEqual(400);
    expect(reward / risk).toBeCloseTo(2, 2);
    expect(geom.widthSec).toBe(900 * 29);

    const snappedTp = applyPositionTargetRr(
      { kind: 'long-position', p1: { time: 1, price: 90000 }, slPrice: 89500, tpPrice: 91000 },
      3,
      2,
    );
    expect(snappedTp).toBe(91500);
  });
});
