import { useCallback, useRef } from 'react';
import { cn } from '@/lib/utils';
import type { PointerEvent as ReactPointerEvent } from 'react';

interface PanelResizerProps {
  orientation?: 'horizontal' | 'vertical';
  onResize: (delta: number) => void;
  onDoubleClick?: () => void;
  onDragStateChange?: (dragging: boolean) => void;
  className?: string;
}

export function PanelResizer({
  orientation = 'horizontal',
  onResize,
  onDoubleClick,
  onDragStateChange,
  className,
}: PanelResizerProps) {
  const onResizeRef = useRef(onResize);
  onResizeRef.current = onResize;
  const onDragRef = useRef(onDragStateChange);
  onDragRef.current = onDragStateChange;
  const isVertical = orientation === 'vertical';

  const handlePointerDown = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const target = event.currentTarget;
    let lastPos = isVertical ? event.clientX : event.clientY;
    try { target.setPointerCapture(event.pointerId); } catch { /* fallback to window */ }

    const prevCursor = document.body.style.cursor;
    const prevSelect = document.body.style.userSelect;
    document.body.style.cursor = isVertical ? 'ew-resize' : 'ns-resize';
    document.body.style.userSelect = 'none';
    onDragRef.current?.(true);

    const handleMove = (moveEvent: PointerEvent) => {
      const curPos = isVertical ? moveEvent.clientX : moveEvent.clientY;
      const delta = lastPos - curPos;
      lastPos = curPos;
      if (delta !== 0) onResizeRef.current(delta);
    };

    const cleanup = () => {
      try { target.releasePointerCapture(event.pointerId); } catch { /* already released */ }
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', cleanup);
      window.removeEventListener('pointercancel', cleanup);
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevSelect;
      onDragRef.current?.(false);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', cleanup);
    window.addEventListener('pointercancel', cleanup);
  }, [isVertical]);

  return (
    <div
      role="separator"
      aria-orientation={orientation}
      aria-label={isVertical ? 'Resize right sidebar' : 'Resize bottom panel'}
      title={isVertical ? 'Drag to resize · Double-click to reset width' : 'Drag to resize · Double-click to reset height'}
      onPointerDown={handlePointerDown}
      onDoubleClick={onDoubleClick}
      className={cn(
        'group relative z-30 flex shrink-0 items-center justify-center bg-surface transition-colors',
        isVertical ? 'h-full w-[5px] cursor-ew-resize' : 'h-[5px] w-full cursor-ns-resize',
        className,
      )}
    >
      <span
        className={cn(
          'bg-line transition-colors group-hover:bg-white/60',
          isVertical ? 'h-full w-px group-hover:w-[2px]' : 'h-px w-full group-hover:h-[2px]',
        )}
      />
      <span className={cn('absolute', isVertical ? 'inset-y-0 -left-1.5 -right-1.5' : 'inset-x-0 -top-1.5 -bottom-1.5')} />
    </div>
  );
}
