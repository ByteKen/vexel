import { describe, expect, it } from 'vitest';
import {
  clampDragDeltaX,
  computeReorderTargetIndex,
  computeSlotShiftPx,
} from '@/components/features/chart/use-favorite-reorder';
import { moveFavoriteTool, useDrawingPrefsStore } from '@/stores/drawing-prefs-state';
import type { DrawingToolId } from '@/lib/market/market.types';

describe('moveFavoriteTool', () => {
  const sample: DrawingToolId[] = ['trendline', 'horizontal', 'rectangle', 'fib'];

  it('reorders items left-to-right and right-to-left without mutating input', () => {
    expect(moveFavoriteTool(sample, 'trendline', 'rectangle')).toEqual(['horizontal', 'rectangle', 'trendline', 'fib']);
    expect(moveFavoriteTool(sample, 'fib', 'horizontal')).toEqual(['trendline', 'fib', 'horizontal', 'rectangle']);
    expect(moveFavoriteTool(sample, 'trendline', 'fib')).toEqual(['horizontal', 'rectangle', 'fib', 'trendline']);
    expect(moveFavoriteTool(sample, 'fib', 'trendline')).toEqual(['fib', 'trendline', 'horizontal', 'rectangle']);
    expect(sample).toEqual(['trendline', 'horizontal', 'rectangle', 'fib']);
  });

  it('returns the same array reference for no-op or missing ids', () => {
    expect(moveFavoriteTool(sample, 'horizontal', 'horizontal')).toBe(sample);
    expect(moveFavoriteTool(sample, 'brush', 'horizontal')).toBe(sample);
    expect(moveFavoriteTool(sample, 'horizontal', 'brush')).toBe(sample);
  });

  it('updates store order via reorderFavoriteTool', () => {
    const prev = useDrawingPrefsStore.getState().favorites;
    useDrawingPrefsStore.setState({ favorites: [...sample] });
    useDrawingPrefsStore.getState().reorderFavoriteTool('rectangle', 'trendline');
    expect(useDrawingPrefsStore.getState().favorites).toEqual(['rectangle', 'trendline', 'horizontal', 'fib']);
    useDrawingPrefsStore.setState({ favorites: prev });
  });
});

describe('favorite toolbar drag geometry helpers', () => {
  const centers = [20, 58, 96, 134]; // 38px slot step

  it('clamps horizontal delta strictly within first and last slot centers', () => {
    expect(clampDragDeltaX(centers, 1, -200)).toBe(-38);
    expect(clampDragDeltaX(centers, 1, 200)).toBe(76);
    expect(clampDragDeltaX(centers, 1, 14)).toBe(14);
    expect(clampDragDeltaX([20], 0, 50)).toBe(0);
  });

  it('computes target index when dragged center crosses neighbor midpoints', () => {
    expect(computeReorderTargetIndex(centers, 0, 18)).toBe(0);
    expect(computeReorderTargetIndex(centers, 0, 19)).toBe(1);
    expect(computeReorderTargetIndex(centers, 0, 58)).toBe(2);
    expect(computeReorderTargetIndex(centers, 0, 114)).toBe(3);

    expect(computeReorderTargetIndex(centers, 3, -18)).toBe(3);
    expect(computeReorderTargetIndex(centers, 3, -19)).toBe(2);
    expect(computeReorderTargetIndex(centers, 3, -114)).toBe(0);
  });

  it('shifts only sibling slots between fromIdx and targetIdx', () => {
    // Dragging index 0 -> 2 shifts 1 and 2 left by -38px
    expect(computeSlotShiftPx(0, 0, 2, 38)).toBe(0);
    expect(computeSlotShiftPx(1, 0, 2, 38)).toBe(-38);
    expect(computeSlotShiftPx(2, 0, 2, 38)).toBe(-38);
    expect(computeSlotShiftPx(3, 0, 2, 38)).toBe(0);

    // Dragging index 3 -> 1 shifts 1 and 2 right by +38px
    expect(computeSlotShiftPx(0, 3, 1, 38)).toBe(0);
    expect(computeSlotShiftPx(1, 3, 1, 38)).toBe(38);
    expect(computeSlotShiftPx(2, 3, 1, 38)).toBe(38);
    expect(computeSlotShiftPx(3, 3, 1, 38)).toBe(0);
  });
});
