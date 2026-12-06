import { describe, expect, it } from 'vitest';
import {
  arcControlPoint,
  computeEllipseParams,
  computeRotatedRectCorners,
  fixedClickPointCount,
  hitTestArrowOrShape,
  isMultiPointTool,
  parsePathHandleIndex,
  pointInPolygon,
  sampleCubicBezier,
  sampleQuadBezier,
} from '@/lib/drawings/shape-geometry-utils';
import type { DrawingItem } from '@/lib/drawings/drawing.types';

function makeShape(overrides: Partial<DrawingItem>): DrawingItem {
  return {
    id: 'shp-1',
    symbol: 'BTCUSD',
    timeframe: '5m',
    kind: 'circle',
    p1: { time: 100, price: 100 },
    p2: { time: 200, price: 100 },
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

describe('shape-geometry-utils', () => {
  it('classifies fixed and open multi-point tools and parses vertex handles', () => {
    expect(fixedClickPointCount('triangle')).toBe(3);
    expect(fixedClickPointCount('rotated-rectangle')).toBe(3);
    expect(fixedClickPointCount('ellipse')).toBe(3);
    expect(fixedClickPointCount('arc')).toBe(3);
    expect(fixedClickPointCount('curve')).toBe(3);
    expect(fixedClickPointCount('double-curve')).toBe(4);
    expect(fixedClickPointCount('path')).toBeNull();
    expect(isMultiPointTool('path')).toBe(true);
    expect(isMultiPointTool('polyline')).toBe(true);
    expect(isMultiPointTool('circle')).toBe(false);
    expect(parsePathHandleIndex('pt:2')).toBe(2);
    expect(parsePathHandleIndex('p1')).toBeNull();
  });

  it('computes perpendicular rotated rectangle corners and ellipse axes', () => {
    const corners = computeRotatedRectCorners({ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 40, y: 50 });
    expect(corners).toEqual([
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 50 },
      { x: 0, y: 50 },
    ]);
    expect(pointInPolygon({ x: 50, y: 25 }, corners)).toBe(true);
    expect(pointInPolygon({ x: 150, y: 25 }, corners)).toBe(false);

    const ell = computeEllipseParams({ x: 0, y: 100 }, { x: 200, y: 100 }, { x: 100, y: 60 });
    expect(ell).toEqual({ cx: 100, cy: 100, rx: 100, ry: 40, angle: 0 });
  });

  it('places quadratic arc control point so midpoint passes through anchor', () => {
    const p0 = { x: 0, y: 100 };
    const p1 = { x: 100, y: 100 };
    const through = { x: 50, y: 40 };
    const ctrl = arcControlPoint(p0, p1, through);
    const mid = sampleQuadBezier(p0, ctrl, p1, 2)[1];
    expect(mid.x).toBeCloseTo(50, 5);
    expect(mid.y).toBeCloseTo(40, 5);
    expect(sampleCubicBezier(p0, { x: 25, y: 20 }, { x: 75, y: 180 }, p1, 16)).toHaveLength(17);
  });

  it('hit-tests arrow marks, circles, and multi-point vertex handles', () => {
    const mark = makeShape({ kind: 'arrow-mark-up' });
    expect(hitTestArrowOrShape({ x: 100, y: 112 }, mark, { p1: { x: 100, y: 100 }, p2: null, slY: null, tpY: null, canvasWidth: 800 }, 9, 7)?.handle).toBe('body');
    expect(hitTestArrowOrShape({ x: 100, y: 60 }, mark, { p1: { x: 100, y: 100 }, p2: null, slY: null, tpY: null, canvasWidth: 800 }, 9, 7)).toBeNull();

    const circle = makeShape({ kind: 'circle' });
    expect(hitTestArrowOrShape({ x: 150, y: 100 }, circle, { p1: { x: 100, y: 100 }, p2: { x: 150, y: 100 }, slY: null, tpY: null, canvasWidth: 800 }, 9, 7)?.handle).toBe('p2');
    expect(hitTestArrowOrShape({ x: 120, y: 110 }, circle, { p1: { x: 100, y: 100 }, p2: { x: 150, y: 100 }, slY: null, tpY: null, canvasWidth: 800 }, 9, 7)?.handle).toBe('body');

    const tri = makeShape({ kind: 'triangle' });
    const triCoords = { p1: { x: 0, y: 0 }, p2: { x: 100, y: 0 }, slY: null, tpY: null, path: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 50, y: 80 }], canvasWidth: 800 };
    expect(hitTestArrowOrShape({ x: 51, y: 79 }, tri, triCoords, 9, 7)?.handle).toBe('pt:2');
    expect(hitTestArrowOrShape({ x: 50, y: 30 }, tri, triCoords, 9, 7)?.handle).toBe('body');
  });
});
