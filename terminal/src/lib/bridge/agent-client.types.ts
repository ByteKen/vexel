import type { ContextSchemaVersion } from './agent-context-v2.types';
import type { Bar, OrderSide, SymbolCode } from '@/lib/market/market.types';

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

export interface ScriptValidateReqPayload {
  reqId: string;
  code: string;
  symbol: string;
  timeframe: string;
  runBacktest: boolean;
  maxBars?: number | null;
  sizingMode?: 'lots' | 'risk' | 'units' | null;
  riskPct?: number | null;
  spreadPips?: number | null;
  oosPct?: number | null;
  runStressTest?: boolean;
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
