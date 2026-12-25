import { useCallback, useRef } from 'react';
import { cn } from '@/lib/utils';
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';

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
      window.removeEventListener('blur', cleanup);
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevSelect;
      onDragRef.current?.(false);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', cleanup);
    window.addEventListener('pointercancel', cleanup);
    window.addEventListener('blur', cleanup);
  }, [isVertical]);

  const handleKeyDown = useCallback((event: ReactKeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 40 : 16;
    if (isVertical && event.key === 'ArrowLeft') { event.preventDefault(); onResizeRef.current(step); }
    else if (isVertical && event.key === 'ArrowRight') { event.preventDefault(); onResizeRef.current(-step); }
    else if (!isVertical && event.key === 'ArrowUp') { event.preventDefault(); onResizeRef.current(step); }
    else if (!isVertical && event.key === 'ArrowDown') { event.preventDefault(); onResizeRef.current(-step); }
    else if ((event.key === 'Enter' || event.key === 'Home') && onDoubleClick) {
      event.preventDefault();
      onDoubleClick();
    }
  }, [isVertical, onDoubleClick]);

  return (
    <div
      role="separator"
      tabIndex={0}
      aria-orientation={orientation}
      aria-label={isVertical ? 'Resize right sidebar (Arrow keys, Enter to reset)' : 'Resize bottom panel (Arrow keys, Enter to reset)'}
      title={isVertical ? 'Drag or Arrow keys to resize · Double-click or Enter to reset' : 'Drag or Arrow keys to resize · Double-click or Enter to reset'}
      onPointerDown={handlePointerDown}
      onKeyDown={handleKeyDown}
      onDoubleClick={onDoubleClick}
      className={cn(
        'group relative z-30 flex shrink-0 touch-none items-center justify-center bg-surface transition-colors focus-visible:outline-none focus-visible:bg-hover/60',
        isVertical ? 'h-full w-[5px] cursor-ew-resize' : 'h-[5px] w-full cursor-ns-resize',
        className,
      )}
    >
      <span
        className={cn(
          'bg-line transition-colors group-hover:bg-line-focus group-focus-visible:bg-accent',
          isVertical ? 'h-full w-px group-hover:w-[2px] group-focus-visible:w-[2px]' : 'h-px w-full group-hover:h-[2px] group-focus-visible:h-[2px]',
        )}
      />
      <span className={cn('absolute', isVertical ? 'inset-y-0 -left-1.5 -right-1.5' : 'inset-x-0 -top-1.5 -bottom-1.5')} />
    </div>
  );
}
