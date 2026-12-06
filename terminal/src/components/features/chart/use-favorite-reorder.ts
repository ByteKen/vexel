import { useCallback, useEffect, useRef, useState } from 'react';
import type { DrawingToolId } from '@/lib/market/market.types';

const REORDER_THRESHOLD_PX = 5;
const FALLBACK_SLOT_STEP_PX = 38;

export interface FavoriteDragState {
  activeId: DrawingToolId;
  fromIdx: number;
  targetIdx: number;
  deltaX: number;
  stepPx: number;
}

interface PendingDrag {
  id: DrawingToolId;
  fromIdx: number;
  pointerId: number;
  startX: number;
  centers: number[];
  stepPx: number;
  active: boolean;
  targetIdx: number;
  deltaX: number;
}

/** Clamps horizontal drag offset so the lifted tool stays inside the favorites strip. */
export function clampDragDeltaX(centers: readonly number[], fromIdx: number, rawDeltaX: number): number {
  if (centers.length <= 1 || fromIdx < 0 || fromIdx >= centers.length) return 0;
  const minDelta = centers[0] - centers[fromIdx];
  const maxDelta = centers[centers.length - 1] - centers[fromIdx];
  return Math.min(Math.max(rawDeltaX, minDelta), maxDelta);
}

/** Returns the target slot index as the dragged tool's center crosses neighbor midpoints. */
export function computeReorderTargetIndex(
  centers: readonly number[],
  fromIdx: number,
  deltaX: number,
): number {
  if (centers.length <= 1 || fromIdx < 0 || fromIdx >= centers.length) return fromIdx;
  const dragCenter = centers[fromIdx] + deltaX;
  let target = fromIdx;
  if (deltaX > 0) {
    for (let i = fromIdx + 1; i < centers.length; i += 1) {
      const midpoint = (centers[i - 1] + centers[i]) / 2;
      if (dragCenter >= midpoint) target = i;
      else break;
    }
  } else if (deltaX < 0) {
    for (let i = fromIdx - 1; i >= 0; i -= 1) {
      const midpoint = (centers[i] + centers[i + 1]) / 2;
      if (dragCenter <= midpoint) target = i;
      else break;
    }
  }
  return target;
}

/** Computes the live horizontal offset for each non-dragged sibling slot during reorder. */
export function computeSlotShiftPx(
  idx: number,
  fromIdx: number,
  targetIdx: number,
  stepPx: number,
): number {
  if (idx === fromIdx) return 0;
  if (fromIdx < targetIdx && idx > fromIdx && idx <= targetIdx) return -stepPx;
  if (fromIdx > targetIdx && idx >= targetIdx && idx < fromIdx) return stepPx;
  return 0;
}

export function useFavoriteReorder(
  visibleIds: readonly DrawingToolId[],
  onReorder: (fromId: DrawingToolId, toId: DrawingToolId) => void,
) {
  const itemRefs = useRef(new Map<DrawingToolId, HTMLButtonElement>());
  const pendingRef = useRef<PendingDrag | null>(null);
  const suppressClickIdRef = useRef<DrawingToolId | null>(null);
  const [dragState, setDragState] = useState<FavoriteDragState | null>(null);

  const registerItem = useCallback((id: DrawingToolId, el: HTMLButtonElement | null) => {
    if (el) itemRefs.current.set(id, el);
    else itemRefs.current.delete(id);
  }, []);

  const cancelDrag = useCallback(() => {
    const p = pendingRef.current;
    pendingRef.current = null;
    if (p) {
      const el = itemRefs.current.get(p.id);
      if (el?.hasPointerCapture(p.pointerId)) el.releasePointerCapture(p.pointerId);
      if (p.active) {
        suppressClickIdRef.current = p.id;
        window.setTimeout(() => {
          if (suppressClickIdRef.current === p.id) suppressClickIdRef.current = null;
        }, 250);
      }
    }
    setDragState(null);
  }, []);

  useEffect(() => {
    if (!dragState) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        cancelDrag();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dragState, cancelDrag]);

  const onItemPointerDown = (e: React.PointerEvent<HTMLButtonElement>, id: DrawingToolId, idx: number) => {
    if (e.button !== 0 || visibleIds.length <= 1) return;
    const centers = visibleIds.map((itemId, i) => {
      const rect = itemRefs.current.get(itemId)?.getBoundingClientRect();
      return rect ? rect.left + rect.width / 2 : i * FALLBACK_SLOT_STEP_PX;
    });
    const stepPx = centers.length >= 2 ? Math.max(1, centers[1] - centers[0]) : FALLBACK_SLOT_STEP_PX;
    e.currentTarget.setPointerCapture(e.pointerId);
    pendingRef.current = {
      id,
      fromIdx: idx,
      pointerId: e.pointerId,
      startX: e.clientX,
      centers,
      stepPx,
      active: false,
      targetIdx: idx,
      deltaX: 0,
    };
  };

  const onItemPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const p = pendingRef.current;
    if (!p || p.pointerId !== e.pointerId) return;
    const rawDelta = e.clientX - p.startX;
    if (!p.active) {
      if (Math.abs(rawDelta) < REORDER_THRESHOLD_PX) return;
      p.active = true;
    }
    e.preventDefault();
    const deltaX = clampDragDeltaX(p.centers, p.fromIdx, rawDelta);
    const targetIdx = computeReorderTargetIndex(p.centers, p.fromIdx, deltaX);
    p.deltaX = deltaX;
    p.targetIdx = targetIdx;
    setDragState({ activeId: p.id, fromIdx: p.fromIdx, targetIdx, deltaX, stepPx: p.stepPx });
  };

  const finishDrag = (e: React.PointerEvent<HTMLButtonElement>, commit: boolean) => {
    const p = pendingRef.current;
    if (!p || p.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    pendingRef.current = null;
    if (!p.active) return;
    suppressClickIdRef.current = p.id;
    window.setTimeout(() => {
      if (suppressClickIdRef.current === p.id) suppressClickIdRef.current = null;
    }, 0);
    setDragState(null);
    if (commit && p.targetIdx !== p.fromIdx) {
      const targetId = visibleIds[p.targetIdx];
      if (targetId) onReorder(p.id, targetId);
    }
  };

  const consumeSuppressedClick = (id: DrawingToolId): boolean => {
    if (suppressClickIdRef.current !== id) return false;
    suppressClickIdRef.current = null;
    return true;
  };

  const onItemKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, id: DrawingToolId, idx: number) => {
    if (!e.altKey || visibleIds.length <= 1) return;
    if (e.key === 'ArrowLeft' && idx > 0) {
      e.preventDefault();
      onReorder(id, visibleIds[idx - 1]);
    } else if (e.key === 'ArrowRight' && idx < visibleIds.length - 1) {
      e.preventDefault();
      onReorder(id, visibleIds[idx + 1]);
    }
  };

  return {
    dragState,
    registerItem,
    onItemPointerDown,
    onItemPointerMove,
    onItemPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => finishDrag(e, true),
    onItemPointerCancel: (e: React.PointerEvent<HTMLButtonElement>) => finishDrag(e, false),
    onItemKeyDown,
    consumeSuppressedClick,
  };
}
