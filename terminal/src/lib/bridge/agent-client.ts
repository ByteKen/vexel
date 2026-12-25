import { isTauriRuntime } from './mt5-client';
import type {
  AgentServerTelemetry,
  AgentStreamConfig,
  AgentTriggerEvent,
  GhostSetupProposal,
  ScriptValidateReqPayload,
  SnapshotMeta,
} from './agent-client.types';
import type { AnyMarketContextSnapshot, ContextSchemaVersion } from './agent-context-v2.types';
import type { AiChartPlan } from './ai-chart-plan.types';
import type { OrderSide, SymbolCode, Timeframe } from '@/lib/market/market.types';

export type * from './agent-client.types';
export type * from './agent-context-v2.types';
export type { AiChartPlan } from './ai-chart-plan.types';
export { isMarketContextV2, toOverlayStructure } from './agent-context-utils';

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(cmd, args);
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

  async submitScriptValidation(reqId: string, result: unknown): Promise<boolean> {
    if (!isTauriRuntime()) return false;
    return call<boolean>('submit_script_validation', { reqId, result });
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
    onScriptValidateReq?: (req: ScriptValidateReqPayload) => void;
  }): Promise<() => void> {
    if (!isTauriRuntime()) return () => {};
    const { listen } = await import('@tauri-apps/api/event');
    const unsubs = await Promise.all([
      listen<GhostSetupProposal | null>('tavi://ghost-setup', (e) => handlers.onGhost(e.payload)),
      listen<AiChartPlan | null>('tavi://ai-chart-plan', (e) => handlers.onChartPlan?.(e.payload)),
      listen<AgentTriggerEvent>('tavi://agent-trigger', (e) => handlers.onTrigger(e.payload)),
      listen<{ reqId: string; symbol?: string | null }>('tavi://snapshot-req', (e) => handlers.onSnapshotReq(e.payload)),
      listen<ScriptValidateReqPayload>('tavi://script-validate-req', (e) => handlers.onScriptValidateReq?.(e.payload)),
    ]);
    return () => {
      for (const fn of unsubs) fn();
    };
  },
};
