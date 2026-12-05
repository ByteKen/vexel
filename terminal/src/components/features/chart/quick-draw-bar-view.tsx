import { useEffect, useRef, useState } from 'react';
import { GripVertical, Redo2, Undo2 } from 'lucide-react';
import { TvToolIcon } from '@/components/features/drawing-rail/tv-tool-icons';
import { ALL_TOOL_ITEMS } from '@/constants/drawing-tools';
import { cn } from '@/lib/utils';
import { useDrawingPrefsStore } from '@/stores/drawing-prefs-state';
import { useDrawingStore } from '@/stores/drawing-state';
import { useWorkspaceStore } from '@/stores/workspace-state';

interface QuickDrawBarViewProps {
  boundsRef: React.RefObject<HTMLDivElement | null>;
}

const EDGE_PAD = 8;
const RIGHT_AXIS_PAD = 82;
const BOTTOM_AXIS_PAD = 36;

function clampPos(
  x: number,
  y: number,
  bounds: DOMRect,
  bar: DOMRect,
): { x: number; y: number } {
  const maxX = Math.max(EDGE_PAD, bounds.width - bar.width - RIGHT_AXIS_PAD);
  const maxY = Math.max(EDGE_PAD, bounds.height - bar.height - BOTTOM_AXIS_PAD);
  return {
    x: Math.round(Math.min(Math.max(EDGE_PAD, x), maxX)),
    y: Math.round(Math.min(Math.max(EDGE_PAD, y), maxY)),
  };
}

export function QuickDrawBarView({ boundsRef }: QuickDrawBarViewProps) {
  const activeTool = useWorkspaceStore((s) => s.activeTool);
  const setActiveTool = useWorkspaceStore((s) => s.setActiveTool);
  const undoCount = useDrawingStore((s) => s.undoStack.length);
  const redoCount = useDrawingStore((s) => s.redoStack.length);
  const undo = useDrawingStore((s) => s.undo);
  const redo = useDrawingStore((s) => s.redo);

  const visible = useDrawingPrefsStore((s) => s.showFavoritesBar);
  const favorites = useDrawingPrefsStore((s) => s.favorites);
  const savedPos = useDrawingPrefsStore((s) => s.barPos);
  const setBarPos = useDrawingPrefsStore((s) => s.setBarPos);

  const barRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const latestPosRef = useRef<{ x: number; y: number } | null>(savedPos);
  const [livePos, setLivePos] = useState<{ x: number; y: number } | null>(savedPos);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    latestPosRef.current = savedPos;
    setLivePos(savedPos);
  }, [savedPos]);

  useEffect(() => {
    const onResize = () => {
      const bounds = boundsRef.current?.getBoundingClientRect();
      const bar = barRef.current?.getBoundingClientRect();
      if (!bounds || !bar || !livePos) return;
      const clamped = clampPos(livePos.x, livePos.y, bounds, bar);
      if (clamped.x !== livePos.x || clamped.y !== livePos.y) setLivePos(clamped);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [boundsRef, livePos]);

  if (!visible) return null;

  const onGripDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    const bounds = boundsRef.current?.getBoundingClientRect();
    const bar = barRef.current?.getBoundingClientRect();
    if (!bounds || !bar) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const origX = bar.left - bounds.left;
    const origY = bar.top - bounds.top;
    dragRef.current = { startX: e.clientX, startY: e.clientY, origX, origY };
    setDragging(true);
  };

  const onGripMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const bounds = boundsRef.current?.getBoundingClientRect();
    const bar = barRef.current?.getBoundingClientRect();
    if (!bounds || !bar) return;
    const next = clampPos(
      drag.origX + (e.clientX - drag.startX),
      drag.origY + (e.clientY - drag.startY),
      bounds,
      bar,
    );
    latestPosRef.current = next;
    setLivePos(next);
  };

  const onGripUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragRef.current) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    dragRef.current = null;
    setDragging(false);
    if (latestPosRef.current) setBarPos(latestPosRef.current);
  };

  const style: React.CSSProperties = livePos
    ? { left: livePos.x, top: livePos.y }
    : { right: 90, top: 44 };

  return (
    <div
      ref={barRef}
      style={style}
      onPointerDown={(e) => e.stopPropagation()}
      className={cn(
        'pointer-events-auto absolute z-30 hidden md:inline-flex items-center gap-1 rounded-[7px] border bg-[#101010]/94 px-1.5 py-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.78)] backdrop-blur-md select-none',
        dragging ? 'border-white/45' : 'border-[#2f2f2f]',
      )}
    >
      <button
        type="button"
        aria-label="Drag favorite drawing toolbar"
        title="Drag to move · Double-click to reset position"
        onPointerDown={onGripDown}
        onPointerMove={onGripMove}
        onPointerUp={onGripUp}
        onPointerCancel={onGripUp}
        onDoubleClick={() => {
          setLivePos(null);
          setBarPos(null);
        }}
        className={cn(
          'flex h-[34px] w-[20px] items-center justify-center rounded-[4px] text-ink-muted hover:text-ink-secondary touch-none',
          dragging ? 'cursor-grabbing text-white' : 'cursor-grab',
        )}
      >
        <GripVertical className="h-4 w-4" />
      </button>

      {favorites.map((id) => {
        const meta = ALL_TOOL_ITEMS[id];
        if (!meta) return null;
        const active = activeTool === id;
        return (
          <button
            key={id}
            type="button"
            title={meta.shortcut ? `${meta.label} (${meta.shortcut})` : meta.label}
            onClick={() => setActiveTool(active ? 'crosshair' : id)}
            className={cn(
              'flex h-[34px] w-[34px] items-center justify-center rounded-[5px] transition-colors cursor-pointer',
              active ? 'bg-white text-black' : 'text-ink-secondary hover:bg-[#232323] hover:text-white',
            )}
          >
            <TvToolIcon id={id} className="h-[20px] w-[20px]" />
          </button>
        );
      })}

      <span className="mx-1 h-5 w-px bg-[#2c2c2c]" />

      <button
        type="button"
        title="Undo drawing (Ctrl+Z)"
        disabled={undoCount === 0}
        onClick={undo}
        className="flex h-[34px] w-[32px] items-center justify-center rounded-[5px] text-ink-secondary hover:bg-[#232323] hover:text-white disabled:opacity-30 cursor-pointer disabled:cursor-default"
      >
        <Undo2 className="h-4 w-4" />
      </button>
      <button
        type="button"
        title="Redo drawing (Ctrl+Y)"
        disabled={redoCount === 0}
        onClick={redo}
        className="flex h-[34px] w-[32px] items-center justify-center rounded-[5px] text-ink-secondary hover:bg-[#232323] hover:text-white disabled:opacity-30 cursor-pointer disabled:cursor-default"
      >
        <Redo2 className="h-4 w-4" />
      </button>
    </div>
  );
}
