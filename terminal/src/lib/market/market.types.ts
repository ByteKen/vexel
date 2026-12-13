export type SymbolCode = string;

export type PresetTimeframe =
  | '1m' | '2m' | '3m' | '4m' | '5m' | '6m' | '10m' | '12m' | '15m' | '20m' | '30m' | '45m'
  | '1H' | '2H' | '3H' | '4H' | '6H' | '8H' | '12H'
  | '1D' | '1W' | '1M';

export type Timeframe = PresetTimeframe | (string & {});

export type OrderSide = 'LONG' | 'SHORT';

export type OrderType = 'MARKET' | 'LIMIT' | 'STOP';

export type SettingsModalTab = 'appearance' | 'workspace' | 'ai' | 'mcp' | 'shortcuts' | 'about';

export type RightDockTab = 'trade' | 'watchlist' | 'agent';

export type BlotterTab = 'positions' | 'pending' | 'history' | 'journal' | 'economic' | 'script' | 'backtest' | 'mt5-log';

export type ChartPanMode = 'fixed' | 'free';

export type DrawingToolId =
  | 'crosshair'
  | 'trendline'
  | 'ray'
  | 'extended-line'
  | 'horizontal'
  | 'horizontal-ray'
  | 'vertical'
  | 'cross-line'
  | 'parallel-channel'
  | 'arrow'
  | 'arrow-marker'
  | 'arrow-mark-up'
  | 'arrow-mark-down'
  | 'fib'
  | 'fib-extension'
  | 'fib-channel'
  | 'fib-time-zone'
  | 'fib-speed-fan'
  | 'fib-trend-time'
  | 'fib-circles'
  | 'fib-spiral'
  | 'fib-arcs'
  | 'fib-wedge'
  | 'pitchfan'
  | 'gann-box'
  | 'gann-square-fixed'
  | 'gann-square'
  | 'gann-fan'
  | 'rectangle'
  | 'rotated-rectangle'
  | 'path'
  | 'circle'
  | 'ellipse'
  | 'polyline'
  | 'triangle'
  | 'arc'
  | 'curve'
  | 'double-curve'
  | 'order-block'
  | 'fvg'
  | 'long-position'
  | 'short-position'
  | 'position-rr'
  | 'forecast'
  | 'bars-pattern'
  | 'ghost-feed'
  | 'sector'
  | 'anchored-vwap'
  | 'frvp'
  | 'anchored-vp'
  | 'price-range'
  | 'date-range'
  | 'date-price-range'
  | 'brush'
  | 'highlighter'
  | 'text'
  | 'callout'
  | 'emoji'
  | 'measure';

export interface SymbolSpec {
  code: SymbolCode;
  name: string;
  category: string;
  precision: number;
  pipSize: number;
  pipValuePerLot: number;
  marginPerLot: number;
}

export interface Bar {
  time: number; // UTC unix seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface Quote {
  symbol: SymbolCode;
  bid: number;
  ask: number;
  mid: number;
  spreadPips: number;
  timestampMs: number;
  bar: Bar;
  change: number;
  changePct: number;
  ema21: number;
  vwap: number;
}

export interface Position {
  id: string;
  symbol: SymbolCode;
  side: OrderSide;
  lots: number;
  entry: number;
  sl: number;
  tp: number;
  openedAtUtc: string;
  riskUsd: number;
  profit?: number;
}

export interface PendingOrder {
  id: string;
  symbol: SymbolCode;
  side: OrderSide;
  orderType: Exclude<OrderType, 'MARKET'>;
  lots: number;
  price: number;
  sl: number;
  tp: number;
  createdAtUtc: string;
}

export interface BridgeLogEntry {
  id: string;
  tsUtc: string;
  level: 'INFO' | 'FILL' | 'WARN';
  message: string;
  rttMs?: number;
}

export type TransportKind = 'NAMED_PIPE' | 'LOCAL_TCP';

export interface RiskGuardConfig {
  maxLots: number;
  maxSpreadPips: number;
  spreadGuardEnabled?: boolean;
  maxDailyDrawdownPct: number;
  requireConfirmation: boolean;
}

export interface Mt5TerminalInfo {
  executablePath: string;
  metaeditorPath?: string | null;
  isPortable?: boolean;
  dataDir: string | null;
  eaInstalled: boolean;
  detected: boolean;
  savedLogin?: string | null;
  savedServer?: string | null;
  knownServers?: string[];
}

export interface BridgeStatus {
  connected: boolean;
  transport: string;
  rttMs: number;
  p99RttMs: number;
  recentRtts: number[];
  ticksPerSec: number;
  accountLabel: string;
  serverName: string;
  eaVersion?: string | null;
  bundledEaVersion?: string;
  supervisorState: string;
  supervisorError?: string | null;
  managedPid?: number | null;
}

export interface AgentContextChip {
  id: string;
  label: string;
  tokens: number;
  enabled: boolean;
}

export interface Mt5AccountProfile {
  login: string;
  server: string;
  accountType?: 'DEMO' | 'PROP' | 'LIVE';
  terminalPath: string;
  transport: TransportKind;
  autoStartOnBoot: boolean;
  isolatedPortable: boolean;
}
