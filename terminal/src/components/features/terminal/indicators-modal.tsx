import { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, BookOpen, Code2, Plus, Search, Star, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { SCRIPT_TEMPLATES } from '@/lib/script/script-templates';
import { cn } from '@/lib/utils';
import { useIndicatorSettingsStore } from '@/stores/indicator-settings-state';
import { useScriptStore } from '@/stores/script-state';
import { useSessionOverlayStore } from '@/stores/session-overlay-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { IndicatorsModalContent } from './indicators-modal-content';
import type { BuiltinIndicatorItem, IndicatorLibraryTab } from './indicators-modal-rows';

const BUILTIN_SUMMARY = new Map(SCRIPT_TEMPLATES.map((t) => [`builtin:${t.id}`, t.summary]));

const TABS: Array<{ id: IndicatorLibraryTab; label: string; subtitle: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'my-scripts', label: 'My Scripts', subtitle: 'Your custom and imported Pine Script v5 indicators & strategies.', icon: Code2 },
  { id: 'favorites', label: 'Favorites', subtitle: 'Quick access to indicators and scripts you starred.', icon: Star },
  { id: 'library', label: 'Library', subtitle: 'Built-in core indicators and ready-to-use Pine Script templates.', icon: BookOpen },
];

function openScriptModal(scriptId?: string): void {
  if (scriptId) useScriptStore.getState().selectScript(scriptId);
  useWorkspaceStore.getState().setScriptModalOpen(true);
}

