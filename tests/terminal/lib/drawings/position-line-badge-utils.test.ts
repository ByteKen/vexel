import { describe, expect, it } from 'vitest';
import { shouldPositionHitPreemptDrawing } from '@/components/features/chart/position-bar-state';
import { getSymbolSpec } from '@/constants/symbols';
import {
  buildPositionBadgeInputs,
  computePositionLineMetrics,
  layoutStackedPills,
  shouldShowProtectionBadges,
} from '@/lib/drawings/position-line-badge-utils';
import type { Position } from '@/lib/market/market.types';

const GOLD = getSymbolSpec('GOLD');

function makePos(overrides: Partial<Position> = {}): Position {
  return {
    id: 'pos-1',
    symbol: 'GOLD',
    side: 'LONG',
    lots: 0.47,
    entry: 3630.92,
    sl: 3624.67,
    tp: 3646.78,
    riskUsd: 295,
    openedAtUtc: '2026-12-25T00:00:00Z',
    ...overrides,
  };
}

describe('position-line-badge-utils', () => {
  it('computes live P&L, current R-multiple, and target TP/SL readouts', () => {
    const pos = makePos();
    // Mark price below entry by 1.25 (risk = 6.25 -> -0.20R)
    const m = computePositionLineMetrics(pos, 3629.67, GOLD);
    expect(m.sideLabel).toBe('BUY');
    expect(m.lotsText).toBe('0.47');
    expect(m.pnlTone).toBe('bear');
    expect(m.pnlText).toMatch(/^-\$/);
    expect(m.liveMetricText).toBe('-0.20R');
    expect(m.tpPayoutText).toMatch(/^\+\$/);
    expect(m.tpSecondaryText).toBe('2.54R');
    expect(m.slRiskText).toMatch(/^-\$/);
    expect(m.slSecondaryText).toBe('-63p');
  });

  it('falls back to signed pips when stop loss is not set', () => {
    const pos = makePos({ side: 'SHORT', sl: 0, tp: 3620.92 });
    const m = computePositionLineMetrics(pos, 3628.92, GOLD);
    expect(m.sideLabel).toBe('SELL');
    expect(m.pnlTone).toBe('bull');
    expect(m.liveMetricText).toBe('+20p');
    expect(m.tpSecondaryText).toBe('+100p');
    expect(m.slRiskText).toBeNull();
  });

  it('shows TP/SL pills always for 1 position and only for selected/hovered when layered', () => {
    expect(shouldShowProtectionBadges(1, { selected: false, hovered: false, slStaged: false, tpStaged: false })).toBe(true);
    expect(shouldShowProtectionBadges(3, { selected: false, hovered: false, slStaged: false, tpStaged: false })).toBe(false);
    expect(shouldShowProtectionBadges(3, { selected: true, hovered: false, slStaged: false, tpStaged: false })).toBe(true);
    expect(shouldShowProtectionBadges(3, { selected: false, hovered: true, slStaged: false, tpStaged: false })).toBe(true);
  });

  it('separates tightly layered pills vertically without leaving viewport bounds', () => {
    const layout = layoutStackedPills(
      [
        { id: 'p1', rawY: 120, priority: 1 },
        { id: 'p2', rawY: 124, priority: 3 },
        { id: 'p3', rawY: 128, priority: 1 },
      ],
      22,
      14,
      400,
      3,
    );
    const y1 = layout.get('p1')!.y;
    const y2 = layout.get('p2')!.y;
    const y3 = layout.get('p3')!.y;
    expect(y2 - y1).toBeGreaterThanOrEqual(25);
    expect(y3 - y2).toBeGreaterThanOrEqual(25);
    expect(y1).toBeGreaterThanOrEqual(14);
    expect(y3).toBeLessThanOrEqual(400);
    expect(layout.get('p1')!.shifted || layout.get('p3')!.shifted).toBe(true);
  });

  it('builds overlay inputs applying staged draft SL/TP only to the selected position', () => {
    const p1 = makePos({ id: 'p1' });
    const p2 = makePos({ id: 'p2', entry: 3632.0 });
    const other = makePos({ id: 'p3', symbol: 'EURUSD' });
    const list = buildPositionBadgeInputs([p1, p2, other], 'GOLD', 'p1', 'p2', 3622.0, null);
    expect(list).toHaveLength(2);
    expect(list[0]).toMatchObject({ id: 'p1', selected: true, hovered: false, sl: 3622.0, slStaged: true, tpStaged: false });
    expect(list[1]).toMatchObject({ id: 'p2', selected: false, hovered: true, sl: p2.sl, slStaged: false });
  });

  it('lets drawings win over passive entry lines while preserving direct pill and SL/TP drag priority', () => {
    const entryHit = { kind: 'entry' as const, positionId: 'pos-1' };
    const slDragHit = {
      kind: 'drag' as const,
      drag: { positionId: 'pos-1', field: 'sl' as const, price: 3624.67, y: 200, entry: 3630.92, lots: 0.47, side: 'LONG' as const, isDraft: true },
    };
    const entryBadge = { positionId: 'pos-1', kind: 'entry' as const, x: 500, y: 140, w: 120, h: 22 };

    // Drawing handle or body on the same Y as the entry line beats the passive entry line.
    expect(shouldPositionHitPreemptDrawing(null, entryHit, { drawingId: 'd1', handle: 'p2' }, null)).toBe(false);
    expect(shouldPositionHitPreemptDrawing(null, entryHit, { drawingId: 'd1', handle: 'body' }, null)).toBe(false);

    // Clicking empty space on the entry line (no drawing) or directly on the BUY/SL/TP pill wins.
    expect(shouldPositionHitPreemptDrawing(null, entryHit, null, null)).toBe(true);
    expect(shouldPositionHitPreemptDrawing(entryBadge, entryHit, { drawingId: 'd1', handle: 'p2' }, 'd1')).toBe(true);

    // Selected position SL/TP drag beats an unselected drawing body (e.g. background OB),
    // but yields to drawing handles or the currently selected drawing.
    expect(shouldPositionHitPreemptDrawing(null, slDragHit, { drawingId: 'd1', handle: 'body' }, null)).toBe(true);
    expect(shouldPositionHitPreemptDrawing(null, slDragHit, { drawingId: 'd1', handle: 'p2' }, null)).toBe(false);
    expect(shouldPositionHitPreemptDrawing(null, slDragHit, { drawingId: 'd1', handle: 'body' }, 'd1')).toBe(false);
  });
});
