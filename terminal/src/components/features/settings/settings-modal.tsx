import { useEffect, useRef } from 'react';
import { Info, Keyboard, Palette, Settings, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { StatusDot } from '@/components/ui/status-dot';
import { cn } from '@/lib/utils';
import { useAgentStore } from '@/stores/agent-state';
import { useChatStore } from '@/stores/chat-state';
import { useUpdateStore } from '@/stores/update-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { AboutTabView } from './about-tab-view';
import { AiAgentTabView } from './ai-agent-tab-view';
import { AppearanceTabView } from './appearance-tab-view';
import { SettingsConfirmDialog, SettingsUnsavedBar } from './settings-confirm-dialog';
import { SETTINGS_FOCUS_RING } from './settings-primitives';
import { ShortcutsTabView } from './shortcuts-tab-view';
import { useSettingsSession } from './use-settings-session';
import { WorkspaceTabView } from './workspace-tab-view';
import type { SettingsModalTab } from '@/lib/market/market.types';

type NavTabId = Exclude<SettingsModalTab, 'mcp'>;

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const TABS: {
  id: NavTabId;
  label: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'appearance', label: 'Appearance', subtitle: 'Customize candles, canvas background, grid, crosshair, status line, and timezone live.', icon: Palette },
  { id: 'workspace', label: 'Workspace', subtitle: 'Chart navigation, interface scale, and desktop shell preferences.', icon: SlidersHorizontal },
  { id: 'ai', label: 'AI & Agent', subtitle: 'Configure in-app AI chat providers (OS Keychain / local Ollama), offline voice, and external MCP clients.', icon: Sparkles },
  { id: 'shortcuts', label: 'Shortcuts', subtitle: 'Keyboard shortcuts and chart price-axis gestures.', icon: Keyboard },
  { id: 'about', label: 'About', subtitle: 'Application version, runtime info, and software updates.', icon: Info },
];

