import { isTauriRuntime } from './mt5-client';
import type { AiChartPlan } from './ai-chart-plan.types';
import type { AnyMarketContextSnapshot, ContextSchemaVersion } from './agent-context-v2.types';
import type { Bar, OrderSide, SymbolCode, Timeframe } from '@/lib/market/market.types';

export type * from './agent-context-v2.types';
export type { AiChartPlan } from './ai-chart-plan.types';
export { isMarketContextV2, toOverlayStructure } from './agent-context-utils';

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(cmd, args);
}

export type MarketBias = 'BULLISH' | 'BEARISH' | 'RANGING' | 'UNKNOWN';
export type TradingSession = 'ASIA' | 'LONDON' | 'LDN_NY_OVERLAP' | 'NEW_YORK' | 'ROLLOVER';

export interface SwingPointDto {
  kind: 'HIGH' | 'LOW';
  time: number;
  price: number;
}

export interface StructureBreakDto {
  kind: 'BOS' | 'CHOCH';
  direction: 'UP' | 'DOWN';
  level: number;
  closePrice: number;
  time: number;
}

export interface LiquiditySweepDto {
  kind: string;
  level: number;
  wickExtreme: number;
  closePrice: number;
  time: number;
}

export interface DerivedStructureDto {
  bias: MarketBias;
  session: TradingSession;
  barCount: number;
  atr14: number;
  ema21: number;
  vwapSession: number;
  pdh: number | null;
  pdl: number | null;
  sessionHigh: number | null;
  sessionLow: number | null;
  lastBos: StructureBreakDto | null;
  lastChoch: StructureBreakDto | null;
  recentSwings: SwingPointDto[];
  sweeps: LiquiditySweepDto[];
}

export interface GhostSetupProposal {
  id: string;
  symbol: SymbolCode;
  side: OrderSide;
  orderType: 'LIMIT' | 'STOP' | 'MARKET';
  entry: number;
  sl: number;
  tp: number;
  lots: number;
  riskReward: number;
  rationale: string;
  source: string;
  createdAtUtc: string;
  citedIds?: string[];
  groundingVerified?: boolean;
}

export interface AgentStreamConfig {
  enabledFeeds: string[];
  onBarClose: boolean;
  onLevelTouch: boolean;
  onFill: boolean;
  onSpreadSpike: boolean;
  spreadSpikePips: number;
  onBos: boolean;
  schemaVersion?: ContextSchemaVersion;
}

export interface AgentTriggerEvent {
  id: string;
  trigger: string;
  symbol: string;
  timeframe: string;
  summary: string;
  tsUtc: string;
  detail: unknown;
}

export interface SnapshotMeta {
  symbol: string;
  timeframe: string;
  width: number;
  height: number;
  bytes: number;
  capturedAtUtc: string;
  savedPath: string | null;
  dataUrl: string;
}

export interface MarketContextSnapshot {
  schema: string;
  tsUtc: string;
  symbol: string;
  timeframe: string;
  dataReady?: boolean;
  error?: string;
  connected: boolean;
  mt5BridgeRttMs: number;
  executionMode: string;
  estimatedTokens: number;
  buildMs: number;
  quote?: { bid: number; ask: number; mid: number; spreadPips: number; tsMs: number };
  recentBars?: Bar[];
  structure?: DerivedStructureDto;
  pinnedDrawings?: unknown[];
  accountExposure?: {
    login: string;
    server: string;
    balance: number;
    equity: number;
    freeMargin: number;
    openPositions: number;
    totalLots: number;
  };
  proposedGhost?: GhostSetupProposal;
  snapshotAvailable?: boolean;
}

export interface AgentServerTelemetry {
  mcpUrl: string;
  mcpListening: boolean;
  mcpRequests: number;
  wsUrl: string;
  wsListening: boolean;
  wsClients: number;
  cachedSeries: number;
  lastTokens: number;
  lastBuildMs: number;
  config: AgentStreamConfig;
  activeGhost: GhostSetupProposal | null;
  recentTriggers: AgentTriggerEvent[];
}

