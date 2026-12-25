import { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { cn } from '@/lib/utils';
import { useChatStore } from '@/stores/chat-state';
import { AgentChatView } from './agent-chat-view';
import { AgentStructurePanel } from './agent-structure-panel';
import { ChatHistoryMenu } from './chat-history-menu';

const SUBTAB_EASE = { duration: 0.14, ease: [0.22, 1, 0.36, 1] as const };
const LINE_SPRING = { type: 'spring' as const, stiffness: 520, damping: 38, mass: 0.6 };

type AgentDockTab = 'chat' | 'structure';

export function AgentDockView() {
  const reducedMotion = useReducedMotion();
  const [tab, setTab] = useState<AgentDockTab>('chat');
  const threads = useChatStore((s) => s.threads);
  const activeThreadId = useChatStore((s) => s.activeThreadId);
  const streaming = useChatStore((s) => s.streaming);
  const selectThread = useChatStore((s) => s.selectThread);
  const deleteThread = useChatStore((s) => s.deleteThread);
  const startNewChat = useChatStore((s) => s.startNewChat);

  return (
    <div className="flex h-full flex-col overflow-hidden bg-surface">
      <div className="flex h-[38px] shrink-0 items-center justify-between gap-2 border-b border-line px-4">
        <div role="tablist" aria-label="Agent workspace" className="flex h-full items-stretch gap-5">
          {([
            { id: 'chat', label: 'AI Chat' },
            { id: 'structure', label: 'Structure' },
          ] as const).map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(item.id)}
                className={cn(
                  'relative flex items-center text-[12px] tracking-[-0.01em] transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-line-focus cursor-pointer',
                  active ? 'font-semibold text-accent-bright' : 'font-medium text-ink-muted hover:text-ink',
                )}
              >
                <span>{item.label}</span>
                {active && (
                  <motion.span
                    layoutId={reducedMotion ? undefined : 'agent-dock-subtab'}
                    transition={reducedMotion ? { duration: 0 } : LINE_SPRING}
                    className="pointer-events-none absolute inset-x-0 -bottom-px h-[2px] rounded-full bg-accent"
                  />
                )}
              </button>
            );
          })}
        </div>

        {tab === 'chat' && (
          <ChatHistoryMenu
            threads={threads}
            activeThreadId={activeThreadId}
            disabled={streaming}
            placement="down"
            align="right"
            compactLabel
            onSelect={selectThread}
            onDelete={deleteThread}
            onNewChat={startNewChat}
          />
        )}
      </div>

      <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
        <AnimatePresence mode="wait" initial={false}>
          {tab === 'chat' ? (
            <motion.div
              key="chat"
              initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -3 }}
              transition={SUBTAB_EASE}
              className="flex min-h-0 flex-1 flex-col overflow-hidden"
            >
              <AgentChatView />
            </motion.div>
          ) : (
            <motion.div
              key="structure"
              initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -3 }}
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
