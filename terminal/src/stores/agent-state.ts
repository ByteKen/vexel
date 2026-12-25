import { create } from 'zustand';
import {
  buildRevealEntries,
  computeRevealTotalMs,
} from '@/components/features/chart/primitives/drawing-reveal-utils';
import type {
  AgentServerTelemetry,
  AgentStreamConfig,
  AgentTriggerEvent,
  AiChartPlan,
  AnyMarketContextSnapshot,
  GhostSetupProposal,
  SnapshotMeta,
} from '@/lib/bridge/agent-client';
import type { DrawingItem } from '@/lib/drawings/drawing.types';
import type { DrawingRevealEntry, DrawingRevealState } from '@/components/features/chart/primitives/drawing-reveal-utils';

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
  ghostModalOpen: boolean;
  lastModalGhostId: string | null;
  activeChartPlan: AiChartPlan | null;
  activePlanDrawingIds: string[];
  planReveal: DrawingRevealState | null;
  revealSeq: number;
  triggers: AgentTriggerEvent[];
  snapshotsBySymbol: Record<string, SnapshotMeta>;

  setContext: (ctx: AnyMarketContextSnapshot) => void;
  setTelemetry: (t: AgentServerTelemetry) => void;
  setConfig: (config: AgentStreamConfig) => void;
  setProposedGhost: (ghost: GhostSetupProposal | null) => void;
  receiveGhostProposal: (ghost: GhostSetupProposal | null) => void;
  openGhostModal: () => void;
  closeGhostModal: () => void;
  setActiveChartPlan: (
    plan: AiChartPlan | null,
    drawingIds?: string[],
    revealEntries?: Record<string, DrawingRevealEntry>,
  ) => void;
  replayChartPlan: (liveItems?: readonly DrawingItem[]) => void;
  finishReveal: () => void;
  detachChartPlan: () => void;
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
  ghostModalOpen: false,
  lastModalGhostId: null,
  activeChartPlan: null,
  activePlanDrawingIds: [],
  planReveal: null,
  revealSeq: 0,
  triggers: [],
  snapshotsBySymbol: {},

  setContext: (context) => set({ context }),
  setTelemetry: (telemetry) =>
    set((s) => {
      const incoming = telemetry.activeGhost;
      const shouldPopup = Boolean(incoming && incoming.source !== 'ai-chat' && incoming.id !== s.lastModalGhostId);
      return {
        telemetry,
        proposedGhost: incoming ?? s.proposedGhost,
        ghostModalOpen: shouldPopup ? true : s.ghostModalOpen,
        lastModalGhostId: shouldPopup && incoming ? incoming.id : s.lastModalGhostId,
        triggers: telemetry.recentTriggers.length > 0 ? telemetry.recentTriggers : s.triggers,
      };
    }),
  setConfig: (config) => set((s) => ({ telemetry: { ...s.telemetry, config } })),
  setProposedGhost: (proposedGhost) =>
    set((s) => ({ proposedGhost, ghostModalOpen: proposedGhost ? s.ghostModalOpen : false })),
  receiveGhostProposal: (ghost) =>
    set((s) => {
      if (!ghost) return { proposedGhost: null, ghostModalOpen: false };
      const shouldPopup = ghost.source !== 'ai-chat' && ghost.id !== s.lastModalGhostId;
      return {
        proposedGhost: ghost,
        ghostModalOpen: shouldPopup ? true : s.ghostModalOpen,
        lastModalGhostId: shouldPopup ? ghost.id : s.lastModalGhostId,
      };
    }),
  openGhostModal: () => set((s) => (s.proposedGhost ? { ghostModalOpen: true } : s)),
  closeGhostModal: () => set({ ghostModalOpen: false }),
  setActiveChartPlan: (activeChartPlan, drawingIds, revealEntries) =>
    set((s) => {
      if (!activeChartPlan) {
        return { activeChartPlan: null, activePlanDrawingIds: [], planReveal: null };
      }
      const seq = s.revealSeq + 1;
      return {
        activeChartPlan,
        activePlanDrawingIds: drawingIds ?? s.activePlanDrawingIds,
        revealSeq: seq,
        planReveal: revealEntries
          ? {
              seq,
              startedAtMs: typeof performance !== 'undefined' ? performance.now() : Date.now(),
              entries: revealEntries,
              totalMs: computeRevealTotalMs(revealEntries),
            }
          : s.planReveal,
      };
    }),
  replayChartPlan: (liveItems) =>
    set((s) => {
      const entries = liveItems && liveItems.length > 0 ? buildRevealEntries(liveItems) : s.planReveal?.entries;
      if (!entries) return s;
      const seq = s.revealSeq + 1;
      return {
        revealSeq: seq,
        planReveal: {
          seq,
          startedAtMs: typeof performance !== 'undefined' ? performance.now() : Date.now(),
          entries,
          totalMs: computeRevealTotalMs(entries),
        },
      };
    }),
  finishReveal: () => set((s) => (s.planReveal ? { planReveal: null } : s)),
  detachChartPlan: () => set({ activeChartPlan: null, activePlanDrawingIds: [], planReveal: null }),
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
