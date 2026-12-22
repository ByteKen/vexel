import { useEffect, useState } from 'react';
import { isTauriRuntime } from '@/lib/bridge/mt5-client';
import { isLinuxDesktop } from '@/lib/platform';

type ResizeDirection =
  | 'North' | 'South' | 'East' | 'West'
  | 'NorthEast' | 'NorthWest' | 'SouthEast' | 'SouthWest';

const HANDLES: readonly { dir: ResizeDirection; className: string }[] = [
  { dir: 'North', className: 'top-0 left-2 right-2 h-[5px] cursor-ns-resize' },
  { dir: 'South', className: 'bottom-0 left-2 right-2 h-[5px] cursor-ns-resize' },
  { dir: 'West', className: 'left-0 top-2 bottom-2 w-[5px] cursor-ew-resize' },
  { dir: 'East', className: 'right-0 top-2 bottom-2 w-[5px] cursor-ew-resize' },
  { dir: 'NorthWest', className: 'top-0 left-0 h-[10px] w-[10px] cursor-nwse-resize' },
  { dir: 'NorthEast', className: 'top-0 right-0 h-[10px] w-[10px] cursor-nesw-resize' },
  { dir: 'SouthWest', className: 'bottom-0 left-0 h-[10px] w-[10px] cursor-nesw-resize' },
  { dir: 'SouthEast', className: 'bottom-0 right-0 h-[10px] w-[10px] cursor-nwse-resize' },
];

/**
 * Provides invisible edge/corner resize handles for frameless Linux Wayland windows
 * (`decorations: false`), where compositors do not draw outer resize borders.
 */
export function WindowResizeHandles() {
  const [active, setActive] = useState(false);

  useEffect(() => {
    if (!isTauriRuntime() || !isLinuxDesktop()) return;
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void import('@tauri-apps/api/window').then(async ({ getCurrentWindow }) => {
      const win = getCurrentWindow();
      const sync = async () => {
        try {
          const max = await win.isMaximized();
          if (!disposed) setActive(!max);
        } catch { /* ignore */ }
      };
      await sync();
      const off = await win.onResized(() => { void sync(); });
      if (disposed) off();
      else unlisten = off;
    });
    return () => { disposed = true; unlisten?.(); };
  }, []);

  if (!active) return null;

  const startResize = (dir: ResizeDirection) => (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    void import('@tauri-apps/api/window').then(({ getCurrentWindow }) => {
      void getCurrentWindow().startResizeDragging(dir);
    });
  };

  return (
    <>
      {HANDLES.map((h) => (
        <div
          key={h.dir}
          aria-hidden="true"
          data-no-drag="true"
          onMouseDown={startResize(h.dir)}
          className={`fixed z-40 ${h.className}`}
        />
      ))}
    </>
  );
}
