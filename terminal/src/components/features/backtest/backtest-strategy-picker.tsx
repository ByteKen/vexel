import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Code2, FlaskConical } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { SavedScript } from '@/lib/script/script.types';

interface BacktestStrategyPickerProps {
  scripts: readonly SavedScript[];
  activeScript: SavedScript | null;
  onSelect: (id: string) => void;
  onEdit: (id: string) => void;
}

interface MenuCoords {
  left: number;
  bottom: number;
  width: number;
}

export function BacktestStrategyPicker({
  scripts,
  activeScript,
  onSelect,
  onEdit,
}: BacktestStrategyPickerProps) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<MenuCoords | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const syncPosition = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const width = Math.max(248, Math.min(320, rect.width + 72));
      const left = Math.min(rect.left, Math.max(8, window.innerWidth - width - 8));
      const bottom = Math.max(8, window.innerHeight - rect.top + 6);
      setCoords({ left, bottom, width });
    };

    syncPosition();
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };

    window.addEventListener('resize', syncPosition);
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('resize', syncPosition);
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          'inline-flex h-[24px] max-w-[235px] items-center gap-1.5 rounded-[5px] border px-2 text-[11px] font-medium transition-colors cursor-pointer',
          open
            ? 'border-line-focus bg-elevated text-ink'
            : 'border-line bg-elevated/80 text-ink hover:border-line-focus hover:bg-elevated',
        )}
      >
        <FlaskConical className="h-3 w-3 shrink-0 text-ink-muted" />
        <span className="truncate">{activeScript?.name ?? 'Select Strategy'}</span>
        {activeScript?.builtin && (
          <span className="hidden sm:inline shrink-0 rounded-[3px] border border-line bg-surface-deep px-1 py-px text-[8.5px] font-medium uppercase tracking-[0.04em] text-ink-muted">
            Built-in
          </span>
        )}
        <ChevronDown className={cn('h-3 w-3 shrink-0 text-ink-muted transition-transform', open && 'rotate-180')} />
      </button>

      {open && coords && createPortal(
        <div
          ref={menuRef}
          role="listbox"
          style={{ left: coords.left, bottom: coords.bottom, width: coords.width }}
          className="fixed z-50 overflow-hidden rounded-[8px] border border-line bg-surface shadow-2xl"
        >
          <div className="flex items-center justify-between border-b border-line-muted px-2.5 py-1.5">
            <span className="text-[9.5px] font-semibold uppercase tracking-[0.07em] text-ink-muted">
              Strategies ({scripts.length})
            </span>
            {activeScript && (
              <button
                type="button"
                onClick={() => { setOpen(false); onEdit(activeScript.id); }}
                className="inline-flex items-center gap-1 rounded-[4px] px-1.5 py-0.5 text-[10px] text-ink-secondary transition-colors hover:bg-hover hover:text-ink cursor-pointer"
              >
                <Code2 className="h-3 w-3" />
                <span>Script Editor</span>
              </button>
            )}
          </div>

          <div className="max-h-[240px] overflow-y-auto p-1">
            {scripts.length === 0 ? (
              <div className="px-2.5 py-4 text-center text-[11px] text-ink-muted">
                No strategy scripts available.
              </div>
            ) : (
              scripts.map((s) => {
                const selected = s.id === activeScript?.id;
                return (
                  <div
                    key={s.id}
                    className={cn(
                      'group flex items-center gap-1 rounded-[5px] pr-1 transition-colors',
                      selected ? 'bg-white/[0.08]' : 'hover:bg-hover/75',
                    )}
                  >
                    <button
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() => { onSelect(s.id); setOpen(false); }}
                      className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-left cursor-pointer"
                    >
                      <Check className={cn('h-3 w-3 shrink-0', selected ? 'text-ink' : 'opacity-0')} />
                      <span className={cn('truncate text-[11px]', selected ? 'font-medium text-ink' : 'text-ink-secondary group-hover:text-ink')}>
                        {s.name}
                      </span>
                      <span className="ml-auto shrink-0 rounded-[3px] border border-line-muted bg-surface-deep px-1 py-px text-[8.5px] uppercase tracking-[0.04em] text-ink-muted">
                        {s.builtin ? 'Built-in' : 'Custom'}
                      </span>
                    </button>
                    <button
                      type="button"
                      title={`Edit ${s.name}`}
                      onClick={() => { setOpen(false); onEdit(s.id); }}
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[4px] text-ink-muted opacity-0 transition-opacity hover:bg-elevated hover:text-ink group-hover:opacity-100 cursor-pointer"
                    >
                      <Code2 className="h-3 w-3" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