export const agentClient = {
  isNative: isTauriRuntime,

  async getContext(
    symbol: SymbolCode,
    timeframe: Timeframe,
    feeds?: string[],
    schemaVersion?: ContextSchemaVersion,
    brokerOffsetSec?: number | null,
  ): Promise<AnyMarketContextSnapshot | null> {
    if (!isTauriRuntime()) return null;
    return call<AnyMarketContextSnapshot>('get_market_context', {
      symbol, timeframe, feeds: feeds ?? null, schemaVersion: schemaVersion ?? null, brokerOffsetSec: brokerOffsetSec ?? null,
    });
  },

  async getTelemetry(): Promise<AgentServerTelemetry | null> {
    if (!isTauriRuntime()) return null;
    return call<AgentServerTelemetry>('get_agent_telemetry');
  },

  async updateConfig(config: AgentStreamConfig): Promise<AgentStreamConfig> {
    if (!isTauriRuntime()) return config;
    return call<AgentStreamConfig>('update_agent_config', { config });
  },

  async proposeGhost(input: {
    symbol: SymbolCode;
    side: OrderSide;
    orderType?: 'LIMIT' | 'STOP';
    entry: number;
    sl: number;
    tp: number;
    lots?: number;
    rationale?: string;
    source?: string;
    citedIds?: string[];
  }): Promise<GhostSetupProposal> {
    return call<GhostSetupProposal>('propose_ghost_setup', { input });
  },

  async clearGhost(): Promise<void> {
    if (!isTauriRuntime()) return;
    await call('clear_ghost_setup');
  },

  async clearAiChartPlan(): Promise<void> {
    if (!isTauriRuntime()) return;
    await call('clear_ai_chart_plan');
  },

  async submitSnapshot(params: {
    reqId?: string | null;
    symbol: string;
    timeframe: string;
    dataUrl: string;
    width: number;
    height: number;
  }): Promise<SnapshotMeta | null> {
    if (!isTauriRuntime()) return null;
    return call<SnapshotMeta>('submit_chart_snapshot', {
      reqId: params.reqId ?? null,
      symbol: params.symbol,
      timeframe: params.timeframe,
      dataUrl: params.dataUrl,
      width: params.width,
      height: params.height,
    });
  },

  async getLatestSnapshot(symbol?: string): Promise<SnapshotMeta | null> {
    if (!isTauriRuntime()) return null;
    return call<SnapshotMeta | null>('get_latest_snapshot', { symbol: symbol ?? null });
  },

  async emitTestTrigger(symbol: SymbolCode, timeframe: Timeframe): Promise<void> {
    if (!isTauriRuntime()) return;
    await call('emit_test_trigger', { symbol, timeframe });
  },

  async subscribeEvents(handlers: {
    onGhost: (ghost: GhostSetupProposal | null) => void;
    onChartPlan?: (plan: AiChartPlan | null) => void;
    onTrigger: (ev: AgentTriggerEvent) => void;
    onSnapshotReq: (req: { reqId: string; symbol?: string | null }) => void;
  }): Promise<() => void> {
    if (!isTauriRuntime()) return () => {};
    const { listen } = await import('@tauri-apps/api/event');
    const unsubs = await Promise.all([
      listen<GhostSetupProposal | null>('vexel://ghost-setup', (e) => handlers.onGhost(e.payload)),
      listen<AiChartPlan | null>('vexel://ai-chart-plan', (e) => handlers.onChartPlan?.(e.payload)),
      listen<AgentTriggerEvent>('vexel://agent-trigger', (e) => handlers.onTrigger(e.payload)),
      listen<{ reqId: string; symbol?: string | null }>('vexel://snapshot-req', (e) => handlers.onSnapshotReq(e.payload)),
    ]);
    return () => {
      for (const fn of unsubs) fn();
    };
  },
};