export function SettingsModal() {
  const reducedMotion = useReducedMotion();
  const open = useWorkspaceStore((s) => s.settingsModalOpen);
  const activeTab = useWorkspaceStore((s) => s.settingsModalTab);
  const openSettingsModal = useWorkspaceStore((s) => s.openSettingsModal);
  const closeSettingsModal = useWorkspaceStore((s) => s.closeSettingsModal);
  const mcpListening = useAgentStore((s) => s.telemetry.mcpListening);
  const aiReady = useChatStore((s) => {
    const p = s.presets.find((x) => x.id === s.config.provider);
    return !p?.requiresKey || Boolean(s.keyStatuses.find((k) => k.provider === s.config.provider)?.configured);
  });
  const hasUpdate = useUpdateStore((s) => s.outcome?.status === 'update-available');

  const dialogRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const session = useSettingsSession(open, closeSettingsModal);
  const { confirmOpen, setConfirmOpen, requestClose } = session;

  useEffect(() => {
    if (!open) return;
    const onCloseShortcut = (e: KeyboardEvent) => {
      const isCloseKey = e.key === 'Escape' || ((e.metaKey || e.ctrlKey) && e.key === ',');
      if (!isCloseKey) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (confirmOpen) setConfirmOpen(false);
      else requestClose();
    };
    window.addEventListener('keydown', onCloseShortcut, true);
    return () => window.removeEventListener('keydown', onCloseShortcut, true);
  }, [open, confirmOpen, requestClose, setConfirmOpen]);

  useEffect(() => {
    if (!open) return;
    openerRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const rafId = requestAnimationFrame(() => {
      const activeBtn = dialogRef.current?.querySelector<HTMLElement>('nav button[aria-current="page"]');
      (activeBtn ?? dialogRef.current)?.focus();
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || !dialogRef.current) return;
      const focusables = Array.from(dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey) {
        if (document.activeElement === first || !dialogRef.current.contains(document.activeElement)) {
          e.preventDefault();
          last.focus();
        }
      } else if (document.activeElement === last || !dialogRef.current.contains(document.activeElement)) {
        e.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
      openerRef.current?.focus();
    };
  }, [open]);

  const activeNavId: NavTabId = activeTab === 'mcp' ? 'ai' : activeTab;
  const activeMeta = TABS.find((t) => t.id === activeNavId) ?? TABS[0];

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reducedMotion ? 0 : 0.14 }}
          onClick={requestClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
        >
          <motion.div
            ref={dialogRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby="settings-modal-title"
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.985, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.985, y: 6 }}
            transition={{ duration: reducedMotion ? 0 : 0.15, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="relative flex h-[min(600px,86vh)] w-full max-w-[780px] flex-col overflow-hidden rounded-[8px] border border-line bg-surface shadow-[0_28px_72px_rgba(0,0,0,0.92)] outline-none"
          >
            {/* Header */}
            <div className="flex h-[44px] shrink-0 items-center justify-between border-b border-line bg-surface-deep px-4">
              <div className="flex items-center gap-2">
                <Settings className="h-3.5 w-3.5 text-ink" />
                <span id="settings-modal-title" className="text-[12.5px] font-semibold tracking-tight text-ink">
                  Settings
                </span>
                <span className="hidden sm:inline text-[11px] text-ink-muted">· {activeMeta.label}</span>
              </div>
              <div className="flex items-center gap-2">
                <kbd className="hidden sm:inline rounded-[3px] border border-line bg-elevated px-1.5 py-0.5 font-num text-[10px] text-ink-muted">
                  Ctrl+,
                </kbd>
                <button
                  type="button"
                  aria-label="Close settings"
                  title="Close settings (Esc)"
                  onClick={requestClose}
                  className={cn(
                    'flex h-7 w-7 items-center justify-center rounded-[5px] text-ink-secondary transition-colors hover:bg-hover hover:text-ink cursor-pointer',
                    SETTINGS_FOCUS_RING,
                  )}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="flex min-h-0 flex-1 flex-col sm:flex-row overflow-hidden">
              {/* Left Nav */}
              <aside className="flex shrink-0 flex-row sm:w-[178px] sm:flex-col border-b sm:border-b-0 sm:border-r border-line bg-surface-deep/60 p-2">
                <nav aria-label="Settings sections" className="flex w-full flex-row sm:flex-col gap-1 overflow-x-auto">
                  {TABS.map((item) => {
                    const isActive = item.id === activeNavId;
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        aria-current={isActive ? 'page' : undefined}
                        onClick={() => openSettingsModal(item.id)}
                        className={cn(
                          'flex min-h-[30px] items-center justify-between gap-2 rounded-[5px] border px-2.5 py-1.5 text-left text-[11.5px] whitespace-nowrap transition-colors cursor-pointer',
                          SETTINGS_FOCUS_RING,
                          isActive
                            ? 'border-white/15 bg-white/[0.11] font-medium text-ink'
                            : 'border-transparent text-ink-secondary hover:bg-hover/70 hover:text-ink',
                        )}
                      >
                        <span className="flex items-center gap-2">
                          <Icon className={cn('h-3.5 w-3.5 shrink-0', isActive ? 'text-ink' : 'text-ink-muted')} />
                          <span>{item.label}</span>
                        </span>
                        {item.id === 'ai' && <StatusDot tone={aiReady || mcpListening ? 'bull' : 'muted'} />}
                        {item.id === 'about' && hasUpdate && <StatusDot tone="bull" />}
                      </button>
                    );
                  })}
                </nav>
              </aside>

              {/* Tab Content */}
              <main className="min-w-0 flex-1 overflow-y-auto p-4">
                <div className="mb-3.5">
                  <h2 className="text-[14px] font-semibold tracking-tight text-ink">{activeMeta.label}</h2>
                  <p className="mt-0.5 text-[11.5px] text-ink-muted">{activeMeta.subtitle}</p>
                </div>

                {activeTab === 'appearance' && <AppearanceTabView />}
                {activeTab === 'workspace' && (
                  <WorkspaceTabView
                    onClose={requestClose}
                    shellRevision={session.shellRevision}
                    onShellPrefChange={session.handleShellPrefChange}
                  />
                )}
                {(activeTab === 'ai' || activeTab === 'mcp') && (
                  <AiAgentTabView
                    subTab={activeTab}
                    aiReady={aiReady}
                    mcpListening={mcpListening}
                    onChangeSubTab={(next) => openSettingsModal(next)}
                  />
                )}
                {activeTab === 'shortcuts' && <ShortcutsTabView />}
                {activeTab === 'about' && <AboutTabView />}
              </main>
            </div>

            <SettingsUnsavedBar
              isDirty={session.isDirty}
              savedNotice={session.savedNotice}
              changedSections={session.changedSections}
              onDiscard={() => void session.handleDiscard(false)}
              onSave={() => session.handleSave(false)}
            />

            <SettingsConfirmDialog
              open={confirmOpen}
              changedSections={session.changedSections}
              onDiscard={() => void session.handleDiscard(true)}
              onCancel={() => setConfirmOpen(false)}
              onSave={() => session.handleSave(true)}
            />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
