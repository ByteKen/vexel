import { create } from 'zustand';
import { getMarketDataset } from '@/hooks/use-market-stream';
import { alignCriteriaToStressRule, resolvePropFirmRuleForGoal } from '@/lib/backtest/backtest-loop-criteria';
import { invokeCancelBacktestLoop, runAutonomousBacktestLoop } from '@/lib/backtest/backtest-loop-runner';
import { formatLoopFollowUpMarkdown } from '@/lib/backtest/backtest-loop-summary';
import { formatLoopCompletionStatus } from '@/lib/backtest/backtest-loop-telemetry';
import { DEFAULT_LOOP_CONFIG, DEFAULT_LOOP_CRITERIA } from '@/lib/backtest/backtest-loop.types';
import { sliceBarsForBacktestConfig } from '@/lib/backtest/backtest-metrics';
import { DEFAULT_PROP_FIRM_PRESETS } from '@/lib/backtest/backtest-stress-fallback';
import { clearLiveThought, pushLiveThoughtChunk } from '@/lib/chat/chat-thought-preview';
import { useBacktestStore } from './backtest-state';
import { CUSTOM_RULE_ID, useBacktestStressStore } from './backtest-stress-state';
import { useChatStore } from './chat-state';
import { useWorkspaceStore } from './workspace-state';
import type { LoopAttemptRecord, LoopConfig, LoopCriterionRule, LoopPhase, LoopStopReason } from '@/lib/backtest/backtest-loop.types';
import type { PropFirmRule } from '@/lib/backtest/backtest-stress.types';
import type { BacktestConfig } from '@/lib/backtest/backtest.types';
import type { ChatLoopLaunchPayload } from '@/lib/chat/chat.types';
import type { Bar, SymbolCode, Timeframe } from '@/lib/market/market.types';

interface StartLoopParams {
  symbol: SymbolCode;
  timeframe: Timeframe;
  bars: readonly Bar[];
  baseConfig: BacktestConfig;
  aiReady: boolean;
  optimizeScript?: { name: string; code: string } | null;
}

interface BacktestLoopStore {
  phase: LoopPhase;
  config: LoopConfig;
  attempts: LoopAttemptRecord[];
  winners: LoopAttemptRecord[];
  statusText: string;
  startedAtMs: number | null;
  elapsedMs: number;
  error: string | null;
  runSymbol: SymbolCode | null;
  runTimeframe: Timeframe | null;
  runBarCount: number;
  plannedTotal: number | null;
  stopReason: LoopStopReason;
  activeStressRule: PropFirmRule;
  linkedChatRequestId: string | null;
  focusBacktestTabSeq: number;
  focusOverviewTabSeq: number;

  isAiLoopRunning: () => boolean;
  isLinkedChatLoop: (requestId: string | null) => boolean;
  launchFromTool: (payload: ChatLoopLaunchPayload, aiReady: boolean, chatRequestId?: string | null) => Promise<void>;
  requestBacktestLoopTab: () => void;
  requestBacktestOverviewTab: () => void;
  updateConfig: (patch: Partial<LoopConfig>) => void;
  setCriteria: (criteria: LoopCriterionRule[]) => void;
  resetToWizard: () => void;
  stopLoop: () => void;
  startLoop: (params: StartLoopParams) => Promise<void>;
}

let activeLoopSeq = 0;

function pickSelectedStressRule(goal = ''): PropFirmRule {
  const s = useBacktestStressStore.getState();
  const selected = s.selectedRuleId === CUSTOM_RULE_ID
    ? s.customRule
    : (s.presets.find((r) => r.id === s.selectedRuleId) ?? s.presets[0] ?? DEFAULT_PROP_FIRM_PRESETS[0]);
  return resolvePropFirmRuleForGoal(goal, selected, s.presets);
}

