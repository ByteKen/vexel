import { create } from 'zustand';
import type {
  AgentServerTelemetry,
  AgentStreamConfig,
  AgentTriggerEvent,
  AnyMarketContextSnapshot,
  GhostSetupProposal,
  SnapshotMeta,
} from '@/lib/bridge/agent-client';

const DEFAULT_CONFIG: AgentStreamConfig = {
  enabledFeeds: ['ohlcv', 'ticks', 'drawings', 'structure', 'account', 'vision'],
  onBarClose: true,
  onLevelTouch: true,
  onFill: true,
  onSpreadSpike: false,
  spreadSpikePips: 4.0,
  onBos: true,
  schemaVersion: 'v2',
};

interface AgentStore {
  context: AnyMarketContextSnapshot | null;
  telemetry: AgentServerTelemetry;
  proposedGhost: GhostSetupProposal | null;
  triggers: AgentTriggerEvent[];
  snapshotsBySymbol: Record<string, SnapshotMeta>;

  setContext: (ctx: AnyMarketContextSnapshot) => void;
  setTelemetry: (t: AgentServerTelemetry) => void;
  setConfig: (config: AgentStreamConfig) => void;
  setProposedGhost: (ghost: GhostSetupProposal | null) => void;
  pushTrigger: (ev: AgentTriggerEvent) => void;
  setLatestSnapshot: (meta: SnapshotMeta | null) => void;
}

export const useAgentStore = create<AgentStore>((set) => ({
  context: null,
  telemetry: {
    mcpUrl: 'http://127.0.0.1:7420/mcp',
    mcpListening: false,
    mcpRequests: 0,
    wsUrl: 'ws://127.0.0.1:7421/context/v1',
    wsListening: false,
    wsClients: 0,
    cachedSeries: 0,
    lastTokens: 0,
    lastBuildMs: 0,
    config: DEFAULT_CONFIG,
    activeGhost: null,
    recentTriggers: [],
  },
  proposedGhost: null,
  triggers: [],
  snapshotsBySymbol: {},

  setContext: (context) => set({ context }),
  setTelemetry: (telemetry) =>
    set((s) => ({
      telemetry,
      proposedGhost: telemetry.activeGhost ?? s.proposedGhost,
      triggers: telemetry.recentTriggers.length > 0 ? telemetry.recentTriggers : s.triggers,
    })),
  setConfig: (config) => set((s) => ({ telemetry: { ...s.telemetry, config } })),
  setProposedGhost: (proposedGhost) => set({ proposedGhost }),
  pushTrigger: (ev) =>
    set((s) => ({ triggers: [ev, ...s.triggers.filter((t) => t.id !== ev.id)].slice(0, 25) })),
  setLatestSnapshot: (meta) =>
    set((s) => {
      if (!meta) return s;
      const key = meta.symbol.trim().toUpperCase();
      if (!key) return s;
      return { snapshotsBySymbol: { ...s.snapshotsBySymbol, [key]: meta } };
    }),
}));
