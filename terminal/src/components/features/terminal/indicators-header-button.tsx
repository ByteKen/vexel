import { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, ChevronDown, Code2, Plus, Search, X } from 'lucide-react';
import { SCRIPT_TEMPLATES } from '@/lib/script/script-templates';
import { cn } from '@/lib/utils';
import { useIndicatorSettingsStore } from '@/stores/indicator-settings-state';
import { useScriptStore } from '@/stores/script-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { IndicatorsPopoverList } from './indicators-popover-list';
import type { BuiltinIndicatorItem } from './indicators-popover-list';

const MIN_SCRIPT_BLOTTER_HEIGHT = 268;
const BUILTIN_SUMMARY = new Map(SCRIPT_TEMPLATES.map((t) => [`builtin:${t.id}`, t.summary]));

function openScriptTab(scriptId?: string): void {
  if (scriptId) useScriptStore.getState().selectScript(scriptId);
  const ws = useWorkspaceStore.getState();
  ws.setBlotterTab('script');
  if (ws.blotterHeight < MIN_SCRIPT_BLOTTER_HEIGHT) ws.setBlotterHeight(MIN_SCRIPT_BLOTTER_HEIGHT);
}

/** Compact topbar trigger and live-toggling popover unifying built-in indicators and custom scripts. */
export function IndicatorsHeaderButton() {
  const showEma = useWorkspaceStore((s) => s.showEma);
  const showVwap = useWorkspaceStore((s) => s.showVwap);
  const showVolume = useWorkspaceStore((s) => s.showVolume);
  const toggleEma = useWorkspaceStore((s) => s.toggleEma);
  const toggleVwap = useWorkspaceStore((s) => s.toggleVwap);
  const toggleVolume = useWorkspaceStore((s) => s.toggleVolume);

  const scripts = useScriptStore((s) => s.scripts);
  const diagnostics = useScriptStore((s) => s.diagnostics);
  const toggleScriptEnabled = useScriptStore((s) => s.toggleScriptEnabled);
  const createBlankScript = useScriptStore((s) => s.createBlankScript);
  const deleteScript = useScriptStore((s) => s.deleteScript);
  const emaLength = useIndicatorSettingsStore((s) => s.ema.length);
  const openIndicatorSettings = useIndicatorSettingsStore((s) => s.openSettings);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    requestAnimationFrame(() => inputRef.current?.focus());
    const onDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onDown, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const builtins: BuiltinIndicatorItem[] = useMemo(() => [
    { id: 'ema', label: `EMA ${emaLength}`, hint: 'Exponential moving average', badge: 'Overlay', active: showEma, tone: 'accent', toggle: toggleEma },
    { id: 'vwap', label: 'VWAP', hint: 'Session / weekly weighted avg', badge: 'Overlay', active: showVwap, tone: 'ice', toggle: toggleVwap },
    { id: 'vol', label: 'Volume', hint: 'MT5 tick volume histogram', badge: 'Pane', active: showVolume, tone: 'accent', toggle: toggleVolume },
  ], [emaLength, showEma, showVwap, showVolume, toggleEma, toggleVwap, toggleVolume]);

  const q = query.trim().toLowerCase();
  const filteredBuiltins = useMemo(
    () => (q ? builtins.filter((b) => `${b.label} ${b.hint} ${b.badge}`.toLowerCase().includes(q)) : builtins),
    [builtins, q],
  );
  const filteredBuiltinScripts = useMemo(
    () => scripts.filter((s) => s.builtin && (!q || `${s.name} ${BUILTIN_SUMMARY.get(s.id) ?? ''} ${s.overlay ? 'overlay' : 'pane'}`.toLowerCase().includes(q))),
    [scripts, q],
  );
  const filteredMyScripts = useMemo(
    () => scripts.filter((s) => !s.builtin && (!q || `${s.name} ${s.overlay ? 'overlay' : 'pane'}`.toLowerCase().includes(q))),
    [scripts, q],
  );

  const activeCount = (showEma ? 1 : 0) + (showVwap ? 1 : 0) + (showVolume ? 1 : 0) + scripts.filter((s) => s.enabled).length;

  const hideAll = () => {
    if (showEma) toggleEma();
    if (showVwap) toggleVwap();
    if (showVolume) toggleVolume();
    for (const s of scripts) if (s.enabled) toggleScriptEnabled(s.id);
  };

  return (
    <div ref={wrapRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        title="Indicators & custom scripts"
        className={cn(
          'flex h-[29px] items-center gap-1.5 rounded-[4px] border px-2 text-[11.5px] font-medium whitespace-nowrap transition-colors cursor-pointer',
          open
            ? 'border-line-focus bg-elevated text-ink'
            : 'border-transparent text-ink-secondary hover:border-line hover:bg-elevated hover:text-ink',
        )}
      >
        <Activity className={cn('h-3.5 w-3.5', activeCount > 0 ? 'text-accent-bright' : 'text-ink-muted')} />
        <span className="hidden sm:inline">Indicators</span>
        {activeCount > 0 && (
          <span className="inline-flex h-[16px] min-w-[16px] items-center justify-center rounded-[3px] border border-accent/35 bg-accent/14 px-1 font-num text-[9.5px] font-semibold text-accent-bright">
            {activeCount}
          </span>
        )}
        <ChevronDown className={cn('h-3 w-3 text-ink-muted transition-transform', open && 'rotate-180')} />
      </button>

      {open && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          className="absolute left-0 top-[35px] z-50 w-[312px] overflow-hidden rounded-[6px] border border-line-focus bg-elevated shadow-[0_14px_32px_rgba(0,0,0,0.85)]"
        >
          <div className="flex items-center gap-1.5 border-b border-line bg-surface-deep px-2.5 py-2">
            <Search className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter indicators & scripts…"
              aria-label="Filter indicators and scripts"
              className="w-full min-w-0 bg-transparent text-[11.5px] text-ink placeholder:text-ink-muted outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                title="Clear search"
                className="flex h-4 w-4 shrink-0 items-center justify-center rounded-[2px] text-ink-muted hover:text-ink cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>

          <IndicatorsPopoverList
            query={query.trim()}
            activeCount={activeCount}
            builtins={filteredBuiltins}
            builtinScripts={filteredBuiltinScripts}
            builtinSummaries={BUILTIN_SUMMARY}
            myScripts={filteredMyScripts}
            diagnostics={diagnostics}
            onHideAll={hideAll}
            onConfigureBuiltin={(id) => {
              openIndicatorSettings({ kind: id === 'vol' ? 'volume' : id });
              setOpen(false);
            }}
            onToggleScript={toggleScriptEnabled}
            onConfigureScript={(id) => {
              openIndicatorSettings({ kind: 'script', scriptId: id });
              setOpen(false);
            }}
            onEditScript={(id) => { openScriptTab(id); setOpen(false); }}
            onDeleteScript={deleteScript}
          />

          <div className="flex items-center justify-between border-t border-line bg-black/50 px-2.5 py-2 text-[10.5px]">
            <button
              type="button"
              onClick={() => { createBlankScript(); openScriptTab(); setOpen(false); }}
              className="inline-flex items-center gap-1 font-medium text-ink-secondary transition-colors hover:text-ink cursor-pointer"
            >
              <Plus className="h-3 w-3" />
              <span>New Script</span>
            </button>
            <button
              type="button"
              onClick={() => { openScriptTab(); setOpen(false); }}
              className="inline-flex items-center gap-1 text-ink-muted transition-colors hover:text-ink cursor-pointer"
            >
              <Code2 className="h-3 w-3" />
              <span>Open Editor</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