/** Centered Indicators & Scripts modal separated into My Scripts, Favorites, and built-in Library tabs. */
export function IndicatorsModal() {
  const reducedMotion = useReducedMotion();
  const open = useIndicatorSettingsStore((s) => s.libraryModalOpen);
  const setOpen = useIndicatorSettingsStore((s) => s.setLibraryModalOpen);
  const favorites = useIndicatorSettingsStore((s) => s.favorites);
  const toggleFavorite = useIndicatorSettingsStore((s) => s.toggleFavorite);
  const emaLength = useIndicatorSettingsStore((s) => s.ema.length);
  const openIndicatorSettings = useIndicatorSettingsStore((s) => s.openSettings);

  const showEma = useWorkspaceStore((s) => s.showEma);
  const showVwap = useWorkspaceStore((s) => s.showVwap);
  const showVolume = useWorkspaceStore((s) => s.showVolume);
  const toggleEma = useWorkspaceStore((s) => s.toggleEma);
  const toggleVwap = useWorkspaceStore((s) => s.toggleVwap);
  const toggleVolume = useWorkspaceStore((s) => s.toggleVolume);
  const showSessions = useSessionOverlayStore((s) => s.config.enabled);
  const toggleSessions = useSessionOverlayStore((s) => s.toggleEnabled);

  const scripts = useScriptStore((s) => s.scripts);
  const diagnostics = useScriptStore((s) => s.diagnostics);
  const toggleScriptEnabled = useScriptStore((s) => s.toggleScriptEnabled);
  const createBlankScript = useScriptStore((s) => s.createBlankScript);
  const renameScript = useScriptStore((s) => s.renameScript);
  const deleteScript = useScriptStore((s) => s.deleteScript);

  const [tab, setTab] = useState<IndicatorLibraryTab>('library');
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    requestAnimationFrame(() => inputRef.current?.focus());
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); setOpen(false); }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, setOpen]);

  const favSet = useMemo(() => new Set(favorites), [favorites]);
  const coreBuiltins: BuiltinIndicatorItem[] = useMemo(() => [
    { id: 'ema', favId: 'core:ema', label: `EMA ${emaLength}`, hint: 'Exponential moving average', badge: 'Overlay', active: showEma, tone: 'accent', toggle: toggleEma },
    { id: 'vwap', favId: 'core:vwap', label: 'VWAP', hint: 'Session / weekly volume-weighted average price', badge: 'Overlay', active: showVwap, tone: 'ice', toggle: toggleVwap },
    { id: 'sessions', favId: 'core:sessions', label: 'Sessions & Key Levels', hint: 'Asia / London / NY killzones + PDH/PDL, PWH/PWL, Daily & Weekly Open', badge: 'Overlay', active: showSessions, tone: 'ice', toggle: toggleSessions },
    { id: 'vol', favId: 'core:vol', label: 'Volume', hint: 'MT5 tick volume histogram sub-pane', badge: 'Pane', active: showVolume, tone: 'accent', toggle: toggleVolume },
  ], [emaLength, showEma, showVwap, showSessions, showVolume, toggleEma, toggleVwap, toggleSessions, toggleVolume]);

  const q = query.trim().toLowerCase();
  const filteredCore = useMemo(() => (q ? coreBuiltins.filter((b) => `${b.label} ${b.hint} ${b.badge}`.toLowerCase().includes(q)) : coreBuiltins), [coreBuiltins, q]);
  const filteredLibraryScripts = useMemo(() => scripts.filter((s) => s.builtin && (!q || `${s.name} ${BUILTIN_SUMMARY.get(s.id) ?? ''} ${s.overlay ? 'overlay' : 'pane'}`.toLowerCase().includes(q))), [scripts, q]);
  const filteredMyScripts = useMemo(() => scripts.filter((s) => !s.builtin && (!q || `${s.name} ${s.overlay ? 'overlay' : 'pane'}`.toLowerCase().includes(q))), [scripts, q]);
  const favCore = useMemo(() => filteredCore.filter((b) => favSet.has(b.favId)), [filteredCore, favSet]);
  const favScripts = useMemo(() => [...filteredMyScripts, ...filteredLibraryScripts].filter((s) => favSet.has(s.id)), [filteredMyScripts, filteredLibraryScripts, favSet]);

  const counts: Record<IndicatorLibraryTab, number> = {
    'my-scripts': filteredMyScripts.length,
    favorites: favCore.length + favScripts.length,
    library: filteredCore.length + filteredLibraryScripts.length,
  };
  const activeCount = (showEma ? 1 : 0) + (showVwap ? 1 : 0) + (showSessions ? 1 : 0) + (showVolume ? 1 : 0) + scripts.filter((s) => s.enabled).length;
  const activeMeta = TABS.find((t) => t.id === tab) ?? TABS[2];
  const otherMatchTab = q ? TABS.find((t) => t.id !== tab && counts[t.id] > 0) : undefined;

  const hideAll = () => {
    if (showEma) toggleEma();
    if (showVwap) toggleVwap();
    if (showSessions) toggleSessions();
    if (showVolume) toggleVolume();
    for (const s of scripts) if (s.enabled) toggleScriptEnabled(s.id);
  };
  const handleNewScript = () => { createBlankScript(); openScriptModal(); setOpen(false); };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reducedMotion ? 0 : 0.14 }}
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/58 p-4 backdrop-blur-[2px]"
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="indicators-modal-title"
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.985, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.985, y: 6 }}
            transition={{ duration: reducedMotion ? 0 : 0.15, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="flex h-[min(580px,84vh)] w-full max-w-[740px] flex-col overflow-hidden rounded-[8px] border border-line bg-surface shadow-[0_28px_72px_rgba(0,0,0,0.92)]"
          >
            <div className="flex h-[44px] shrink-0 items-center justify-between border-b border-line bg-surface-deep px-4">
              <div className="flex items-center gap-2">
                <Activity className="h-3.5 w-3.5 text-ink" />
                <span id="indicators-modal-title" className="text-[12.5px] font-semibold tracking-tight text-ink">Indicators & Scripts</span>
                {activeCount > 0 && (
                  <span className="rounded-[3px] border border-accent/35 bg-accent/14 px-1.5 py-0.5 font-num text-[9.5px] font-medium text-accent-bright">{activeCount} active</span>
                )}
              </div>
              <div className="flex items-center gap-2">
                {activeCount > 0 && (
                  <button type="button" onClick={hideAll} className="rounded-[4px] px-2 py-1 text-[10.5px] text-ink-muted transition-colors hover:bg-hover hover:text-ink cursor-pointer">
                    Hide all
                  </button>
                )}
                <kbd className="hidden sm:inline rounded-[3px] border border-line bg-elevated px-1.5 py-0.5 font-num text-[9.5px] text-ink-muted">Esc</kbd>
                <button type="button" aria-label="Close indicators modal" onClick={() => setOpen(false)} className="flex h-7 w-7 items-center justify-center rounded-[5px] text-ink-secondary transition-colors hover:bg-hover hover:text-ink cursor-pointer">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2 border-b border-line bg-surface-deep/60 px-4 py-2.5">
              <Search className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
              <input
                ref={inputRef} type="text" value={query} onChange={(e) => setQuery(e.target.value)}
                placeholder="Search indicators, templates, and custom scripts…" aria-label="Search indicators and scripts"
                className="w-full min-w-0 bg-transparent text-[12px] text-ink placeholder:text-ink-muted outline-none"
              />
              {query && (
                <button type="button" onClick={() => setQuery('')} aria-label="Clear search" className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[3px] text-ink-muted hover:bg-hover hover:text-ink cursor-pointer">
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>

            <div className="flex min-h-0 flex-1 flex-col sm:flex-row overflow-hidden">
              <aside className="flex shrink-0 flex-row sm:w-[176px] sm:flex-col border-b sm:border-b-0 sm:border-r border-line bg-surface-deep/50 p-2">
                <nav aria-label="Indicator categories" className="flex w-full flex-row sm:flex-col gap-1 overflow-x-auto">
                  {TABS.map((t) => {
                    const isActive = t.id === tab;
                    const Icon = t.icon;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        aria-current={isActive ? 'page' : undefined}
                        onClick={() => setTab(t.id)}
                        className={cn(
                          'flex min-h-[32px] items-center justify-between gap-2 rounded-[5px] border px-2.5 py-1.5 text-left text-[11.5px] whitespace-nowrap transition-colors cursor-pointer',
                          isActive
                            ? 'border-white/15 bg-white/[0.11] font-medium text-ink'
                            : 'border-transparent text-ink-secondary hover:bg-hover/70 hover:text-ink',
                        )}
                      >
                        <span className="flex items-center gap-2">
                          <Icon className={cn('h-3.5 w-3.5 shrink-0', isActive ? (t.id === 'favorites' ? 'text-amber-400' : 'text-ink') : 'text-ink-muted')} />
                          <span>{t.label}</span>
                        </span>
                        <span className="font-num text-[10px] text-ink-muted">{counts[t.id]}</span>
                      </button>
                    );
                  })}
                </nav>
              </aside>

              <IndicatorsModalContent
                tab={tab}
                query={query.trim()}
                title={activeMeta.label}
                subtitle={activeMeta.subtitle}
                coreBuiltins={filteredCore}
                libraryScripts={filteredLibraryScripts}
                myScripts={filteredMyScripts}
                favCore={favCore}
                favScripts={favScripts}
                favSet={favSet}
                summaries={BUILTIN_SUMMARY}
                diagnostics={diagnostics}
                jumpTab={otherMatchTab}
                jumpCount={otherMatchTab ? counts[otherMatchTab.id] : 0}
                onJumpTab={setTab}
                onToggleFavorite={toggleFavorite}
                onToggleScript={toggleScriptEnabled}
                onConfigureBuiltin={(id) => { openIndicatorSettings({ kind: id === 'vol' ? 'volume' : id }); setOpen(false); }}
                onConfigureScript={(id) => { openIndicatorSettings({ kind: 'script', scriptId: id }); setOpen(false); }}
                onEditScript={(id) => { openScriptModal(id); setOpen(false); }}
                onRenameScript={renameScript}
                onDeleteScript={deleteScript}
                onNewScript={handleNewScript}
              />
            </div>

            <div className="flex shrink-0 items-center justify-between border-t border-line bg-surface-deep px-4 py-2.5 text-[11px]">
              <div className="flex items-center gap-3">
                <button type="button" onClick={handleNewScript} className="inline-flex items-center gap-1.5 font-medium text-ink-secondary transition-colors hover:text-ink cursor-pointer">
                  <Plus className="h-3.5 w-3.5" />
                  <span>New Script</span>
                </button>
                <button type="button" onClick={() => { openScriptModal(); setOpen(false); }} className="inline-flex items-center gap-1.5 text-ink-muted transition-colors hover:text-ink cursor-pointer">
                  <Code2 className="h-3.5 w-3.5" />
                  <span>Open Editor</span>
                </button>
              </div>
              <button type="button" onClick={() => setOpen(false)} className="rounded-[5px] border border-line-focus bg-elevated px-3 py-1 text-[11px] font-medium text-ink transition-colors hover:bg-hover cursor-pointer">
                Done
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
