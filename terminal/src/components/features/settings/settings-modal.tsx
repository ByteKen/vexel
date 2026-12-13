import { Info, Keyboard, Lock, Palette, Settings, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { StatusDot } from '@/components/ui/status-dot';
import { cn } from '@/lib/utils';
import { useAgentStore } from '@/stores/agent-state';
import { useChatStore } from '@/stores/chat-state';
import { useUpdateStore } from '@/stores/update-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { AboutTabView } from './about-tab-view';
import { AiAgentTabView } from './ai-agent-tab-view';
import { AppearanceTabView } from './appearance-tab-view';
import { ShortcutsTabView } from './shortcuts-tab-view';
import { WorkspaceTabView } from './workspace-tab-view';
import type { SettingsModalTab } from '@/lib/market/market.types';

type NavTabId = Exclude<SettingsModalTab, 'mcp'>;

const TABS: {
  id: NavTabId;
  label: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'appearance', label: 'Appearance', subtitle: 'Customize candles, canvas background, grid, crosshair, status line, and timezone live.', icon: Palette },
  { id: 'workspace', label: 'Workspace', subtitle: 'Chart navigation, interface scale, and desktop shell preferences.', icon: SlidersHorizontal },
  { id: 'ai', label: 'AI & Agent', subtitle: 'Configure in-app AI chat providers (OS Keychain / local Ollama) and external MCP clients.', icon: Sparkles },
  { id: 'shortcuts', label: 'Shortcuts', subtitle: 'Keyboard shortcuts and chart price-axis gestures.', icon: Keyboard },
  { id: 'about', label: 'About', subtitle: 'Application version, runtime info, and software updates.', icon: Info },
];

export function SettingsModal() {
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

  const activeNavId: NavTabId = activeTab === 'mcp' ? 'ai' : activeTab;
  const activeMeta = TABS.find((t) => t.id === activeNavId) ?? TABS[0];

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          onClick={closeSettingsModal}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Workspace Settings"
            initial={{ opacity: 0, scale: 0.98, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: 6 }}
            transition={{ duration: 0.15 }}
            onClick={(e) => e.stopPropagation()}
            className="flex h-[min(580px,84vh)] w-full max-w-[780px] flex-col overflow-hidden rounded-[8px] border border-line-focus bg-surface shadow-[0_28px_72px_rgba(0,0,0,0.92)]"
          >
            {/* Header */}
            <div className="flex h-[44px] shrink-0 items-center justify-between border-b border-line bg-surface-deep px-4">
              <div className="flex items-center gap-2">
                <Settings className="h-3.5 w-3.5 text-ink" />
                <span className="text-[12.5px] font-semibold tracking-tight text-ink">Settings</span>
                <span className="hidden sm:inline text-[11px] text-ink-muted">· {activeMeta.label}</span>
              </div>
              <div className="flex items-center gap-2">
                <kbd className="hidden sm:inline rounded-[3px] border border-line bg-elevated px-1.5 py-0.5 font-num text-[9px] text-ink-muted">
                  Ctrl+,
                </kbd>
                <button
                  type="button"
                  aria-label="Close settings"
                  onClick={closeSettingsModal}
                  className="flex h-6 w-6 items-center justify-center rounded-[4px] text-ink-muted transition-colors hover:bg-hover hover:text-ink cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="flex min-h-0 flex-1 flex-col sm:flex-row overflow-hidden">
              {/* Left Nav */}
              <aside className="flex shrink-0 flex-row sm:w-[178px] sm:flex-col justify-between gap-1 border-b sm:border-b-0 sm:border-r border-line bg-surface-deep/60 p-2">
                <nav aria-label="Settings sections" className="flex flex-row sm:flex-col gap-0.5 overflow-x-auto">
                  {TABS.map((item) => {
                    const isActive = item.id === activeNavId;
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => openSettingsModal(item.id)}
                        className={cn(
                          'relative flex items-center justify-between gap-2 rounded-[4px] px-2.5 py-1.5 text-left text-[11.5px] whitespace-nowrap transition-colors cursor-pointer',
                          isActive ? 'bg-white/10 font-medium text-ink' : 'text-ink-secondary hover:bg-hover/70 hover:text-ink',
                        )}
                      >
                        {isActive && (
                          <span className="hidden sm:block absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-r-full bg-white" />
                        )}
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

                <div className="hidden sm:block rounded-[5px] border border-line bg-surface-deep p-2.5">
                  <div className="flex items-center gap-1.5 text-[9px] font-semibold uppercase tracking-[0.07em] text-ink-secondary">
                    <Lock className="h-3 w-3 text-ink" />
                    Local Rust Engine
                  </div>
                  <p className="mt-1 text-[9.5px] leading-snug text-ink-muted">
                    Zero cloud telemetry · OS credential vault · Read-only MCP.
                  </p>
                </div>
              </aside>

              {/* Tab Content */}
              <main className="min-w-0 flex-1 overflow-y-auto p-4">
                <div className="mb-3">
                  <h2 className="text-[13.5px] font-semibold tracking-tight text-ink">{activeMeta.label}</h2>
                  <p className="mt-0.5 text-[11px] text-ink-muted">{activeMeta.subtitle}</p>
                </div>

                {activeTab === 'appearance' && <AppearanceTabView />}
                {activeTab === 'workspace' && <WorkspaceTabView onClose={closeSettingsModal} />}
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
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
