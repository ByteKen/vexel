import { ArrowUpDown, List } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { AgentDockView } from '@/components/features/agent/agent-dock-view';
import { ObjectTreeDockView } from '@/components/features/object-tree/object-tree-dock-view';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { MiniWatchlistCard } from './mini-watchlist-card';
import { OrderTicketCard } from './order-ticket-card';
import { ReplaySimBanner } from './replay-sim-banner';
import { TradeChecklistCard } from './trade-checklist-card';
import { TradeGuardsCard } from './trade-guards-card';

const PANEL_FADE = { duration: 0.14, ease: [0.22, 1, 0.36, 1] as const };

export function TradeDockView() {
  const tab = useWorkspaceStore((s) => s.rightDockTab);

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-surface">
      {tab !== 'agent' && tab !== 'objects' && (
        <div className="flex h-[38px] shrink-0 items-center justify-between gap-2 border-b border-line px-3">
          <div className="flex items-center gap-2 text-[11.5px] font-semibold tracking-[-0.01em] text-ink">
            {tab === 'trade' ? (
              <ArrowUpDown className="h-3.5 w-3.5 text-ink-secondary" />
            ) : (
              <List className="h-3.5 w-3.5 text-ink-secondary" />
            )}
            <span>{tab === 'trade' ? 'Execution' : 'Watchlist'}</span>
          </div>
        </div>
      )}

      <div className="relative min-h-0 flex-1 overflow-hidden">
        <AnimatePresence mode="wait" initial={false}>
          {tab === 'trade' && (
            <motion.div
              key="trade"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={PANEL_FADE}
              className="flex h-full flex-col overflow-y-auto"
            >
              <ReplaySimBanner />
              <OrderTicketCard />
              <div className="mx-3 h-px shrink-0 bg-line" />
              <TradeGuardsCard />
              <div className="mx-3 h-px shrink-0 bg-line" />
              <TradeChecklistCard />
            </motion.div>
          )}

          {tab === 'watchlist' && (
            <motion.div
              key="watchlist"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={PANEL_FADE}
              className="flex h-full flex-col overflow-y-auto"
            >
              <MiniWatchlistCard expanded />
            </motion.div>
          )}

          {tab === 'objects' && (
            <motion.div
              key="objects"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={PANEL_FADE}
              className="flex h-full flex-col overflow-hidden"
            >
              <ObjectTreeDockView />
            </motion.div>
          )}

          {tab === 'agent' && (
            <motion.div
              key="agent"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={PANEL_FADE}
              className="flex h-full flex-col overflow-hidden"
            >
              <AgentDockView />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
