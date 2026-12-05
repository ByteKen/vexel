import {
  extractErrorMessage,
  mapBrokerDeal,
  mapBrokerOrder,
  mapBrokerPosition,
} from './mt5-mappers';
import type {
  BrokerSymbolInfo,
  BrokerSymbolsCatalog,
  EconomicCalendarEvent,
  EconomicCalendarResponse,
  LiveAccountEvent,
  LiveBridgeLogEvent,
  LiveTickEvent,
  RawBrokerDeal,
  RawBrokerOrder,
  RawBrokerPosition,
  SupervisorStatusDto,
} from './mt5-mappers';
import type { TradeHistoryRecord } from '@/lib/drawings/drawing.types';
import type {
  Bar,
  BridgeStatus,
  Mt5AccountProfile,
  Mt5TerminalInfo,
  OrderSide,
  PendingOrder,
  Position,
  RiskGuardConfig,
  SymbolCode,
  Timeframe,
} from '@/lib/market/market.types';

export { extractErrorMessage };
export type {
  BrokerSymbolInfo,
  BrokerSymbolsCatalog,
  EconomicCalendarEvent,
  EconomicCalendarResponse,
  LiveAccountEvent,
  LiveBridgeLogEvent,
  LiveTickEvent,
  SupervisorStatusDto,
};

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(cmd, args);
}

interface RawCachedBlotter {
  orders: RawBrokerOrder[];
  deals: RawBrokerDeal[];
}

