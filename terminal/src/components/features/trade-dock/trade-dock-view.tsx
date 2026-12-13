import { ArrowRight, PanelRightClose, Sparkles } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { AgentDockView } from '@/components/features/agent/agent-dock-view';
import { SegmentedTabs } from '@/components/ui/segmented-tabs';
import { useDrawingStore } from '@/stores/drawing-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { MiniWatchlistCard } from './mini-watchlist-card';
import { OrderTicketCard } from './order-ticket-card';
import { ReplaySimBanner } from './replay-sim-banner';
import { TradeChecklistCard } from './trade-checklist-card';
import { TradeGuardsCard } from './trade-guards-card';
import type { SegmentedTabItem } from '@/components/ui/segmented-tabs';
import type { RightDockTab } from '@/lib/market/market.types';

const DOCK_TABS: SegmentedTabItem<RightDockTab>[] = [
  { id: 'trade', label: 'Trade' },
  { id: 'watchlist', label: 'Watchlist' },
  { id: 'agent', label: 'Agent', dot: true },
];

const PANEL_FADE = { duration: 0.14, ease: [0.22, 1, 0.36, 1] as const };

export function TradeDockView() {
  const tab = useWorkspaceStore((s) => s.rightDockTab);
  const setTab = useWorkspaceStore((s) => s.setRightDockTab);
  const toggleRightDock = useWorkspaceStore((s) => s.toggleRightDock);
  const pinnedCount = useDrawingStore((s) => s.drawings.filter((d) => d.pinnedToAgent).length);

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-surface">
      <div className="flex shrink-0 items-center gap-1 border-b border-line px-2">
        <SegmentedTabs
          items={DOCK_TABS}
          value={tab}
          onChange={setTab}
          layoutGroup="right-dock"
          variant="underline"
          className="flex-1"
          itemClassName="flex-1"
        />
        <button
          type="button"
          onClick={toggleRightDock}
          title="Hide sidebar (Ctrl+B)"
          aria-label="Hide sidebar"
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[3px] text-ink-muted transition-colors hover:bg-hover hover:text-ink cursor-pointer"
        >
          <PanelRightClose className="h-3.5 w-3.5" />
        </button>
      </div>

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

      {tab !== 'agent' && (
        <button
          type="button"
          onClick={() => setTab('agent')}
          className="flex h-[34px] w-full shrink-0 items-center justify-between border-t border-line bg-surface-deep px-3 text-[10.5px] text-ink-secondary transition-colors hover:bg-hover hover:text-ink cursor-pointer"
        >
          <span className="flex items-center gap-1.5">
            <Sparkles className="h-3 w-3 text-accent-bright" />
            <span>Agent Context Ready · {pinnedCount} pinned</span>
          </span>
          <span className="flex items-center gap-0.5 text-accent-bright">
            Open <ArrowRight className="h-3 w-3" />
          </span>
        </button>
      )}
    </div>
  );
}
