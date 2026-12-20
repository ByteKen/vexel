import { useEffect, useRef, useState } from 'react';
import {
  Check, ChevronDown, Copy, Download, MoreHorizontal, Plus, Trash2, Upload,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { SavedScript } from '@/lib/script/script.types';
import type { ScriptDiagnostic } from '@/stores/script-state';

function usePopoverDismiss(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', onDown, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);
  return ref;
}

interface ScriptSwitcherMenuProps {
  scripts: readonly SavedScript[];
  activeId: string;
  activeName: string;
  diagnostics: Record<string, ScriptDiagnostic>;
  onSelect: (id: string) => void;
  onCreateBlank: () => void;
}

/** Unified toolbar dropdown trigger for switching between saved scripts. */
export function ScriptSwitcherMenu({
  scripts, activeId, activeName, diagnostics, onSelect, onCreateBlank,
}: ScriptSwitcherMenuProps) {
  const [open, setOpen] = useState(false);
  const ref = usePopoverDismiss(open, () => setOpen(false));
  const userScripts = scripts.filter((s) => !s.builtin);

  return (
    <div ref={ref} className="relative min-w-0 shrink">
      <button
        type="button"
        title="Switch saved script"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          'flex h-[22px] max-w-[230px] items-center gap-1.5 rounded-[4px] border px-2 text-[11px] font-medium text-ink transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-white/30 cursor-pointer',
          open
            ? 'border-line-focus bg-white/10 text-ink'
            : 'border-transparent hover:border-line hover:bg-hover/80',
        )}
      >
        <span className="truncate">{activeName}</span>
        <ChevronDown className={cn('h-3 w-3 shrink-0 text-ink-muted transition-transform', open && 'rotate-180')} />
      </button>

      {open && (
        <div className="absolute left-0 top-[27px] z-40 w-[252px] overflow-hidden rounded-[6px] border border-line-focus bg-elevated shadow-[0_12px_28px_rgba(0,0,0,0.85)]">
          <div className="max-h-[196px] overflow-y-auto p-1 space-y-0.5">
            {userScripts.length === 0 ? (
              <div className="px-2 py-2.5 text-center text-[10.5px] text-ink-muted">No custom scripts yet</div>
            ) : (
              userScripts.map((scr) => {
                const diag = diagnostics[scr.id];
                const isCur = scr.id === activeId;
                return (
                  <button
                    key={scr.id}
                    type="button"
                    onClick={() => { onSelect(scr.id); setOpen(false); }}
                    className={cn(
                      'flex w-full items-center justify-between gap-2 rounded-[3px] px-2 py-1.5 text-left text-[11px] transition-colors cursor-pointer',
                      isCur ? 'bg-hover text-ink' : 'text-ink-secondary hover:bg-hover/60 hover:text-ink',
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className={cn('h-1.5 w-1.5 shrink-0 rounded-full', scr.enabled ? 'bg-accent-bright' : 'bg-zinc-700')} />
                      <span className="truncate font-medium">{scr.name}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1">
                      {diag?.isStrategy && (
                        <span className="rounded-[2px] border border-amber-500/40 bg-amber-500/12 px-1 font-num text-[8px] font-semibold text-amber-300">SIM</span>
                      )}
                      <span className="font-num text-[8.5px] uppercase text-ink-muted">{scr.overlay ? 'OV' : 'PN'}</span>
                      {isCur && <Check className="h-2.5 w-2.5 text-ink" />}
                    </span>
                  </button>
                );
              })
            )}
          </div>
          <button
            type="button"
            onClick={() => { onCreateBlank(); setOpen(false); }}
            className="flex w-full items-center gap-1.5 border-t border-line bg-black/45 px-2.5 py-1.5 text-[10.5px] font-medium text-ink-secondary hover:bg-hover hover:text-ink cursor-pointer"
          >
            <Plus className="h-3 w-3" />
            <span>New blank script</span>
          </button>
        </div>
      )}
    </div>
  );
}

interface ScriptOverflowMenuProps {
  active: SavedScript;
  onImport: (name: string, code: string) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
}

/** Compact overflow menu housing Import, Export (.pine), Duplicate, and Delete actions. */
export function ScriptOverflowMenu({
  active, onImport, onDuplicate, onDelete,
}: ScriptOverflowMenuProps) {
  const [open, setOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const ref = usePopoverDismiss(open, () => setOpen(false));

  const exportScript = () => {
    const safe = active.name.toLowerCase().replace(/[^a-z0-9-_]+/g, '-').replace(/^-|-$/g, '') || 'script';
    const blob = new Blob([active.code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safe}.pine`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setOpen(false);
  };

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    void file.text().then((text) => onImport(file.name, text));
    setOpen(false);
  };

  return (
    <div ref={ref} className="relative shrink-0">
      <input ref={fileRef} type="file" accept=".pine,.txt,.vs" onChange={handleFile} className="hidden" />
      <button
        type="button"
        title="Script actions (import, export, duplicate, delete)"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          'flex h-[21px] w-[21px] items-center justify-center rounded-[3px] border cursor-pointer',
          open ? 'border-line-focus bg-white/10 text-ink' : 'border-line text-ink-secondary hover:text-ink',
        )}
      >
        <MoreHorizontal className="h-3 w-3" />
      </button>

      {open && (
        <div className="absolute right-0 top-[26px] z-40 w-[164px] overflow-hidden rounded-[5px] border border-line-focus bg-elevated p-1 text-[11px] shadow-[0_12px_28px_rgba(0,0,0,0.85)]">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="flex w-full items-center gap-2 rounded-[3px] px-2 py-1.5 text-left text-ink-secondary hover:bg-hover hover:text-ink cursor-pointer"
          >
            <Upload className="h-3 w-3" />
            <span>Import .pine…</span>
          </button>
          <button
            type="button"
            onClick={exportScript}
            className="flex w-full items-center gap-2 rounded-[3px] px-2 py-1.5 text-left text-ink-secondary hover:bg-hover hover:text-ink cursor-pointer"
          >
            <Download className="h-3 w-3" />
            <span>Export .pine</span>
          </button>
          <button
            type="button"
            onClick={() => { onDuplicate(active.id); setOpen(false); }}
            className="flex w-full items-center gap-2 rounded-[3px] px-2 py-1.5 text-left text-ink-secondary hover:bg-hover hover:text-ink cursor-pointer"
          >
            <Copy className="h-3 w-3" />
            <span>Duplicate</span>
          </button>
          {!active.builtin && (
            <>
              <div className="my-1 h-px bg-line" />
              <button
                type="button"
                onClick={() => { onDelete(active.id); setOpen(false); }}
                className="flex w-full items-center gap-2 rounded-[3px] px-2 py-1.5 text-left text-ink-secondary hover:bg-bear/15 hover:text-bear-bright cursor-pointer"
              >
                <Trash2 className="h-3 w-3" />
                <span>Delete script</span>
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
