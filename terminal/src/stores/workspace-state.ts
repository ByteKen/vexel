import { create } from 'zustand';
import {
  INITIAL_BRIDGE_LOGS, INITIAL_BRIDGE_STATUS, INITIAL_CONTEXT_CHIPS,
  INITIAL_JOURNAL_ENTRIES, INITIAL_MT5_PROFILE, INITIAL_PENDING_ORDERS,
  INITIAL_POSITIONS, INITIAL_RISK_GUARDS, INITIAL_TRADE_HISTORY,
} from '@/constants/initial-workspace';
import { getSymbolSpec } from '@/constants/symbols';
import { extractErrorMessage, mt5Client } from '@/lib/bridge/mt5-client';
import { tickBus } from '@/lib/market/tick-bus';
import { loadWorkspacePrefs } from '@/lib/persistence/chart-state-storage';
import { workspaceStorage } from '@/lib/persistence/workspace-storage';
import { checkRiskGuards } from '@/lib/risk/risk-utils';
import { useReplayStore } from './replay-state';
import { checkDailyDdLockoutGuard } from './dd-lockout-state';
import { checkPreTradeChecklistGuard, resetChecklistAfterOrder } from './trade-checklist-state';
import {
  applyClosePosition, applyConfirmedClosePositions, computeCloseLots, computeTodayRealizedPnl,
  mergeLivePositions, mergeMt5Deals, utcClock, utcIsoTimestamp,
} from './workspace-actions-utils';
import type { GhostOrderLine, JournalEntry, TradeHistoryRecord } from '@/lib/drawings/drawing.types';
import type {
  AgentContextChip, BlotterTab, BridgeLogEntry, BridgeStatus, ChartPanMode, DrawingToolId,
  Mt5AccountProfile, PendingOrder, Position, RightDockTab, RiskGuardConfig,
  SettingsModalTab, SymbolCode, Timeframe,
} from '@/lib/market/market.types';
import type { OrderOpenParams, TicketPreset } from './workspace-actions-utils';

export type { OrderOpenParams, TicketPreset } from './workspace-actions-utils';

const SAVED_PREFS = loadWorkspacePrefs();

interface WorkspaceStore {
  symbol: SymbolCode; timeframe: Timeframe; rightDockTab: RightDockTab; rightDockOpen: boolean; rightDockWidth: number;
  blotterTab: BlotterTab; blotterOpen: boolean; blotterHeight: number; activeTool: DrawingToolId;
  magnetSnap: boolean; drawingsLocked: boolean; drawingsVisible: boolean; chartPanMode: ChartPanMode; resetChartViewSeq: number;
  showEma: boolean; showVwap: boolean; showVolume: boolean; ghostSetupVisible: boolean;
  connectModalOpen: boolean; commandPaletteOpen: boolean; historyModalOpen: boolean; newsModalOpen: boolean; scriptModalOpen: boolean; settingsModalOpen: boolean; settingsModalTab: SettingsModalTab; ticketPreset: TicketPreset | null;
  balance: number; equity: number | null; realizedDayPnl: number; maxDailyDrawdownPct: number;
  riskGuards: RiskGuardConfig; guardError: string | null; orderNotice: string | null;
  positions: Position[]; pendingOrders: PendingOrder[]; ghostOrders: GhostOrderLine[]; closingPositionIds: string[];
  history: TradeHistoryRecord[]; historyLoadedDays: number; historySyncing: boolean; journal: JournalEntry[]; logs: BridgeLogEntry[];
  bridge: BridgeStatus; contextChips: AgentContextChip[]; mt5Profile: Mt5AccountProfile;

