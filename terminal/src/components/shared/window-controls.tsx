import { useEffect, useState } from 'react';
import { Minus, Square, X } from 'lucide-react';
import { isTauriRuntime } from '@/lib/bridge/mt5-client';

const INTERACTIVE_SELECTOR = 'button, a, input, select, textarea, [role="button"], [data-no-drag="true"]';

export function handleTitlebarMouseDown(event: React.MouseEvent<HTMLElement>): void {
  if (!isTauriRuntime() || event.button !== 0) return;
  const target = event.target as HTMLElement | null;
  if (target?.closest(INTERACTIVE_SELECTOR)) return;

  void import('@tauri-apps/api/window').then(({ getCurrentWindow }) => {
    const win = getCurrentWindow();
    if (event.detail === 2) {
      void win.toggleMaximize();
    } else {
      void win.startDragging();
    }
  });
}

export function WindowControls() {
  const [native, setNative] = useState(false);
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    setNative(true);
    let disposed = false;
    let unlisten: (() => void) | undefined;

    void import('@tauri-apps/api/window').then(async ({ getCurrentWindow }) => {
      const win = getCurrentWindow();
      const sync = async () => {
        try {
          const next = await win.isMaximized();
          if (!disposed) setMaximized(next);
        } catch {
          // Ignore outside desktop shell
        }
      };
      await sync();
      const off = await win.onResized(() => { void sync(); });
      if (disposed) off();
      else unlisten = off;
    });

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  if (!native) return <span className="w-2.5 shrink-0" aria-hidden="true" />;

  const invokeWin = (action: 'min' | 'max' | 'close') => {
    void import('@tauri-apps/api/window').then(({ getCurrentWindow }) => {
      const win = getCurrentWindow();
      if (action === 'min') void win.minimize();
      else if (action === 'max') void win.toggleMaximize();
      else void win.close();
    });
  };

  return (
    <div
      data-no-drag="true"
      className="ml-1 flex h-full shrink-0 items-stretch border-l border-line"
    >
      <button
        type="button"
        aria-label="Minimize window"
        title="Minimize"
        onClick={() => invokeWin('min')}
        className="flex h-full w-[38px] items-center justify-center text-ink-secondary transition-colors hover:bg-hover hover:text-ink cursor-pointer"
      >
        <Minus className="h-3.5 w-3.5 stroke-[1.6]" />
      </button>
      <button
        type="button"
        aria-label={maximized ? 'Restore window' : 'Maximize window'}
        title={maximized ? 'Restore' : 'Maximize'}
        onClick={() => invokeWin('max')}
        className="flex h-full w-[38px] items-center justify-center text-ink-secondary transition-colors hover:bg-hover hover:text-ink cursor-pointer"
      >
        {maximized ? <RestoreIcon /> : <Square className="h-[11px] w-[11px] stroke-[1.6]" />}
      </button>
      <button
        type="button"
        aria-label="Close VEXEL"
        title="Close VEXEL"
        onClick={() => invokeWin('close')}
        className="flex h-full w-[42px] items-center justify-center text-ink-secondary transition-colors hover:bg-[#f23645] hover:text-white cursor-pointer"
      >
        <X className="h-3.5 w-3.5 stroke-[1.7]" />
      </button>
    </div>
  );
}

function RestoreIcon() {
  return (
    <svg width="11" height="11" viewBox="0 0 11 11" fill="none" aria-hidden="true">
      <rect x="1" y="3" width="7" height="7" rx="0.5" stroke="currentColor" strokeWidth="1.25" />
      <path d="M3 3V1.5C3 1.22 3.22 1 3.5 1H9.5C9.78 1 10 1.22 10 1.5V7.5C10 7.78 9.78 8 9.5 8H8" stroke="currentColor" strokeWidth="1.25" />
    </svg>
  );
}
