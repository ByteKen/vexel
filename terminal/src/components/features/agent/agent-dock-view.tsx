import { useState } from 'react';
import { Eye, EyeOff, SlidersHorizontal, Sparkles } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { cn } from '@/lib/utils';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { AgentChatView } from './agent-chat-view';
import { AgentStructurePanel } from './agent-structure-panel';

type AgentDockTab = 'chat' | 'structure';

const SUBTAB_EASE = { duration: 0.14, ease: [0.22, 1, 0.36, 1] as const };
const PILL_SPRING = { type: 'spring' as const, stiffness: 520, damping: 38, mass: 0.6 };

export function AgentDockView() {
  const [tab, setTab] = useState<AgentDockTab>('chat');
  const agentOverlayOn = useWorkspaceStore((s) => s.agentOverlayOn);
  const toggleAgentOverlay = useWorkspaceStore((s) => s.toggleAgentOverlay);
  const openSettingsModal = useWorkspaceStore((s) => s.openSettingsModal);

  return (
    <div className="flex h-full flex-col overflow-hidden bg-surface">
      <div className="flex items-center justify-between gap-1.5 border-b border-line px-2.5 py-2">
        <div className="flex items-center gap-1.5">
          <Sparkles className="h-3.5 w-3.5 text-ink" />
          <div className="flex rounded-[4px] border border-line bg-surface-deep p-0.5 text-[10px]">
            {([
              { id: 'chat', label: 'AI Chat' },
              { id: 'structure', label: 'Structure' },
            ] as const).map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={cn(
                    'relative rounded-[2px] px-2 py-0.5 font-medium transition-colors cursor-pointer',
                    active ? 'font-semibold text-black' : 'text-ink-muted hover:text-ink',
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId="agent-dock-subtab"
                      transition={PILL_SPRING}
                      className="absolute inset-0 rounded-[2px] bg-white"
                    />
                  )}
                  <span className="relative z-10">{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={toggleAgentOverlay}
            aria-pressed={agentOverlayOn}
            title={agentOverlayOn ? 'Hide agent structure overlay on chart' : 'Show agent structure overlay (PDH/PDL, BOS/CHoCH) on chart'}
            className={cn(
              'inline-flex h-6 items-center gap-1 rounded-[3px] border px-1.5 font-num text-[9.5px] transition-colors cursor-pointer',
              agentOverlayOn
                ? 'border-white/70 bg-white font-medium text-black'
                : 'border-line bg-elevated text-ink-muted hover:border-line-focus hover:text-ink',
            )}
          >
            {agentOverlayOn ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
            <span>Overlay</span>
          </button>
          <button
            type="button"
            onClick={() => openSettingsModal(tab === 'chat' ? 'ai' : 'mcp')}
            title={tab === 'chat' ? 'AI Chat & API Key Settings' : 'MCP & Agent Settings'}
            className="flex h-6 w-6 items-center justify-center rounded-[3px] text-ink-muted hover:bg-hover hover:text-ink cursor-pointer"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
        <AnimatePresence mode="wait" initial={false}>
          {tab === 'chat' ? (
            <motion.div
              key="chat"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -3 }}
              transition={SUBTAB_EASE}
              className="flex min-h-0 flex-1 flex-col overflow-hidden"
            >
              <AgentChatView />
            </motion.div>
          ) : (
            <motion.div
              key="structure"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -3 }}
              transition={SUBTAB_EASE}
              className="flex min-h-0 flex-1 flex-col overflow-hidden"
            >
              <AgentStructurePanel />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