export const useBacktestLoopStore = create<BacktestLoopStore>((set, get) => {
  const finalizeLinkedChat = (stopReason: LoopStopReason, runErr: string | null, elapsedMs: number) => {
    const cur = get();
    const reqId = cur.linkedChatRequestId;
    if (!reqId) return;
    set({ linkedChatRequestId: null });
    clearLiveThought(reqId);
    const md = formatLoopFollowUpMarkdown({
      symbol: cur.runSymbol ?? useWorkspaceStore.getState().symbol,
      timeframe: cur.runTimeframe ?? useWorkspaceStore.getState().timeframe,
      barCount: cur.runBarCount, elapsedMs, config: cur.config,
      attempts: cur.attempts, winners: cur.winners, stopReason, error: runErr,
    });
    useChatStore.getState().finishLoopChatTurn(reqId, {
      content: md, elapsedMs, stopped: stopReason === 'user_stopped', error: stopReason === 'ai_error' ? runErr : null,
    });
  };

  const executeLoopRun = async (params: StartLoopParams & { seq: number; chatRequestId: string | null }) => {
    const { seq, symbol, timeframe, bars, baseConfig, aiReady, chatRequestId, optimizeScript } = params;
    const isOpt = Boolean(optimizeScript);
    const cfg: LoopConfig = { ...get().config, mode: isOpt ? 'script_optimize' : 'ai_discovery' };
    const startedAtMs = get().startedAtMs ?? Date.now();

    if (bars.length < 120) {
      const errMsg = `Only ${bars.length} candles loaded — load at least 120 bars (or import CSV) in Backtest first.`;
      set({ phase: 'done', stopReason: 'ai_error', statusText: 'Waiting for chart history.', error: errMsg, runBarCount: bars.length });
      if (chatRequestId) finalizeLinkedChat('ai_error', errMsg, Date.now() - startedAtMs);
      return;
    }

    set({
      phase: 'running', config: cfg, attempts: [], winners: [], startedAtMs, elapsedMs: 0, error: null,
      runSymbol: symbol, runTimeframe: timeframe, runBarCount: bars.length, plannedTotal: null, stopReason: null,
      statusText: isOpt && optimizeScript ? `Optimizing "${optimizeScript.name}" parameters across IS/OOS…` : 'AI Quant designing strategy #1…',
    });

    const stressRule = get().activeStressRule;
    const { stopReason, error: runErr } = await runAutonomousBacktestLoop({
      seq, symbol, timeframe, bars, baseConfig, config: cfg, aiReady, stressRule, chatRequestId, optimizeScript,
      isCancelled: () => seq !== activeLoopSeq,
      onPlannedTotal: (plannedTotal) => set({ plannedTotal }),
      onStatus: (statusText) => set({ statusText, elapsedMs: Date.now() - startedAtMs }),
      onActivity: chatRequestId ? (patch) => useChatStore.getState().upsertLoopActivityStep(chatRequestId, patch) : undefined,
      onThought: chatRequestId
        ? (mode, text, reset) => {
            if (!text && reset) clearLiveThought(chatRequestId);
            else if (text) pushLiveThoughtChunk(chatRequestId, mode, text, Boolean(reset));
          }
        : undefined,
      onAttempt: (record) => {
        set((s) => {
          const attempts = [...s.attempts, record];
          const winners = record.reachedGate === 4
            ? [...s.winners, record]
                .sort((a, b) => b.oosHoldUpScore - a.oosHoldUpScore || (b.oosMetrics?.profitFactor ?? 0) - (a.oosMetrics?.profitFactor ?? 0))
                .slice(0, 12)
            : s.winners;
          return { attempts, winners, elapsedMs: Date.now() - startedAtMs };
        });
      },
    });

    if (seq !== activeLoopSeq) return;
    const finalElapsed = Date.now() - startedAtMs;
    const cur = get();
    const statusText = formatLoopCompletionStatus(stopReason, cfg, cur.attempts.length, cur.winners.length, runErr);
    set({ phase: 'done', stopReason, error: runErr, elapsedMs: finalElapsed, statusText });

    if (cur.linkedChatRequestId) {
      finalizeLinkedChat(stopReason, runErr, finalElapsed);
    }
    useWorkspaceStore.getState().appendBridgeLog('INFO', `Backtest Loop finished (${symbol} ${timeframe}): ${cur.attempts.length} tested, ${cur.winners.length} passed OOS${runErr ? ` · ${runErr}` : ''}.`);
  };

  return {
    phase: 'wizard',
    config: { ...DEFAULT_LOOP_CONFIG, criteria: DEFAULT_LOOP_CRITERIA.map((c) => ({ ...c })) },
    attempts: [], winners: [], statusText: '', startedAtMs: null, elapsedMs: 0, error: null,
    runSymbol: null, runTimeframe: null, runBarCount: 0, plannedTotal: null, stopReason: null,
    activeStressRule: DEFAULT_PROP_FIRM_PRESETS[0],
    linkedChatRequestId: null, focusBacktestTabSeq: 0, focusOverviewTabSeq: 0,

    isAiLoopRunning: () => get().phase === 'running' && get().config.mode === 'ai_discovery',
    isLinkedChatLoop: (reqId) => Boolean(reqId && get().phase === 'running' && get().linkedChatRequestId === reqId),
    requestBacktestLoopTab: () => set((s) => ({ focusBacktestTabSeq: s.focusBacktestTabSeq + 1 })),
    requestBacktestOverviewTab: () => set((s) => ({ focusOverviewTabSeq: s.focusOverviewTabSeq + 1 })),
    updateConfig: (patch) => set((s) => ({ config: { ...s.config, ...patch } })),
    setCriteria: (criteria) => set((s) => ({ config: { ...s.config, criteria } })),

    launchFromTool: async (payload, aiReady, chatRequestId = null) => {
      if (get().phase === 'running') {
        if (chatRequestId && get().linkedChatRequestId === chatRequestId) return;
        if (chatRequestId) {
          useChatStore.getState().finishLoopChatTurn(chatRequestId, {
            content: 'A Backtest Loop is already running. Open **Backtest → Loop** or click **Stop** before starting another.',
            elapsedMs: 0,
          });
        }
        return;
      }

      const seq = ++activeLoopSeq;
      const ws = useWorkspaceStore.getState();
      const symbol = (ws.symbol || payload.symbol) as SymbolCode;
      const timeframe = (ws.timeframe || payload.timeframe) as Timeframe;
      const startedAtMs = Date.now();
      const stressRule = pickSelectedStressRule(payload.goal);
      const rawCriteria = payload.criteria.length > 0 ? payload.criteria : DEFAULT_LOOP_CRITERIA.map((c) => ({ ...c }));
      const criteria = alignCriteriaToStressRule(rawCriteria, payload.goal, stressRule);

      set({
        phase: 'running', linkedChatRequestId: chatRequestId, activeStressRule: stressRule, attempts: [], winners: [],
        startedAtMs, elapsedMs: 0, error: null, runSymbol: symbol, runTimeframe: timeframe,
        statusText: `Loading ${symbol} ${timeframe} historical bars…`,
        config: {
          goal: payload.goal, direction: payload.direction, mode: 'ai_discovery', oosPct: payload.oosPct,
          targetWinners: payload.targetWinners ?? 2, timeBudgetMin: payload.timeBudgetMin ?? 30,
          maxIdeas: payload.maxIdeas, sweepPerIdea: payload.sweepPerIdea, criteria,
        },
      });

      const prepStart = Date.now();
      if (chatRequestId) {
        useChatStore.getState().upsertLoopActivityStep(chatRequestId, {
          callId: 'loop-prepare', name: 'loop_prepare', status: 'running', summary: `Loading ${symbol} ${timeframe} historical bars`,
        });
      }
      try { await useBacktestStore.getState().hydrateWarehouse(symbol, timeframe); } catch { /* fallback */ }
      if (seq !== activeLoopSeq) return;

      const bt = useBacktestStore.getState();
      const liveBars = getMarketDataset(symbol, timeframe).bars;
      const whMatch = bt.warehouseKey === `${symbol}:${timeframe}`;
      const rawBars = bt.dataSource === 'csv' && bt.csvDataset
        ? bt.csvDataset.bars
        : whMatch && bt.warehouseBars.length > liveBars.length ? bt.warehouseBars : liveBars;
      const bars = sliceBarsForBacktestConfig(rawBars, bt.config);

      if (chatRequestId) {
        useChatStore.getState().upsertLoopActivityStep(chatRequestId, {
          callId: 'loop-prepare', name: 'loop_prepare', status: 'done',
          summary: `Loaded ${bars.length.toLocaleString()} ${symbol} ${timeframe} bars (${payload.oosPct}% unseen OOS)`,
          durationMs: Math.max(1, Date.now() - prepStart),
        });
      }
      await executeLoopRun({ seq, symbol, timeframe, bars, baseConfig: bt.config, aiReady, chatRequestId });
    },

    resetToWizard: () => {
      if (get().phase === 'running') get().stopLoop();
      set({
        phase: 'wizard', attempts: [], winners: [], plannedTotal: null,
        startedAtMs: null, elapsedMs: 0, error: null, statusText: '', stopReason: null,
      });
    },

    stopLoop: () => {
      activeLoopSeq += 1;
      void invokeCancelBacktestLoop();
      const elapsed = get().startedAtMs ? Date.now() - (get().startedAtMs ?? 0) : get().elapsedMs;
      set({ phase: 'done', stopReason: 'user_stopped', statusText: 'Backtest loop stopped.', elapsedMs: elapsed });
      finalizeLinkedChat('user_stopped', null, elapsed);
    },

    startLoop: async ({ symbol, timeframe, bars, baseConfig, aiReady, optimizeScript }) => {
      if (get().phase === 'running') return;
      const seq = ++activeLoopSeq;
      set({ startedAtMs: Date.now(), linkedChatRequestId: null, activeStressRule: pickSelectedStressRule(get().config.goal) });
      await executeLoopRun({ seq, symbol, timeframe, bars, baseConfig, aiReady, chatRequestId: null, optimizeScript });
    },
  };
});
