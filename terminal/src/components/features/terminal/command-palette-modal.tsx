import { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, BarChart3, Check, Loader2, Plug, Plus, Rewind, Search, Settings, Sparkles } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { SymbolIcon } from '@/components/shared/symbol-icon';
import { getMarketDataset } from '@/hooks/use-market-stream';
import { mt5Client } from '@/lib/bridge/mt5-client';
import { cn } from '@/lib/utils';
import { useBacktestStore } from '@/stores/backtest-state';
import { ingestBrokerSymbolsCatalog, useBrokerSymbolsStore } from '@/stores/broker-symbols-state';
import { useReplayStore } from '@/stores/replay-state';
import { useWatchlistStore } from '@/stores/watchlist-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { buildActionItems, buildSymbolCommandItems, filterPaletteItems, PALETTE_TABS } from './command-palette-utils';
import type { BrokerSymbolInfo } from '@/lib/bridge/mt5-mappers';
import type { PaletteTab } from './command-palette-utils';

export function CommandPaletteModal() {
  const open = useWorkspaceStore((s) => s.commandPaletteOpen);
  const setOpen = useWorkspaceStore((s) => s.setCommandPaletteOpen);
  const setSymbol = useWorkspaceStore((s) => s.setSymbol);
  const setTimeframe = useWorkspaceStore((s) => s.setTimeframe);
  const openSettingsModal = useWorkspaceStore((s) => s.openSettingsModal);
  const setRightDockTab = useWorkspaceStore((s) => s.setRightDockTab);
  const setConnectModalOpen = useWorkspaceStore((s) => s.setConnectModalOpen);
  const toggleEma = useWorkspaceStore((s) => s.toggleEma);
  const toggleVwap = useWorkspaceStore((s) => s.toggleVwap);
  const connected = useWorkspaceStore((s) => s.bridge.connected);

  const watchlist = useWatchlistStore((s) => s.symbols);
  const addSymbol = useWatchlistStore((s) => s.addSymbol);
  const toggleSymbol = useWatchlistStore((s) => s.toggleSymbol);

  const brokerSymbols = useBrokerSymbolsStore((s) => s.symbols);
  const brokerTotal = useBrokerSymbolsStore((s) => s.totalCount);
  const brokerServer = useBrokerSymbolsStore((s) => s.server);
  const brokerAliases = useBrokerSymbolsStore((s) => s.aliases);
  const registerDiscovered = useBrokerSymbolsStore((s) => s.registerDiscovered);
  const hasLiveCatalog = connected && (brokerSymbols.length > 0 || brokerTotal > 0);

  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<PaletteTab>('ALL');
  const [activeIdx, setActiveIdx] = useState(0);
  const [remoteResults, setRemoteResults] = useState<BrokerSymbolInfo[] | null>(null);
  const [searching, setSearching] = useState(false);
  const searchSeqRef = useRef(0);

  useEffect(() => {
    if (open) {
      setActiveIdx(0); setTab('ALL');
      if (connected && brokerSymbols.length === 0) void mt5Client.getSymbols(false).then(ingestBrokerSymbolsCatalog).catch(() => {});
    } else {
      setQuery(''); setRemoteResults(null); setSearching(false);
    }
  }, [open, connected, brokerSymbols.length]);

  useEffect(() => {
    const raw = query.trim();
    if (!open || !hasLiveCatalog || tab === 'ACTIONS' || tab === 'WATCHLIST' || !raw) {
      setRemoteResults(null); setSearching(false);
      return;
    }
    const effectiveQuery = brokerAliases[raw.toUpperCase()] ?? raw;
    const seq = ++searchSeqRef.current;
    setSearching(true);
    const timer = window.setTimeout(() => {
      void mt5Client.searchSymbols(effectiveQuery, 60)
        .then((res) => { if (seq === searchSeqRef.current) { setRemoteResults(res.symbols ?? []); setActiveIdx(0); } })
        .catch(() => { if (seq === searchSeqRef.current) setRemoteResults(null); })
        .finally(() => { if (seq === searchSeqRef.current) setSearching(false); });
    }, 140);
    return () => window.clearTimeout(timer);
  }, [open, hasLiveCatalog, query, tab, brokerAliases]);

  const watchSet = useMemo(() => new Set(watchlist.map((s) => s.toUpperCase())), [watchlist]);

  const items = useMemo(() => {
    const close = () => { setOpen(false); setQuery(''); };
    const openBacktest = () => {
      const ws = useWorkspaceStore.getState();
      if (!ws.blotterOpen) ws.toggleBlotter();
      ws.setBlotterTab('backtest');
      if (ws.blotterHeight < 240) ws.setBlotterHeight(276);
      close();
    };
    const toggleReplay = () => {
      const rep = useReplayStore.getState();
      if (rep.status !== 'idle') { rep.exitReplay(); close(); return; }
      const ws = useWorkspaceStore.getState();
      const bt = useBacktestStore.getState();
      const bars = bt.dataSource === 'csv' && bt.csvDataset ? bt.csvDataset.bars : getMarketDataset(ws.symbol, ws.timeframe).bars;
      if (bars.length >= 2) { rep.enterPickMode(ws.symbol, ws.timeframe); close(); } else openBacktest();
    };
    const symbols = buildSymbolCommandItems({
      hasLiveCatalog, watchlist, brokerSymbols, remoteResults, query,
      onSelect: (code, info) => { if (info) registerDiscovered([info]); setSymbol(code); close(); },
    });
    const actions = buildActionItems({
      openAgent: () => { setRightDockTab('agent'); close(); },
      openSettings: () => { close(); openSettingsModal('appearance'); },
      openConnect: () => { close(); setConnectModalOpen(true); },
      toggleReplay, openBacktest,
      toggleEma: () => { toggleEma(); close(); },
      toggleVwap: () => { toggleVwap(); close(); },
      selectTimeframe: (tf) => { setTimeframe(tf); close(); },
    });
    return [...symbols, ...actions];
  }, [
    hasLiveCatalog, watchlist, brokerSymbols, remoteResults, query, registerDiscovered,
    setOpen, setSymbol, setTimeframe, openSettingsModal, setRightDockTab, setConnectModalOpen, toggleEma, toggleVwap,
  ]);

  const filtered = useMemo(
    () => filterPaletteItems({
      items, query, tab, watchSet, hasLiveCatalog, hasRemoteResults: remoteResults !== null, brokerAliases,
      onAddCustom: (code) => { addSymbol(code); setSymbol(code); setOpen(false); setQuery(''); },
    }),
    [items, query, tab, watchSet, hasLiveCatalog, remoteResults, brokerAliases, addSymbol, setSymbol, setOpen],
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActiveIdx((i) => (filtered.length === 0 ? 0 : (i + 1) % filtered.length)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActiveIdx((i) => (filtered.length === 0 ? 0 : (i - 1 + filtered.length) % filtered.length)); }
    else if (e.key === 'Enter' && filtered[activeIdx]) { e.preventDefault(); filtered[activeIdx].run(); }
    else if (e.key === 'Escape') setOpen(false);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }}
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/65 px-4 pt-[12vh] backdrop-blur-sm"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.98, y: -6 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.98, y: -6 }}
            transition={{ duration: 0.14 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[530px] overflow-hidden rounded-[8px] border border-line-focus bg-surface shadow-[0_24px_60px_rgba(0,0,0,0.9)]"
          >
            <div className="flex items-center gap-2 border-b border-line px-3 py-2.5">
              {searching ? <Loader2 className="h-3.5 w-3.5 animate-spin text-ink-secondary" /> : <Search className="h-3.5 w-3.5 text-ink-secondary" />}
              <input
                autoFocus type="text" value={query}
                onChange={(e) => { setQuery(e.target.value); setActiveIdx(0); }}
                onKeyDown={handleKeyDown}
                placeholder={hasLiveCatalog ? `Search ${brokerTotal.toLocaleString()} raw MT5 symbols (${brokerServer || 'broker'})…` : 'Search symbol (e.g. GOLD, EURUSD, US30Cash) or command…'}
                className="w-full bg-transparent text-[12px] text-ink placeholder:text-ink-muted outline-none"
              />
              {hasLiveCatalog && (
                <span className="hidden sm:inline shrink-0 rounded-[3px] border border-bull/35 bg-bull/12 px-1.5 py-0.5 font-num text-[8.5px] font-semibold text-bull-bright">
                  MT5 RAW
                </span>
              )}
              <kbd className="rounded-[3px] border border-line bg-elevated px-1.5 py-0.5 font-num text-[9px] text-ink-muted">ESC</kbd>
            </div>

            <div className="flex items-center gap-1 overflow-x-auto border-b border-line bg-surface-deep px-2.5 py-1.5">
              {PALETTE_TABS.map((t) => (
                <button
                  key={t.id} type="button"
                  onClick={() => { setTab(t.id); setActiveIdx(0); }}
                  className={cn(
                    'shrink-0 rounded-[4px] px-2 py-0.5 text-[10px] font-medium transition-colors cursor-pointer',
                    tab === t.id ? 'bg-white text-black' : 'text-ink-muted hover:bg-hover hover:text-ink',
                  )}
                >
                  {t.label}
                  {t.id === 'WATCHLIST' && <span className="ml-1 font-num text-[9px] opacity-70">{watchlist.length}</span>}
                </button>
              ))}
            </div>

            <div className="max-h-[340px] overflow-y-auto p-1.5">
              {filtered.length === 0 ? (
                <div className="px-3 py-6 text-center text-[11px] text-ink-muted">
                  {searching ? `Searching MT5 symbols for “${query}”…` : `No matching MT5 symbols or commands for “${query}”.`}
                </div>
              ) : (
                filtered.map((item, idx) => {
                  const pinned = Boolean(item.symbolCode && watchSet.has(item.symbolCode.toUpperCase()));
                  return (
                    <div
                      key={item.id}
                      onMouseEnter={() => setActiveIdx(idx)}
                      className={cn(
                        'flex w-full items-center justify-between gap-2 rounded-[4px] px-2 py-1.5 transition-colors',
                        idx === activeIdx ? 'bg-hover text-ink' : 'text-ink-secondary hover:bg-hover/70 hover:text-ink',
                      )}
                    >
                      <button type="button" onClick={item.run} className="flex min-w-0 flex-1 items-center gap-2.5 text-left text-[11.5px] cursor-pointer">
                        {item.symbolCode ? <SymbolIcon symbol={item.symbolCode} description={item.sublabel} size="sm" /> : <ActionIcon id={item.id} />}
                        <span className="flex min-w-0 items-baseline gap-1.5 truncate">
                          <span className={item.symbolCode ? 'font-semibold text-ink' : ''}>{item.label}</span>
                          {item.sublabel && <span className="truncate text-[10.5px] text-ink-muted">{item.sublabel}</span>}
                        </span>
                      </button>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {item.inMarketWatch && <span className="font-num text-[8px] text-ink-muted">MW</span>}
                        <span className="font-num text-[9px] uppercase tracking-[0.06em] text-ink-muted">{item.hint}</span>
                        {item.symbolCode && (
                          <button
                            type="button"
                            title={pinned ? 'In watchlist (click to remove)' : 'Add to watchlist'}
                            aria-label={pinned ? `Remove ${item.symbolCode} from watchlist` : `Add ${item.symbolCode} to watchlist`}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (item.rawInfo) registerDiscovered([item.rawInfo]);
                              toggleSymbol(item.symbolCode!);
                            }}
                            className={cn(
                              'flex h-5 w-5 items-center justify-center rounded-[3px] border transition-colors cursor-pointer',
                              pinned
                                ? 'border-bull/50 bg-bull/15 text-bull-bright hover:border-bear/60 hover:bg-bear/15 hover:text-bear-bright'
                                : 'border-line bg-elevated text-ink-secondary hover:border-white hover:bg-white hover:text-black',
                            )}
                          >
                            {pinned ? <Check className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function ActionIcon({ id }: { id: string }) {
  if (id === 'act-replay') return <Rewind className="h-3.5 w-3.5 shrink-0 text-amber-300" />;
  if (id === 'act-backtest') return <BarChart3 className="h-3.5 w-3.5 shrink-0 text-amber-300" />;
  if (id === 'act-agent') return <Sparkles className="h-3.5 w-3.5 shrink-0 text-white" />;
  if (id === 'act-settings') return <Settings className="h-3.5 w-3.5 shrink-0 text-ink-secondary" />;
  if (id === 'act-mt5') return <Plug className="h-3.5 w-3.5 shrink-0 text-bull-bright" />;
  return <Activity className="h-3.5 w-3.5 shrink-0 text-ink-muted" />;
}
