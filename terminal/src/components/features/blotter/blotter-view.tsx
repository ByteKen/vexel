import { useEffect, useRef } from 'react';
import { CalendarDays, ChevronDown, ChevronUp } from 'lucide-react';
import { SegmentedTabs } from '@/components/ui/segmented-tabs';
import { getSymbolSpec } from '@/constants/symbols';
import { isEaVersionOutdated } from '@/lib/history/performance-calendar-utils';
import { tickBus } from '@/lib/market/tick-bus';
import {
  calculatePositionPnl,
  formatMoney,
  formatSignedMoney,
  formatSignedPct,
} from '@/lib/risk/risk-utils';
import { cn } from '@/lib/utils';
import { ScriptEditorView } from '@/components/features/script/script-editor-view';
import { useDrawingStore } from '@/stores/drawing-state';
import { useEconomicCalendarStore } from '@/stores/economic-calendar-state';
import { useScriptStore } from '@/stores/script-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { TradeHistoryTableView, TradeJournalView } from './blotter-history-journal-view';
import {
  BridgeLogListView,
  PendingOrdersTableView,
  PositionsTableView,
} from './blotter-tables-view';
import { EconomicCalendarView } from './economic-calendar-view';
import type { SegmentedTabItem } from '@/components/ui/segmented-tabs';
import type { BlotterTab } from '@/lib/market/market.types';

