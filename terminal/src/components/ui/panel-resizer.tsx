import { useCallback, useRef } from 'react';
import { cn } from '@/lib/utils';
import type { PointerEvent as ReactPointerEvent } from 'react';

interface PanelResizerProps {
  onResize: (deltaY: number) => void;
  onDoubleClick?: () => void;
  className?: string;
}

export function PanelResizer({ onResize, onDoubleClick, className }: PanelResizerProps) {
  const onResizeRef = useRef(onResize);
  onResizeRef.current = onResize;

  const handlePointerDown = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const target = event.currentTarget;
    let lastY = event.clientY;
    try { target.setPointerCapture(event.pointerId); } catch { /* fallback to window */ }

    const prevCursor = document.body.style.cursor;
    const prevSelect = document.body.style.userSelect;
    document.body.style.cursor = 'ns-resize';
    document.body.style.userSelect = 'none';

    const handleMove = (moveEvent: PointerEvent) => {
      const delta = lastY - moveEvent.clientY;
      lastY = moveEvent.clientY;
      if (delta !== 0) onResizeRef.current(delta);
    };

    const cleanup = () => {
      try { target.releasePointerCapture(event.pointerId); } catch { /* already released */ }
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', cleanup);
      window.removeEventListener('pointercancel', cleanup);
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevSelect;
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', cleanup);
    window.addEventListener('pointercancel', cleanup);
  }, []);

  return (
    <div
      role="separator"
      aria-orientation="horizontal"
      aria-label="Resize bottom panel"
      title="Drag to resize · Double-click to reset height"
      onPointerDown={handlePointerDown}
      onDoubleClick={onDoubleClick}
      className={cn(
        'group relative z-30 flex h-[5px] w-full shrink-0 cursor-ns-resize items-center justify-center bg-surface transition-colors',
        className,
      )}
    >
      <span className="h-px w-full bg-line transition-colors group-hover:h-[2px] group-hover:bg-white/60" />
      <span className="absolute inset-x-0 -top-1.5 -bottom-1.5" />
    </div>
  );
}
