import { defaultMt5Transport } from '@/lib/platform';
import type { JournalEntry, TradeHistoryRecord } from '@/lib/drawings/drawing.types';
import type {
  AgentContextChip,
  BridgeLogEntry,
  BridgeStatus,
  Mt5AccountProfile,
  PendingOrder,
  Position,
  RiskGuardConfig,
} from '@/lib/market/market.types';

export const INITIAL_POSITIONS: Position[] = [];

export const INITIAL_PENDING_ORDERS: PendingOrder[] = [];

export const INITIAL_BRIDGE_LOGS: BridgeLogEntry[] = [
  {
    id: 'l-init',
    tsUtc: new Date().toISOString().slice(11, 19),
    level: 'INFO',
    message: 'Waiting for MetaTrader 5 bridge connection…',
  },
];

export const INITIAL_CONTEXT_CHIPS: AgentContextChip[] = [
  { id: 'bars', label: '300 Bars (MT5 Raw)', tokens: 780, enabled: true },
  { id: 'drawings', label: 'Pinned Drawings', tokens: 240, enabled: true },
  { id: 'structure', label: 'Structure (BOS/Swings)', tokens: 320, enabled: true },
  { id: 'positions', label: 'MT5 Positions', tokens: 160, enabled: true },
  { id: 'snapshot', label: 'Chart Snapshot PNG', tokens: 340, enabled: true },
  { id: 'calendar', label: 'Econ Calendar', tokens: 210, enabled: false },
  { id: 'dom', label: 'DOM Depth', tokens: 490, enabled: false },
];

export const INITIAL_BRIDGE_STATUS: BridgeStatus = {
  connected: false,
  transport: 'disconnected',
  rttMs: 0,
  p99RttMs: 0,
  recentRtts: [],
  ticksPerSec: 0,
  accountLabel: 'Not connected',
  serverName: 'MT5 offline',
  eaVersion: null,
  supervisorState: 'STOPPED',
  supervisorError: null,
  managedPid: null,
};

export const INITIAL_MT5_PROFILE: Mt5AccountProfile = {
  login: '',
  server: '',
  terminalPath: '',
  transport: defaultMt5Transport(),
  autoStartOnBoot: true,
  isolatedPortable: false,
};

export const INITIAL_RISK_GUARDS: RiskGuardConfig = {
  maxLots: 10.0,
  maxSpreadPips: 50.0,
  spreadGuardEnabled: true,
  maxDailyDrawdownPct: 3.0,
  requireConfirmation: false,
};

export const INITIAL_TRADE_HISTORY: TradeHistoryRecord[] = [];

export const INITIAL_JOURNAL_ENTRIES: JournalEntry[] = [];