  hydrateRecords: (history?: TradeHistoryRecord[], journal?: JournalEntry[]) => void;
  setSymbol: (symbol: SymbolCode) => void; setTimeframe: (tf: Timeframe) => void;
  setRightDockTab: (tab: RightDockTab) => void; toggleRightDock: () => void; setRightDockWidth: (width: number) => void; setBlotterTab: (tab: BlotterTab) => void;
  toggleBlotter: () => void; setBlotterHeight: (height: number) => void; setActiveTool: (tool: DrawingToolId) => void;
  toggleMagnet: () => void; toggleDrawingsLocked: () => void; toggleDrawingsVisible: () => void;
  toggleEma: () => void; toggleVwap: () => void; toggleVolume: () => void; toggleGhostSetup: () => void;
  setChartPanMode: (mode: ChartPanMode) => void; toggleChartPanMode: () => void; requestChartViewReset: () => void;
  setConnectModalOpen: (open: boolean) => void; setCommandPaletteOpen: (open: boolean) => void; setHistoryModalOpen: (open: boolean) => void; setNewsModalOpen: (open: boolean) => void; setScriptModalOpen: (open: boolean) => void; openSettingsModal: (tab?: SettingsModalTab) => void; closeSettingsModal: () => void;
  loadTicketPreset: (preset: TicketPreset) => void; clearTicketPreset: () => void; clearGuardError: () => void; clearOrderNotice: () => void;
  toggleContextChip: (id: string) => void; saveMt5Profile: (profile: Mt5AccountProfile) => void;
  updateRiskGuards: (guards: RiskGuardConfig) => void; setBridgeTelemetry: (status: BridgeStatus) => void;
  syncLiveAccount: (balance: number, equity?: number) => void; syncLivePositions: (positions: Position[]) => void;
  syncLiveOrders: (orders: PendingOrder[]) => void; syncLiveDeals: (deals: TradeHistoryRecord[]) => void;
  requestMt5DealsSync: (days?: number) => Promise<void>;
  appendBridgeLog: (level: BridgeLogEntry['level'], message: string, rttMs?: number) => void;
  submitOptimisticOrder: (params: OrderOpenParams) => void;
  previewPositionProtection: (id: string, field: 'sl' | 'tp', price: number) => void;
  commitPositionProtection: (id: string, field: 'sl' | 'tp', price: number) => void;
  movePositionToBreakeven: (id: string) => void; closePosition: (id: string, markPrice: number, fraction?: number) => void;
  cancelPendingOrder: (id: string) => void; addJournalEntry: (entry: Omit<JournalEntry, 'id' | 'createdAtUtc'>) => void;
  deleteJournalEntry: (id: string) => void;
}

