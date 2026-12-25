import type {
  GhostSetupProposal,
  MarketBias,
  MarketContextSnapshot,
  TradingSession,
} from './agent-client';

export type ContextSchemaVersion = 'v1' | 'v2';
export type SwingScope = 'INTERNAL' | 'EXTERNAL';
export type StructureQuality = 'STRONG' | 'MODERATE' | 'WEAK';
export type DealingZone = 'EXTREME_DISCOUNT' | 'DISCOUNT' | 'EQUILIBRIUM' | 'PREMIUM' | 'EXTREME_PREMIUM';
export type EventMode = 'NORMAL' | 'PRE_EVENT' | 'POST_EVENT_EXPANSION';

export interface QuoteV2Dto {
  bid: number;
  ask: number;
  mid: number;
  spread: number;
  spreadPips: number;
  spreadToAtrPct?: number;
  tsMs: number;
}

export interface RegimeSnapshotDto {
  state: string;
  trendState: string;
  efficiencyRatio20: number;
  atr14: number | null;
  atrPercentile60: number;
  volumeRatio: number;
  session: TradingSession;
  tradabilityFlags: string[];
}

export interface MacroEventDetailDto {
  name: string;
  currency: string;
  minutesUntil?: number;
  minutesSince?: number;
  forecast?: string;
  previous?: string;
  eventBarHigh?: number;
  eventBarLow?: number;
  reactionPattern?: string;
}

export interface EventContextDto {
  mode: EventMode;
  nextHighImpact: MacroEventDetailDto | null;
  recentHighImpact: MacroEventDetailDto | null;
  preEventRange?: [number, number];
}

export interface HtfTimeframeSummaryDto {
  dataReady: boolean;
  bias: MarketBias;
  rangeLow?: number;
  rangeHigh?: number;
  pricePosPct?: number;
  zone?: DealingZone;
}

export interface HtfSummaryDto {
  '1D': HtfTimeframeSummaryDto;
  '4H': HtfTimeframeSummaryDto;
  '1H': HtfTimeframeSummaryDto;
  '15m': HtfTimeframeSummaryDto;
}

export interface SessionRangeDto {
  high: number;
  low: number;
  highStatus: string;
  lowStatus: string;
}

export interface SessionsSnapshotDto {
  pdh?: number;
  pdl?: number;
  pdhStatus?: string;
  pdlStatus?: string;
  pwh?: number;
  pwl?: number;
  dailyOpen?: number;
  weeklyOpen?: number;
  asia?: SessionRangeDto;
  london?: SessionRangeDto;
  ny?: SessionRangeDto;
  vwapSession: number;
  ema21: number;
}

export interface DealingRangeDto {
  low: number;
  high: number;
  equilibrium: number;
  pricePosPct: number;
  zone: DealingZone;
}

export interface StructureEventV2Dto {
  id: string;
  kind: 'BOS' | 'CHOCH';
  scope: SwingScope;
  direction: 'UP' | 'DOWN';
  level: number;
  closePrice: number;
  time: number;
  breakMarginAtr: number;
  displacementAtr: number;
  closeStrength: number;
  volumeRatio: number;
  quality: StructureQuality;
  notes?: string[];
}

export interface SwingV2Dto {
  id: string;
  scope: SwingScope;
  kind: 'HIGH' | 'LOW';
  label: string;
  time: number;
  price: number;
}

export interface StructureV2Dto {
  bias: MarketBias;
  barCount: number;
  dealingRange?: DealingRangeDto;
  lastExternalEvent: StructureEventV2Dto | null;
  lastInternalEvent: StructureEventV2Dto | null;
  swings: SwingV2Dto[];
}

export interface FvgPoiDto {
  id: string;
  side: 'BULLISH' | 'BEARISH';
  low: number;
  high: number;
  ce: number;
  sizeAtr: number;
  status: 'UNMITIGATED' | 'PARTIAL' | 'INVERTED';
  filledPct: number;
  remainingLow: number;
  remainingHigh: number;
  time: number;
}

export interface OrderBlockPoiDto {
  id: string;
  side: 'BULLISH' | 'BEARISH';
  low: number;
  high: number;
  status: 'UNMITIGATED' | 'BREAKER';
  linkedBreakId: string;
  time: number;
}

export interface LiquidityPoolPoiDto {
  id: string;
  kind: 'EQH' | 'EQL';
  side: 'BSL' | 'SSL';
  level: number;
  clusterRange: [number, number];
  touches: number;
  status: 'INTACT' | 'SWEPT' | 'SWEPT_AND_BROKEN';
  firstTouchTime?: number;
  lastTouchTime: number;
}

export interface SweepPoiDto {
  id: string;
  kind: string;
  level: number;
  wickExtreme: number;
  penetrationAtr: number;
  rejectionCloseStrength: number;
  barsAgo: number;
  time: number;
}

export interface PoisSnapshotDto {
  fvgs: FvgPoiDto[];
  orderBlocks: OrderBlockPoiDto[];
  liquidityPools: LiquidityPoolPoiDto[];
  recentSweeps: SweepPoiDto[];
}

export type CompactBarTuple = [number, number, number, number, number, number];

export interface MarketStatusSnapshotDto {
  isOpen: boolean;
  state: 'OPEN_LIVE' | 'CLOSED_WEEKEND' | 'CLOSED_OR_STALE' | 'STALE_FEED' | 'DISCONNECTED' | string;
  dayOfWeekUtc: string;
  nowUtc: string;
  lastQuoteAgeSec?: number;
  lastBarAgeSec?: number;
  summary: string;
}

export interface MarketContextV2Snapshot {
  schema: 'tavi.market_context.v2';
  tsUtc: string;
  symbol: string;
  timeframe: string;
  dataReady: boolean;
  error?: string;
  connected: boolean;
  mt5BridgeRttMs: number;
  executionMode: string;
  estimatedTokens: number;
  buildMs: number;
  marketStatus?: MarketStatusSnapshotDto;
  quote?: QuoteV2Dto;
  regime?: RegimeSnapshotDto;
  eventContext?: EventContextDto;
  htfSummary?: HtfSummaryDto;
  sessions?: SessionsSnapshotDto;
  structure?: StructureV2Dto;
  pois?: PoisSnapshotDto;
  recentBarsColumns?: [string, string, string, string, string, string];
  recentBars?: CompactBarTuple[];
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

export type AnyMarketContextSnapshot = MarketContextSnapshot | MarketContextV2Snapshot;
