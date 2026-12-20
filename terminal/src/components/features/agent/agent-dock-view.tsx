import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { cn } from '@/lib/utils';
import { useChatStore } from '@/stores/chat-state';
import { AgentChatView } from './agent-chat-view';
import { AgentStructurePanel } from './agent-structure-panel';
import { ChatHistoryMenu } from './chat-history-menu';

const SUBTAB_EASE = { duration: 0.14, ease: [0.22, 1, 0.36, 1] as const };
const PILL_SPRING = { type: 'spring' as const, stiffness: 520, damping: 38, mass: 0.6 };

type AgentDockTab = 'chat' | 'structure';

export function AgentDockView() {
  const [tab, setTab] = useState<AgentDockTab>('chat');
  const threads = useChatStore((s) => s.threads);
  const activeThreadId = useChatStore((s) => s.activeThreadId);
  const streaming = useChatStore((s) => s.streaming);
  const selectThread = useChatStore((s) => s.selectThread);
  const deleteThread = useChatStore((s) => s.deleteThread);
  const startNewChat = useChatStore((s) => s.startNewChat);

  return (
    <div className="flex h-full flex-col overflow-hidden bg-surface">
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-line px-2.5 py-2">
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