export const useWorkspaceStore = create<WorkspaceStore>((set, get) => ({
  symbol: SAVED_PREFS.symbol ?? 'XAUUSD', timeframe: SAVED_PREFS.timeframe ?? '15m',
  rightDockTab: SAVED_PREFS.rightDockTab ?? 'trade', rightDockOpen: SAVED_PREFS.rightDockOpen ?? true, rightDockWidth: SAVED_PREFS.rightDockWidth ?? 368, blotterTab: SAVED_PREFS.blotterTab ?? 'positions',
  blotterOpen: SAVED_PREFS.blotterOpen ?? true, blotterHeight: SAVED_PREFS.blotterHeight ?? 158, activeTool: 'crosshair',
  magnetSnap: SAVED_PREFS.magnetSnap ?? true, drawingsLocked: SAVED_PREFS.drawingsLocked ?? false,
  drawingsVisible: SAVED_PREFS.drawingsVisible ?? true, chartPanMode: SAVED_PREFS.chartPanMode ?? 'fixed', resetChartViewSeq: 0,
  showEma: SAVED_PREFS.showEma ?? true, showVwap: SAVED_PREFS.showVwap ?? false, showVolume: SAVED_PREFS.showVolume ?? true,
  ghostSetupVisible: SAVED_PREFS.ghostSetupVisible ?? true,
  connectModalOpen: false, commandPaletteOpen: false, historyModalOpen: false, newsModalOpen: false, scriptModalOpen: false, settingsModalOpen: false, settingsModalTab: 'appearance', ticketPreset: null,
  balance: 0, equity: null, realizedDayPnl: 0, maxDailyDrawdownPct: 3.0,
  riskGuards: INITIAL_RISK_GUARDS, guardError: null, orderNotice: null,
  positions: INITIAL_POSITIONS, pendingOrders: INITIAL_PENDING_ORDERS, ghostOrders: [], closingPositionIds: [],
  history: INITIAL_TRADE_HISTORY, historyLoadedDays: 90, historySyncing: false, journal: INITIAL_JOURNAL_ENTRIES, logs: INITIAL_BRIDGE_LOGS,
  bridge: INITIAL_BRIDGE_STATUS, contextChips: INITIAL_CONTEXT_CHIPS, mt5Profile: INITIAL_MT5_PROFILE,

  hydrateRecords: (history, journal) => set((s) => {
    const mergedHistory = mergeMt5Deals([], [...(history ?? []), ...s.history]);
    return { history: mergedHistory, realizedDayPnl: computeTodayRealizedPnl(mergedHistory), journal: (journal ?? []).filter((j) => !j.id.startsWith('jrn-seed-')) };
  }),
  setSymbol: (symbol) => set({ symbol }), setTimeframe: (timeframe) => set({ timeframe }),
  setRightDockTab: (rightDockTab) => set({ rightDockTab, rightDockOpen: true }), toggleRightDock: () => set((s) => ({ rightDockOpen: !s.rightDockOpen })), setRightDockWidth: (w) => set({ rightDockWidth: Math.min(680, Math.max(260, Math.round(w))) }), setBlotterTab: (blotterTab) => set({ blotterTab, blotterOpen: true }),
  toggleBlotter: () => set((s) => ({ blotterOpen: !s.blotterOpen })), setBlotterHeight: (h) => set({ blotterHeight: Math.min(620, Math.max(108, h)) }),
  setActiveTool: (activeTool) => set({ activeTool }), toggleMagnet: () => set((s) => ({ magnetSnap: !s.magnetSnap })),
  toggleDrawingsLocked: () => set((s) => ({ drawingsLocked: !s.drawingsLocked })), toggleDrawingsVisible: () => set((s) => ({ drawingsVisible: !s.drawingsVisible })),
  toggleEma: () => set((s) => ({ showEma: !s.showEma })), toggleVwap: () => set((s) => ({ showVwap: !s.showVwap })),
  toggleVolume: () => set((s) => ({ showVolume: !s.showVolume })), toggleGhostSetup: () => set((s) => ({ ghostSetupVisible: !s.ghostSetupVisible })),
  setChartPanMode: (chartPanMode) => set((s) => (s.chartPanMode === chartPanMode ? s : { chartPanMode })),
  toggleChartPanMode: () => set((s) => ({ chartPanMode: s.chartPanMode === 'free' ? 'fixed' : 'free' })),
  requestChartViewReset: () => set((s) => ({ resetChartViewSeq: s.resetChartViewSeq + 1 })),
  setConnectModalOpen: (connectModalOpen) => set({ connectModalOpen }), setCommandPaletteOpen: (commandPaletteOpen) => set({ commandPaletteOpen }),
  setHistoryModalOpen: (historyModalOpen) => set({ historyModalOpen }), setNewsModalOpen: (newsModalOpen) => set({ newsModalOpen }), setScriptModalOpen: (scriptModalOpen) => set({ scriptModalOpen }),
  openSettingsModal: (tab) => set((s) => ({ settingsModalOpen: true, settingsModalTab: tab ?? s.settingsModalTab })), closeSettingsModal: () => set({ settingsModalOpen: false }),
  loadTicketPreset: (ticketPreset) => set({ ticketPreset, symbol: ticketPreset.symbol, rightDockTab: 'trade', rightDockOpen: true }), clearTicketPreset: () => set({ ticketPreset: null }),
  clearGuardError: () => set({ guardError: null }), clearOrderNotice: () => set({ orderNotice: null }),
  toggleContextChip: (id) => set((s) => ({ contextChips: s.contextChips.map((c) => (c.id === id ? { ...c, enabled: !c.enabled } : c)) })),
  updateRiskGuards: (riskGuards) => set({ riskGuards, maxDailyDrawdownPct: riskGuards.maxDailyDrawdownPct }),
  setBridgeTelemetry: (bridge) =>
    set((s) => (bridge.connected ? { bridge } : { bridge, closingPositionIds: [], positions: s.bridge.connected ? [] : s.positions, pendingOrders: s.bridge.connected ? [] : s.pendingOrders })),
  syncLiveAccount: (balance, equity) => set({ balance, equity: equity ?? balance }),
  syncLivePositions: (positions) => set((s) => ({ positions: mergeLivePositions(s.positions, positions) })), syncLiveOrders: (pendingOrders) => set({ pendingOrders }),
  syncLiveDeals: (deals) => set((s) => { const m = mergeMt5Deals(s.history, deals); return { history: m, historySyncing: false, realizedDayPnl: computeTodayRealizedPnl(m) }; }),
  requestMt5DealsSync: async (days = 90) => {
    if (!mt5Client.isNative() || !get().bridge.connected) return;
    const expanding = days > get().historyLoadedDays;
    set((s) => ({ historySyncing: true, historyLoadedDays: Math.max(s.historyLoadedDays, days) }));
    try {
      const cached = await mt5Client.syncDeals(days);
      if (cached.orders.length > 0) get().syncLiveOrders(cached.orders);
      if (cached.deals.length > 0) set((s) => { const m = mergeMt5Deals(s.history, cached.deals); return { history: m, historySyncing: expanding, realizedDayPnl: computeTodayRealizedPnl(m) }; });
    } catch (err) {
      get().appendBridgeLog('WARN', `Deal history sync failed: ${extractErrorMessage(err)}`);
    } finally {
      window.setTimeout(() => set({ historySyncing: false }), expanding ? 2200 : 1000);
    }
  },
  appendBridgeLog: (level, message, rttMs) =>
    set((s) => ({ logs: [{ id: `l-${Date.now()}-${Math.random()}`, tsUtc: utcClock(), level, message, rttMs }, ...s.logs].slice(0, 120) })),
  saveMt5Profile: (mt5Profile) =>
    set((s) => ({
      mt5Profile, connectModalOpen: false,
      logs: [{ id: `l-${Date.now()}`, tsUtc: utcClock(), level: 'INFO', message: `Profile saved (${mt5Profile.server || 'saved session'} · ${mt5Profile.transport})` }, ...s.logs],
    })),
  submitOptimisticOrder: (params) => {
    const s = get();
    if (useReplayStore.getState().status === 'active') { set({ guardError: 'Exit Bar Replay before placing live MT5 orders.' }); return; }
    if (s.ghostOrders.some((g) => g.symbol === params.symbol)) return;
    if (!mt5Client.isNative() || !s.bridge.connected) {
      const msg = 'Connect MetaTrader 5 before placing orders.';
      set({ guardError: msg }); s.appendBridgeLog('WARN', msg); return;
    }
    const spec = getSymbolSpec(params.symbol);
    const spread = tickBus.getLatest(params.symbol)?.spreadPips ?? 0;
    const ddCheck = checkDailyDdLockoutGuard(s.balance, s.equity, s.realizedDayPnl, s.positions, s.riskGuards.maxDailyDrawdownPct);
    const effectiveDdPct = ddCheck.overridden ? 0 : ddCheck.ddPct;
    const blocked = ddCheck.reason ?? checkPreTradeChecklistGuard() ?? checkRiskGuards(params.lots, spread, effectiveDdPct, s.riskGuards);
    if (blocked) { set({ guardError: blocked }); s.appendBridgeLog('WARN', `Risk guard blocked order: ${blocked}`); return; }

    const orderType = params.orderType ?? 'MARKET';
    const ghostId = `ghost-${Date.now()}-${Math.floor(Math.random() * 999)}`;
    set((cur) => ({
      guardError: null, orderNotice: null,
      ghostOrders: [...cur.ghostOrders, { id: ghostId, symbol: params.symbol, side: params.side, lots: params.lots, price: params.entry, createdAtMs: Date.now() }],
    }));
    void mt5Client.submitOrder({
      symbol: params.symbol, side: params.side, orderType, lots: params.lots,
      entry: params.entry, stopLoss: params.sl ?? 0, takeProfit: params.tp ?? 0, spreadPips: spread, dailyDdUsedPct: effectiveDdPct,
    }).then((filled) => {
      resetChecklistAfterOrder();
      if (orderType === 'LIMIT' || orderType === 'STOP') {
        const pending: PendingOrder = { id: filled.id, symbol: filled.symbol, side: filled.side, orderType, lots: filled.lots, price: filled.entry, sl: filled.sl, tp: filled.tp, createdAtUtc: utcIsoTimestamp() };
        const label = `${params.side === 'LONG' ? 'BUY' : 'SELL'} ${orderType}`;
        set((cur) => ({
          ghostOrders: cur.ghostOrders.filter((g) => g.id !== ghostId),
          pendingOrders: [pending, ...cur.pendingOrders.filter((o) => o.id !== pending.id)],
          orderNotice: `Placed ${label} #${filled.id} @ ${filled.entry.toFixed(spec.precision)}`,
        }));
        get().appendBridgeLog('INFO', `MT5 pending ${label} ${filled.lots.toFixed(2)} ${filled.symbol} #${filled.id} @ ${filled.entry.toFixed(spec.precision)}`, get().bridge.rttMs);
        return;
      }
      set((cur) => ({
        ghostOrders: cur.ghostOrders.filter((g) => g.id !== ghostId),
        positions: [filled, ...cur.positions.filter((p) => p.id !== filled.id)],
        orderNotice: `Filled ${params.side} ${filled.lots.toFixed(2)} ${filled.symbol} @ ${filled.entry.toFixed(spec.precision)}`,
      }));
      get().appendBridgeLog('FILL', `MT5 ${params.side} ${filled.lots.toFixed(2)} ${filled.symbol} #${filled.id}`, get().bridge.rttMs);
    }).catch((err) => {
      const msg = extractErrorMessage(err);
      set((cur) => ({ ghostOrders: cur.ghostOrders.filter((g) => g.id !== ghostId), guardError: msg }));
      get().appendBridgeLog('WARN', `MT5 rejected order: ${msg}`);
    });
  },
  previewPositionProtection: (id, field, price) =>
    set((s) => ({ positions: s.positions.map((p) => (p.id === id ? { ...p, [field]: price } : p)) })),
  commitPositionProtection: (id, field, price) => {
    if (useReplayStore.getState().status === 'active') return;
    const target = get().positions.find((p) => p.id === id);
    if (!target || !get().bridge.connected) return;
    const prevSl = target.sl, prevTp = target.tp;
    const nextSl = field === 'sl' ? price : target.sl, nextTp = field === 'tp' ? price : target.tp;
    set((s) => ({ positions: s.positions.map((p) => (p.id === id ? { ...p, sl: nextSl, tp: nextTp } : p)) }));
    void mt5Client.modifyPosition(id, nextSl, nextTp)
      .then(() => get().appendBridgeLog('INFO', `Modified ${field.toUpperCase()} on ${target.symbol} → ${price.toFixed(getSymbolSpec(target.symbol).precision)}`, get().bridge.rttMs))
      .catch((err) => {
        const msg = extractErrorMessage(err);
        set((s) => ({ positions: s.positions.map((p) => (p.id === id ? { ...p, sl: prevSl, tp: prevTp } : p)), guardError: msg }));
        get().appendBridgeLog('WARN', `Modify failed: ${msg}`);
      });
  },
  movePositionToBreakeven: (id) => {
    const target = get().positions.find((p) => p.id === id);
    if (target) get().commitPositionProtection(id, 'sl', target.entry);
  },
  closePosition: (id, markPrice, fraction = 1) => {
    if (useReplayStore.getState().status === 'active') return;
    const s = get();
    if (!s.bridge.connected || s.closingPositionIds.includes(id)) return;
    const target = s.positions.find((p) => p.id === id);
    if (!target) return;
    if (!mt5Client.isNative()) {
      const res = applyClosePosition(s.positions, id, markPrice, fraction, s.bridge.rttMs);
      if (!res) return;
      const nextHistory = [res.historyRecord, ...s.history];
      set((cur) => ({ realizedDayPnl: computeTodayRealizedPnl(nextHistory), positions: res.nextPositions, history: nextHistory, logs: [res.log, ...cur.logs] }));
      void workspaceStorage.appendTradeHistory(res.historyRecord, nextHistory);
      return;
    }
    const closeLots = computeCloseLots(target, fraction);
    const spec = getSymbolSpec(target.symbol);
    set((cur) => ({ guardError: null, closingPositionIds: [...cur.closingPositionIds, id] }));
    void mt5Client.closePosition(id, fraction >= 1 ? 0 : closeLots)
      .then(() => {
        set((cur) => ({
          closingPositionIds: cur.closingPositionIds.filter((x) => x !== id),
          positions: applyConfirmedClosePositions(cur.positions, id, fraction >= 1 ? target.lots : closeLots),
          orderNotice: `Closed ${closeLots.toFixed(2)} ${target.symbol} #${id}`,
        }));
        get().appendBridgeLog('FILL', `MT5 closed ${closeLots.toFixed(2)} ${target.symbol} #${id} @ ~${markPrice.toFixed(spec.precision)}`, get().bridge.rttMs);
      })
      .catch((err) => {
        const msg = extractErrorMessage(err);
        set((cur) => ({ closingPositionIds: cur.closingPositionIds.filter((x) => x !== id), guardError: msg }));
        get().appendBridgeLog('WARN', `Close failed: ${msg}`);
      });
  },
  cancelPendingOrder: (id) => {
    if (useReplayStore.getState().status === 'active') return;
    const prev = get().pendingOrders;
    const target = prev.find((o) => o.id === id);
    set({ pendingOrders: prev.filter((o) => o.id !== id) });
    if (!mt5Client.isNative() || !get().bridge.connected) return;
    void mt5Client.cancelOrder(id)
      .then(() => get().appendBridgeLog('INFO', `Cancelled pending order #${id}${target ? ` (${target.symbol})` : ''}`, get().bridge.rttMs))
      .catch((err) => { set({ pendingOrders: prev }); get().appendBridgeLog('WARN', `Cancel failed: ${extractErrorMessage(err)}`); });
  },
  addJournalEntry: (draft) => {
    const entry: JournalEntry = { ...draft, id: `jrn-${Date.now()}`, createdAtUtc: utcIsoTimestamp() };
    const next = [entry, ...get().journal];
    set({ journal: next }); void workspaceStorage.saveJournalEntry(entry, next);
  },
  deleteJournalEntry: (id) => {
    const next = get().journal.filter((j) => j.id !== id);
    set({ journal: next }); void workspaceStorage.deleteJournalEntry(id, next);
  },
}));
