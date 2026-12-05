import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  activeHistoryRangeTier,
  formatHistoryRangeLabel,
  HISTORY_RANGE_OPTIONS,
  requiredDaysForMonth,
} from '@/lib/history/history-format-utils';
import {
  buildEquityCurve, buildMonthCalendar, isEaVersionOutdated,
  parseTradeDate, summarizeTrades, toLocalDateKey,
} from '@/lib/history/performance-calendar-utils';
import { cn } from '@/lib/utils';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { TradeHistoryTableView } from './blotter-history-journal-view';
import { HistoryCalendarGrid } from './history-calendar-grid';
import { HistoryCalendarHeader } from './history-calendar-header';
import { HistoryDayDetailPanel } from './history-day-detail-panel';
import { HistoryKpiStrip } from './history-kpi-strip';
import type { KpiScope, ModalTab } from './history-calendar-header';

type OutcomeFilter = 'all' | 'wins' | 'losses';

export function HistoryCalendarModal() {
  const open = useWorkspaceStore((s) => s.historyModalOpen);
  const setOpen = useWorkspaceStore((s) => s.setHistoryModalOpen);
  const setConnectModalOpen = useWorkspaceStore((s) => s.setConnectModalOpen);
  const history = useWorkspaceStore((s) => s.history);
  const historyLoadedDays = useWorkspaceStore((s) => s.historyLoadedDays);
  const historySyncing = useWorkspaceStore((s) => s.historySyncing);
  const journal = useWorkspaceStore((s) => s.journal);
  const bridge = useWorkspaceStore((s) => s.bridge);
  const requestSync = useWorkspaceStore((s) => s.requestMt5DealsSync);

  const now = new Date();
  const [view, setView] = useState<ModalTab>('calendar');
  const [scope, setScope] = useState<KpiScope>('month');
  const [symbolFilter, setSymbolFilter] = useState<string>('ALL');
  const [outcome, setOutcome] = useState<OutcomeFilter>('all');
  const [year, setYear] = useState(now.getFullYear());
  const [monthIndex, setMonthIndex] = useState(now.getMonth());
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(toLocalDateKey(now));
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    if (!open || !bridge.connected) return;
    void requestSync(useWorkspaceStore.getState().historyLoadedDays);
  }, [open, bridge.connected, requestSync]);

  useEffect(() => {
    if (!open || !bridge.connected) return;
    const needed = requiredDaysForMonth(year, monthIndex);
    if (needed > historyLoadedDays) void requestSync(needed);
  }, [open, bridge.connected, year, monthIndex, historyLoadedDays, requestSync]);

  const symbolOptions = useMemo(
    () => Array.from(new Set(history.map((r) => r.symbol))).sort(),
    [history],
  );
  const filteredRecords = useMemo(
    () => (symbolFilter === 'ALL' ? history : history.filter((r) => r.symbol === symbolFilter)),
    [history, symbolFilter],
  );
  const tableRecords = useMemo(() => {
    if (outcome === 'wins') return filteredRecords.filter((r) => r.realizedPnl > 0.004);
    if (outcome === 'losses') return filteredRecords.filter((r) => r.realizedPnl < -0.004);
    return filteredRecords;
  }, [filteredRecords, outcome]);

  const calendar = useMemo(
    () => buildMonthCalendar(year, monthIndex, filteredRecords),
    [year, monthIndex, filteredRecords],
  );
  const activeRecords = scope === 'month' ? calendar.monthTrades : filteredRecords;
  const activeSummary = useMemo(
    () => (scope === 'month' ? calendar.monthSummary : summarizeTrades(filteredRecords)),
    [scope, calendar.monthSummary, filteredRecords],
  );
  const equityCurve = useMemo(() => buildEquityCurve(activeRecords), [activeRecords]);

  const dayTrades = useMemo(() => {
    if (!selectedDateKey) return [];
    return filteredRecords.filter((r) => {
      const dt = parseTradeDate(r.closedAtUtc);
      return dt ? toLocalDateKey(dt) === selectedDateKey : false;
    });
  }, [filteredRecords, selectedDateKey]);

  const dayJournal = useMemo(() => {
    if (!selectedDateKey) return [];
    return journal.filter((j) => {
      const dt = parseTradeDate(j.createdAtUtc);
      return dt ? toLocalDateKey(dt) === selectedDateKey : false;
    });
  }, [journal, selectedDateKey]);

  const handleSync = async () => {
    if (!bridge.connected || syncing || historySyncing) return;
    setSyncing(true);
    try {
      await requestSync(historyLoadedDays);
    } finally {
      window.setTimeout(() => setSyncing(false), 450);
    }
  };

  const stepMonth = (delta: number) => {
    const next = new Date(year, monthIndex + delta, 1);
    setYear(next.getFullYear());
    setMonthIndex(next.getMonth());
  };

  const jumpToDate = (dateKey: string) => {
    const [y, m] = dateKey.split('-').map(Number);
    if (y && m) { setYear(y); setMonthIndex(m - 1); }
    setSelectedDateKey(dateKey);
  };

  const eaOutdated = bridge.connected && isEaVersionOutdated(bridge.eaVersion, 1, 40);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/78 p-4 backdrop-blur-[2px]"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.98, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: 8 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="flex h-[min(780px,90vh)] w-[min(1180px,95vw)] flex-col overflow-hidden rounded-[8px] border border-line bg-surface shadow-2xl"
          >
            <HistoryCalendarHeader
              connected={bridge.connected}
              accountLabel={bridge.accountLabel}
              totalCount={history.length}
              loadedRangeLabel={formatHistoryRangeLabel(historyLoadedDays)}
              symbolOptions={symbolOptions}
              symbolFilter={symbolFilter}
              scope={scope}
              view={view}
              syncing={syncing || historySyncing}
              onScopeChange={setScope}
              onSymbolChange={setSymbolFilter}
              onViewChange={setView}
              onSync={() => void handleSync()}
              onClose={() => setOpen(false)}
            />

            {eaOutdated && (
              <div className="flex items-center justify-between gap-2 border-b border-line bg-hover/60 px-4 py-1.5 text-[10.5px] text-ink-secondary">
                <span>
                  Running VexelBridge EA <span className="font-num text-ink">v{bridge.eaVersion}</span>. Update &amp; reconnect MT5 to load <span className="font-num text-ink">v1.40</span> for automatic closed-deal &amp; pending-order sync.
                </span>
                <button
                  type="button"
                  onClick={() => { setOpen(false); setConnectModalOpen(true); }}
                  className="shrink-0 rounded-[3px] bg-white px-2 py-0.5 text-[10px] font-semibold text-black hover:bg-neutral-200 cursor-pointer"
                >
                  Update EA
                </button>
              </div>
            )}

            <HistoryKpiStrip
              summary={activeSummary}
              curve={equityCurve}
              scopeLabel={scope === 'month' ? 'Month' : 'All'}
            />

            {view === 'calendar' ? (
              <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[1fr_292px]">
                <HistoryCalendarGrid
                  data={calendar}
                  selectedDateKey={selectedDateKey}
                  onSelectDay={setSelectedDateKey}
                  onPrevMonth={() => stepMonth(-1)}
                  onNextMonth={() => stepMonth(1)}
                  onJumpToday={() => {
                    const t = new Date();
                    setYear(t.getFullYear());
                    setMonthIndex(t.getMonth());
                    setSelectedDateKey(toLocalDateKey(t));
                  }}
                />
                <HistoryDayDetailPanel
                  selectedDateKey={selectedDateKey}
                  dayTrades={dayTrades}
                  dayJournal={dayJournal}
                  bestDay={activeSummary.bestDay}
                  worstDay={activeSummary.worstDay}
                  onJumpDate={jumpToDate}
                />
              </div>
            ) : (
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                <div className="flex items-center justify-between border-b border-line-muted px-4 py-2 text-[10px]">
                  <div className="flex items-center gap-1">
                    {(['all', 'wins', 'losses'] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setOutcome(f)}
                        className={cn(
                          'rounded-[3px] border px-2 py-0.5 font-medium capitalize transition-colors cursor-pointer',
                          outcome === f ? 'border-white bg-white text-black' : 'border-line bg-elevated text-ink-secondary hover:text-ink',
                        )}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="flex rounded-[3px] border border-line bg-elevated p-0.5 font-num text-[9.5px]">
                      {HISTORY_RANGE_OPTIONS.map((opt) => (
                        <button
                          key={opt.days}
                          type="button"
                          disabled={!bridge.connected || historySyncing}
                          onClick={() => void requestSync(opt.days)}
                          className={cn(
                            'rounded-[2px] px-1.5 py-0.5 font-medium transition-colors cursor-pointer disabled:opacity-40',
                            activeHistoryRangeTier(historyLoadedDays) === opt.days
                              ? 'bg-white text-black font-semibold'
                              : 'text-ink-muted hover:text-ink',
                          )}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    <span className="font-num text-ink-muted">
                      {tableRecords.length} of {filteredRecords.length} deals
                    </span>
                  </div>
                </div>
                <div className="min-h-0 flex-1 overflow-auto">
                  <TradeHistoryTableView records={tableRecords} compact={false} />
                </div>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
