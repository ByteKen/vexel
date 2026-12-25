import { create } from 'zustand';
import { useWorkspaceStore } from '@/stores/workspace-state';
import type { SymbolCode, Timeframe } from '@/lib/market/market.types';

export interface ChartTab {
  id: string;
  symbol: SymbolCode;
  timeframe: Timeframe;
}

interface PersistedTabs {
  activeTabId: string;
  tabs: ChartTab[];
}

const STORAGE_KEY = 'tavi.chart.tabs.v1';
export const MAX_CHART_TABS = 12;

let tabSeq = 1;
function nextTabId(): string {
  tabSeq += 1;
  return `tab-${Date.now().toString(36)}-${tabSeq}`;
}

function makeFallback(symbol: SymbolCode, timeframe: Timeframe): PersistedTabs {
  const first: ChartTab = { id: 'tab-initial', symbol, timeframe };
  return { activeTabId: first.id, tabs: [first] };
}

export function loadChartTabs(fallbackSymbol: SymbolCode, fallbackTimeframe: Timeframe): PersistedTabs {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return makeFallback(fallbackSymbol, fallbackTimeframe);
    }
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return makeFallback(fallbackSymbol, fallbackTimeframe);
    const parsed = JSON.parse(raw) as Partial<PersistedTabs>;
    const valid = Array.isArray(parsed.tabs)
      ? parsed.tabs
          .filter(
            (t): t is ChartTab =>
              Boolean(t) &&
              typeof t.id === 'string' &&
              t.id.trim().length > 0 &&
              typeof t.symbol === 'string' &&
              t.symbol.trim().length > 0 &&
              typeof t.timeframe === 'string' &&
              t.timeframe.trim().length > 0,
          )
          .slice(0, MAX_CHART_TABS)
      : [];
    if (valid.length === 0) return makeFallback(fallbackSymbol, fallbackTimeframe);
    const active = valid.find((t) => t.id === parsed.activeTabId) ?? valid[0];
    // Align saved active tab with restored workspace prefs if they diverged
    const synced = valid.map((t) =>
      t.id === active.id ? { ...t, symbol: fallbackSymbol, timeframe: fallbackTimeframe } : t,
    );
    return { activeTabId: active.id, tabs: synced };
  } catch {
    return makeFallback(fallbackSymbol, fallbackTimeframe);
  }
}

function saveChartTabs(tabs: readonly ChartTab[], activeTabId: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ activeTabId, tabs }));
  } catch {
    // Ignore storage quota errors
  }
}

function syncWorkspace(symbol: SymbolCode, timeframe: Timeframe): void {
  const ws = useWorkspaceStore.getState();
  if (ws.symbol === symbol && ws.timeframe === timeframe) return;
  useWorkspaceStore.setState({ symbol, timeframe });
}

interface ChartTabsStore {
  tabs: ChartTab[];
  activeTabId: string;
  activateTab: (id: string) => void;
  addTab: (symbol: SymbolCode, timeframe?: Timeframe) => void;
  closeTab: (id: string) => void;
  replaceTabSymbol: (id: string, symbol: SymbolCode) => void;
  syncActiveTab: (symbol: SymbolCode, timeframe: Timeframe) => void;
  cycleTab: (delta: 1 | -1) => void;
}

const initWs = useWorkspaceStore.getState();
const initial = loadChartTabs(initWs.symbol, initWs.timeframe);

export const useChartTabsStore = create<ChartTabsStore>((set, get) => ({
  tabs: initial.tabs,
  activeTabId: initial.activeTabId,

  activateTab: (id) => {
    const target = get().tabs.find((t) => t.id === id);
    if (!target) return;
    if (get().activeTabId !== id) {
      saveChartTabs(get().tabs, id);
      set({ activeTabId: id });
    }
    syncWorkspace(target.symbol, target.timeframe);
  },

  addTab: (symbol, timeframe) => {
    const tf = timeframe ?? useWorkspaceStore.getState().timeframe;
    const { tabs } = get();
    // If at capacity, replace the oldest non-active tab so adding never silently fails
    const base = tabs.length >= MAX_CHART_TABS
      ? tabs.filter((_, idx) => idx !== 0 || tabs[0].id === get().activeTabId).slice(-(MAX_CHART_TABS - 1))
      : tabs;
    const created: ChartTab = { id: nextTabId(), symbol, timeframe: tf };
    const nextTabs = [...base, created];
    saveChartTabs(nextTabs, created.id);
    set({ tabs: nextTabs, activeTabId: created.id });
    syncWorkspace(created.symbol, created.timeframe);
  },

  closeTab: (id) => {
    const { tabs, activeTabId } = get();
    if (tabs.length <= 1) return;
    const idx = tabs.findIndex((t) => t.id === id);
    if (idx < 0) return;
    const nextTabs = tabs.filter((t) => t.id !== id);
    const closingActive = activeTabId === id;
    const nextActive = closingActive ? nextTabs[Math.min(idx, nextTabs.length - 1)] : null;
    const nextActiveId = nextActive ? nextActive.id : activeTabId;
    saveChartTabs(nextTabs, nextActiveId);
    set({ tabs: nextTabs, activeTabId: nextActiveId });
    if (nextActive) syncWorkspace(nextActive.symbol, nextActive.timeframe);
  },

  replaceTabSymbol: (id, symbol) => {
    const { tabs } = get();
    const target = tabs.find((t) => t.id === id);
    if (!target) return;
    const nextTabs = tabs.map((t) => (t.id === id ? { ...t, symbol } : t));
    saveChartTabs(nextTabs, id);
    set({ tabs: nextTabs, activeTabId: id });
    syncWorkspace(symbol, target.timeframe);
  },

  syncActiveTab: (symbol, timeframe) => {
    const { tabs, activeTabId } = get();
    const active = tabs.find((t) => t.id === activeTabId) ?? tabs[0];
    if (!active) return;
    if (active.symbol === symbol && active.timeframe === timeframe && active.id === activeTabId) return;
    const nextTabs = tabs.map((t) => (t.id === active.id ? { ...t, symbol, timeframe } : t));
    saveChartTabs(nextTabs, active.id);
    set({ tabs: nextTabs, activeTabId: active.id });
  },

  cycleTab: (delta) => {
    const { tabs, activeTabId } = get();
    if (tabs.length <= 1) return;
    const idx = Math.max(0, tabs.findIndex((t) => t.id === activeTabId));
    const next = tabs[(idx + delta + tabs.length) % tabs.length];
    get().activateTab(next.id);
  },
}));