export const mt5Client = {
  isNative: isTauriRuntime,

  async detectTerminals(): Promise<Mt5TerminalInfo[]> {
    return isTauriRuntime() ? call<Mt5TerminalInfo[]>('detect_mt5_terminals') : [];
  },
  async pickMt5Folder(): Promise<string | null> {
    return isTauriRuntime() ? call<string | null>('pick_mt5_folder') : null;
  },
  async scanMt5Folder(folderPath: string, remember = true): Promise<Mt5TerminalInfo[]> {
    return isTauriRuntime() ? call<Mt5TerminalInfo[]>('scan_mt5_folder', { folderPath, remember }) : [];
  },

  async getTelemetry(): Promise<BridgeStatus | null> {
    return isTauriRuntime() ? call<BridgeStatus>('get_bridge_telemetry') : null;
  },

  async fetchHistory(symbol: SymbolCode, timeframe: Timeframe, count = 1500, beforeTime?: number): Promise<Bar[]> {
    return isTauriRuntime() ? call<Bar[]>('fetch_mt5_history', { symbol, timeframe, count, beforeTime: beforeTime ?? null }) : [];
  },

  async subscribeStream(symbols: SymbolCode[], timeframe: Timeframe): Promise<void> {
    if (!isTauriRuntime()) return;
    await call('subscribe_mt5_stream', { symbols, timeframe });
  },

  async syncDeals(days = 90): Promise<{ orders: PendingOrder[]; deals: TradeHistoryRecord[] }> {
    if (!isTauriRuntime()) return { orders: [], deals: [] };
    const raw = await call<RawCachedBlotter>('sync_mt5_deals', { days });
    return {
      orders: (raw.orders ?? []).map(mapBrokerOrder).filter((o): o is PendingOrder => o !== null),
      deals: (raw.deals ?? []).map(mapBrokerDeal).filter((d): d is TradeHistoryRecord => d !== null),
    };
  },

  async getSymbols(refresh = false): Promise<BrokerSymbolsCatalog> {
    if (!isTauriRuntime()) return { server: '', total: 0, aliases: {}, symbols: [] };
    return call<BrokerSymbolsCatalog>('get_mt5_symbols', { refresh });
  },

  async searchSymbols(query: string, limit = 60): Promise<BrokerSymbolsCatalog> {
    if (!isTauriRuntime()) return { server: '', total: 0, aliases: {}, symbols: [] };
    return call<BrokerSymbolsCatalog>('search_mt5_symbols', { query, limit });
  },

  async fetchEconomicCalendar(
    week: 'this' | 'next' = 'this',
    force = false,
  ): Promise<EconomicCalendarResponse> {
    if (!isTauriRuntime()) {
      return { week, source: 'offline', fetchedAtMs: Date.now(), cached: false, notice: 'Available in desktop runtime.', events: [] };
    }
    return call<EconomicCalendarResponse>('fetch_economic_calendar', { week, force });
  },

  async connectAccount(
    profile: Mt5AccountProfile,
    password?: string,
    options?: { forceReconnect?: boolean; updateAutostart?: boolean },
  ): Promise<SupervisorStatusDto> {
    return call<SupervisorStatusDto>('connect_mt5_account', {
      profile,
      password: password && password.length > 0 ? password : null,
      forceReconnect: options?.forceReconnect ?? false,
      updateAutostart: options?.updateAutostart ?? true,
    });
  },

  async deleteCredentials(server: string, login: string): Promise<void> {
    if (!isTauriRuntime()) return;
    await call('delete_mt5_credentials', { server, login });
  },

  async disconnectAccount(stopTerminal: boolean): Promise<void> {
    if (!isTauriRuntime()) return;
    await call('disconnect_mt5_account', { stopTerminal });
  },

  async installEa(terminalPath: string): Promise<string> {
    return call<string>('install_mt5_ea', { terminalPath });
  },

  async showMt5Window(): Promise<boolean> {
    return isTauriRuntime() ? call<boolean>('show_mt5_window') : false;
  },

  async minimizeMt5Window(): Promise<boolean> {
    return isTauriRuntime() ? call<boolean>('minimize_mt5_window') : false;
  },

  async ping(): Promise<number> {
    return call<number>('ping_mt5_bridge');
  },

  async getRiskGuards(): Promise<RiskGuardConfig | null> {
    return isTauriRuntime() ? call<RiskGuardConfig>('get_risk_guards') : null;
  },

  async updateRiskGuards(config: RiskGuardConfig): Promise<RiskGuardConfig> {
    return isTauriRuntime() ? call<RiskGuardConfig>('update_risk_guards', { config }) : config;
  },

  async getAutostart(): Promise<boolean> {
    return isTauriRuntime() ? call<boolean>('get_autostart_enabled') : false;
  },

  async setAutostart(enabled: boolean): Promise<boolean> {
    return isTauriRuntime() ? call<boolean>('set_autostart_enabled', { enabled }) : enabled;
  },

  async setCloseToTray(enabled: boolean): Promise<boolean> {
    return isTauriRuntime() ? call<boolean>('set_close_to_tray', { enabled }) : enabled;
  },

  async submitOrder(params: {
    symbol: SymbolCode;
    side: OrderSide;
    orderType: string;
    lots: number;
    entry: number;
    stopLoss: number;
    takeProfit: number;
    spreadPips: number;
    dailyDdUsedPct: number;
  }): Promise<Position> {
    const raw = await call<RawBrokerPosition>('submit_broker_order', {
      intent: {
        symbol: params.symbol,
        side: params.side,
        orderType: params.orderType,
        lots: params.lots,
        entry: params.entry,
        stopLoss: params.stopLoss,
        takeProfit: params.takeProfit,
      },
      spreadPips: params.spreadPips,
      dailyDdUsedPct: params.dailyDdUsedPct,
    });
    const mapped = mapBrokerPosition(raw);
    if (!mapped) throw new Error(`Unsupported broker symbol: ${raw.symbol}`);
    return mapped;
  },

  async modifyPosition(ticket: string, sl: number, tp: number): Promise<void> {
    await call('modify_broker_position', { ticket, sl, tp });
  },

  async closePosition(ticket: string, lots: number): Promise<void> {
    await call('close_broker_position', { ticket, lots });
  },

  async cancelOrder(ticket: string): Promise<void> {
    await call('cancel_broker_order', { ticket });
  },

  async subscribeEvents(handlers: {
    onTick: (ev: LiveTickEvent) => void;
    onAccount: (ev: LiveAccountEvent) => void;
    onPositions: (rows: Position[]) => void;
    onOrders: (rows: PendingOrder[]) => void;
    onDeals: (rows: TradeHistoryRecord[]) => void;
    onSymbols?: (catalog: BrokerSymbolsCatalog) => void;
    onLog: (ev: LiveBridgeLogEvent) => void;
    onStatus: (connected: boolean) => void;
  }): Promise<() => void> {
    if (!isTauriRuntime()) return () => {};
    const { listen } = await import('@tauri-apps/api/event');
    const unsubs = await Promise.all([
      listen<LiveTickEvent>('vexel://tick', (e) => handlers.onTick(e.payload)),
      listen<LiveAccountEvent>('vexel://account', (e) => handlers.onAccount(e.payload)),
      listen<RawBrokerPosition[]>('vexel://positions', (e) =>
        handlers.onPositions(e.payload.map(mapBrokerPosition).filter((p): p is Position => p !== null)),
      ),
      listen<RawBrokerOrder[]>('vexel://orders', (e) =>
        handlers.onOrders(e.payload.map(mapBrokerOrder).filter((o): o is PendingOrder => o !== null)),
      ),
      listen<RawBrokerDeal[]>('vexel://deals', (e) =>
        handlers.onDeals(e.payload.map(mapBrokerDeal).filter((d): d is TradeHistoryRecord => d !== null)),
      ),
      listen<BrokerSymbolsCatalog>('vexel://symbols', (e) => handlers.onSymbols?.(e.payload)),
      listen<LiveBridgeLogEvent>('vexel://bridge-log', (e) => handlers.onLog(e.payload)),
      listen<{ connected: boolean }>('vexel://bridge-status', (e) =>
        handlers.onStatus(Boolean(e.payload?.connected)),
      ),
    ]);
    return () => {
      for (const unsub of unsubs) unsub();
    };
  },
};
