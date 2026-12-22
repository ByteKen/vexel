import { useCallback, useEffect, useRef, useState } from 'react';
import { isSecondaryClick } from '@/lib/platform';
import { useAlertStore } from '@/stores/alert-state';
import { useDrawingStore } from '@/stores/drawing-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { clampRadialCenter, hitTestRadialSector } from './radial-menu-utils';
import type { DrawingToolId } from '@/lib/market/market.types';

export interface RadialSession {
  x: number;
  y: number;
  openedAtMs: number;
  pinned: boolean;
}

const TAP_THRESHOLD_MS = 170;

function isTypingTarget(target: EventTarget | null): boolean {
  const el = target instanceof HTMLElement ? target : null;
  if (!el) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

function hasOpenModal(): boolean {
  const ws = useWorkspaceStore.getState();
  const al = useAlertStore.getState();
  const dr = useDrawingStore.getState();
  return Boolean(
    ws.commandPaletteOpen || ws.settingsModalOpen || ws.historyModalOpen ||
    ws.connectModalOpen || al.modal || dr.editingTextId,
  );
}

/**
 * Manages `Q` hold-to-flick / tap-to-open radial pie menu interaction, passive cursor tracking,
 * sector hit-testing, and clean dismissal on release, click-outside, or Escape.
 */
export function useRadialFavorites(
  boundsRef: React.RefObject<HTMLDivElement | null>,
  items: readonly DrawingToolId[],
  onSelectTool: (tool: DrawingToolId) => void,
) {
  const [session, setSession] = useState<RadialSession | null>(null);
  const [hoveredIdx, setHoveredIdx] = useState(-1);
  const [angleDeg, setAngleDeg] = useState<number | null>(null);

  const sessionRef = useRef<RadialSession | null>(null);
  const hoveredRef = useRef(-1);
  const pointerRef = useRef<{ x: number; y: number } | null>(null);
  sessionRef.current = session;
  hoveredRef.current = hoveredIdx;

  const closeMenu = useCallback(() => {
    setSession(null);
    setHoveredIdx(-1);
    setAngleDeg(null);
  }, []);

  const commitTool = useCallback(
    (tool: DrawingToolId) => {
      onSelectTool(tool);
      closeMenu();
    },
    [onSelectTool, closeMenu],
  );

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const rect = boundsRef.current?.getBoundingClientRect();
      if (!rect) return;
      const lx = e.clientX - rect.left;
      const ly = e.clientY - rect.top;
      if (lx >= 0 && lx <= rect.width && ly >= 0 && ly <= rect.height) {
        pointerRef.current = { x: lx, y: ly };
      }
      const cur = sessionRef.current;
      if (!cur) return;
      const dx = lx - cur.x;
      const dy = ly - cur.y;
      const idx = hitTestRadialSector(dx, dy, items.length);
      if (idx !== hoveredRef.current) setHoveredIdx(idx);
      setAngleDeg(idx >= 0 ? (Math.atan2(dy, dx) * 180) / Math.PI : null);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.key === 'Escape' && sessionRef.current) {
        e.preventDefault();
        closeMenu();
        return;
      }
      if (e.key.toLowerCase() !== 'q' || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      if (isTypingTarget(e.target) || hasOpenModal() || items.length === 0) return;
      e.preventDefault();
      if (sessionRef.current) {
        closeMenu();
        return;
      }
      const rect = boundsRef.current?.getBoundingClientRect();
      if (!rect || rect.width < 120 || rect.height < 120) return;
      const raw = pointerRef.current ?? { x: rect.width / 2, y: rect.height / 2 };
      const pos = clampRadialCenter(raw.x, raw.y, rect.width, rect.height);
      setHoveredIdx(-1);
      setAngleDeg(null);
      setSession({ x: pos.x, y: pos.y, openedAtMs: performance.now(), pinned: false });
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'q') return;
      const cur = sessionRef.current;
      if (!cur || cur.pinned) return;
      const heldMs = performance.now() - cur.openedAtMs;
      const idx = hoveredRef.current;
      if (idx >= 0 && items[idx]) commitTool(items[idx]);
      else if (heldMs >= TAP_THRESHOLD_MS) closeMenu();
      else setSession({ ...cur, pinned: true });
    };

    const onPointerDown = (e: PointerEvent) => {
      if (!sessionRef.current) return;
      if (isSecondaryClick(e)) {
        e.preventDefault();
        e.stopPropagation();
        closeMenu();
        return;
      }
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-radial-menu="true"]')) return;
      e.preventDefault();
      e.stopPropagation();
      if (hoveredRef.current >= 0 && items[hoveredRef.current]) {
        commitTool(items[hoveredRef.current]);
      } else {
        closeMenu();
      }
    };

    const onBlur = () => { if (sessionRef.current) closeMenu(); };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('blur', onBlur);
    };
  }, [boundsRef, items, closeMenu, commitTool]);

  return { session, hoveredIdx, angleDeg, closeMenu, commitTool };
}