export function BlotterView() {
  const open = useWorkspaceStore((s) => s.blotterOpen);
  const height = useWorkspaceStore((s) => s.blotterHeight);
  const tab = useWorkspaceStore((s) => s.blotterTab);
  const positions = useWorkspaceStore((s) => s.positions);
  const closingPositionIds = useWorkspaceStore((s) => s.closingPositionIds);
  const pendingOrders = useWorkspaceStore((s) => s.pendingOrders);
  const history = useWorkspaceStore((s) => s.history);
  const historyLoadedDays = useWorkspaceStore((s) => s.historyLoadedDays);
  const historySyncing = useWorkspaceStore((s) => s.historySyncing);
  const journal = useWorkspaceStore((s) => s.journal);
  const logs = useWorkspaceStore((s) => s.logs);
  const symbol = useWorkspaceStore((s) => s.symbol);
  const timeframe = useWorkspaceStore((s) => s.timeframe);
  const balance = useWorkspaceStore((s) => s.balance);
  const liveEquity = useWorkspaceStore((s) => s.equity);
  const connected = useWorkspaceStore((s) => s.bridge.connected);
  const eaVersion = useWorkspaceStore((s) => s.bridge.eaVersion);
  const bundledEaVersion = useWorkspaceStore((s) => s.bridge.bundledEaVersion);
  const realizedDayPnl = useWorkspaceStore((s) => s.realizedDayPnl);
  const maxDd = useWorkspaceStore((s) => s.maxDailyDrawdownPct);
  const setTab = useWorkspaceStore((s) => s.setBlotterTab);
  const setBlotterHeight = useWorkspaceStore((s) => s.setBlotterHeight);
  const toggleBlotter = useWorkspaceStore((s) => s.toggleBlotter);
  const setHistoryModalOpen = useWorkspaceStore((s) => s.setHistoryModalOpen);
  const setConnectModalOpen = useWorkspaceStore((s) => s.setConnectModalOpen);
  const requestMt5DealsSync = useWorkspaceStore((s) => s.requestMt5DealsSync);
  const eaOutdated = connected && isEaVersionOutdated(eaVersion, 1, 40);
  const moveToBe = useWorkspaceStore((s) => s.movePositionToBreakeven);
  const closePosition = useWorkspaceStore((s) => s.closePosition);
  const cancelPending = useWorkspaceStore((s) => s.cancelPendingOrder);
  const deleteJournalEntry = useWorkspaceStore((s) => s.deleteJournalEntry);
  const pinnedCount = useDrawingStore((s) => s.drawings.filter((d) => d.pinnedToAgent).length);
  const todayHighNews = useEconomicCalendarStore((s) => s.todayHighCount);
  const activeScriptCount = useScriptStore((s) => s.scripts.filter((x) => x.enabled).length);

  const equityRef = useRef<HTMLSpanElement>(null);
  const dayPnlRef = useRef<HTMLSpanElement>(null);
  const ddLabelRef = useRef<HTMLSpanElement>(null);
  const ddBarRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const updateSummary = () => {
      let floating = 0;
      for (const pos of positions) {
        const spec = getSymbolSpec(pos.symbol);
        const mark = tickBus.getLatest(pos.symbol)?.mid;
        floating += mark !== undefined ? calculatePositionPnl(pos, mark, spec) : (pos.profit ?? 0);
      }
      const hasAcct = connected || liveEquity !== null;
      const equity = positions.length > 0 ? balance + floating : (liveEquity ?? balance);
      const dayPnl = realizedDayPnl + floating;
      const dayPct = balance > 0 ? (dayPnl / balance) * 100 : 0;
      const usedDd = dayPct < 0 ? Math.min(maxDd, Math.abs(dayPct)) : 0;

      if (equityRef.current) equityRef.current.textContent = hasAcct ? formatMoney(equity) : '—';
      if (dayPnlRef.current) {
        dayPnlRef.current.textContent = hasAcct
          ? `${formatSignedMoney(dayPnl)} (${formatSignedPct(dayPct)})`
          : '—';
        dayPnlRef.current.style.color = !hasAcct
          ? 'var(--ink-muted)'
          : dayPnl >= 0
            ? 'var(--candle-bull-bright)'
            : 'var(--candle-bear-bright)';
      }
      if (ddLabelRef.current) {
        ddLabelRef.current.textContent = `${usedDd.toFixed(1)}% / ${maxDd.toFixed(1)}%`;
      }
      if (ddBarRef.current) {
        ddBarRef.current.style.width = `${Math.min(100, (usedDd / maxDd) * 100)}%`;
      }
    };

    updateSummary();
    return tickBus.subscribeAll(updateSummary);
  }, [positions, balance, liveEquity, connected, realizedDayPnl, maxDd]);

  const closeByFraction = (id: string, fraction: number) => {
    const pos = positions.find((p) => p.id === id);
    if (!pos) return;
    const mark = tickBus.getLatest(pos.symbol)?.mid ?? pos.entry;
    closePosition(id, mark, fraction);
  };

  const tabs: SegmentedTabItem<BlotterTab>[] = [
    { id: 'positions', label: 'Positions', badge: positions.length },
    { id: 'pending', label: 'Pending', badge: pendingOrders.length },
    { id: 'history', label: 'History', badge: history.length },
    { id: 'journal', label: 'Journal', badge: journal.length },
    { id: 'economic', label: 'News', badge: todayHighNews > 0 ? todayHighNews : undefined },
    { id: 'script', label: 'Script', badge: activeScriptCount > 0 ? activeScriptCount : undefined },
    { id: 'mt5-log', label: 'MT5 Log' },
  ];

  return (
    <section
      className={cn(
        'flex shrink-0 flex-col overflow-hidden bg-surface',
        !open && 'border-t border-line',
      )}
    >
      <div className="flex h-[32px] shrink-0 items-center justify-between gap-2 border-b border-line px-2.5">
        <SegmentedTabs
          items={tabs}
          value={tab}
          onChange={(next) => {
            setTab(next);
            if (next === 'script' && height < 220) setBlotterHeight(268);
          }}
          layoutGroup="blotter-tabs"
          itemClassName="py-1.5 text-[10.5px]"
        />

        <div className="flex shrink-0 items-center gap-3 font-num text-[10.5px] whitespace-nowrap">
          <span className="text-ink-muted">
            EQUITY <span ref={equityRef} className="font-medium text-ink" />
          </span>
          <span className="hidden md:inline text-ink-muted">
            DAY P&amp;L <span ref={dayPnlRef} className="font-medium text-bull-bright" />
          </span>
          <div className="hidden lg:flex items-center gap-1.5 text-ink-muted">
            <span>
              DD <span ref={ddLabelRef} className="text-ink-secondary">0.0% / {maxDd.toFixed(1)}%</span>
            </span>
            <div className="h-1.5 w-10 overflow-hidden rounded-full border border-line bg-surface-deep">
              <div ref={ddBarRef} className="h-full bg-bear transition-[width]" style={{ width: '0%' }} />
            </div>
          </div>
          <button
            type="button"
            onClick={() => setHistoryModalOpen(true)}
            title="Expand History & Performance Calendar"
            aria-label="Open performance calendar"
            className="flex h-5 items-center gap-1 rounded-[3px] border border-transparent px-1.5 font-sans text-[10px] text-ink-muted transition-colors hover:border-line hover:bg-hover hover:text-ink cursor-pointer"
          >
            <CalendarDays className="h-3 w-3" />
            <span className="hidden xl:inline">Calendar</span>
          </button>
          <button
            type="button"
            onClick={toggleBlotter}
            aria-label={open ? 'Collapse blotter' : 'Expand blotter'}
            className="flex h-5 w-5 items-center justify-center rounded-[3px] text-ink-muted transition-colors hover:bg-hover hover:text-ink cursor-pointer"
          >
            {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {open && (
        <div
          style={{ height: Math.max(76, height - 32) }}
          className={tab === 'script' ? 'overflow-hidden' : 'overflow-auto'}
        >
          {tab === 'positions' && (
            <PositionsTableView
              positions={positions}
              closingIds={closingPositionIds}
              onBe={moveToBe}
              onHalf={(id) => closeByFraction(id, 0.5)}
              onClose={(id) => closeByFraction(id, 1)}
            />
          )}
          {tab === 'pending' && (
            <PendingOrdersTableView
              orders={pendingOrders}
              eaOutdated={eaOutdated}
              bundledEaVersion={bundledEaVersion}
              onCancel={cancelPending}
              onUpdateEa={() => setConnectModalOpen(true)}
            />
          )}
          {tab === 'mt5-log' && <BridgeLogListView logs={logs} />}
          {tab === 'history' && (
            <TradeHistoryTableView
              records={history}
              connected={connected}
              eaOutdated={eaOutdated}
              loadedDays={historyLoadedDays}
              syncingExternal={historySyncing}
              onSync={() => void requestMt5DealsSync(historyLoadedDays)}
              onLoadRange={(days) => void requestMt5DealsSync(days)}
              onOpenCalendar={() => setHistoryModalOpen(true)}
              onUpdateEa={() => setConnectModalOpen(true)}
            />
          )}
          {tab === 'journal' && (
            <TradeJournalView
              entries={journal}
              symbol={symbol}
              timeframe={timeframe}
              pinnedCount={pinnedCount}
              onDelete={deleteJournalEntry}
            />
          )}
          {tab === 'economic' && <EconomicCalendarView activeSymbol={symbol} />}
          {tab === 'script' && <ScriptEditorView />}
        </div>
      )}
    </section>
  );
}
