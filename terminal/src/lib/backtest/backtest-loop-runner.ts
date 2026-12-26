import { getSymbolSpec } from '@/constants/symbols';
import { isTauriRuntime } from '@/lib/bridge/mt5-client';
import { extractLegacyGateTargets } from './backtest-loop-criteria';
import {
  evaluateInSampleGate, evaluateOosGate, generateParamSweepVariants, splitBarsForOos,
} from './backtest-loop-engine';
import {
  buildLoopAccountContext, buildLoopAttemptRecord, buildLoopCriteriaSummary, computeIsFitness, extractLoopErr,
  formatVariantThoughtLine, isTransientLoopAiError, loopGateName, makeBacktestDonePatch, makeBacktestRunningPatch,
  makeDesignDonePatch, makeDesignRunningPatch, makeRepairRunningPatch, pickLoopArchetype, sleepCancellable,
  summarizeTriedFamilies,
} from './backtest-loop-telemetry';
import { runStrategyBacktestAsync } from './backtest-worker-client';
import type { LoopActivityStepPatch } from '@/lib/chat/chat-loop-bridge';
import type { LiveThoughtMode } from '@/lib/chat/chat-thought-preview';
import type {
  LoopAttemptDigest, LoopAttemptRecord, LoopConfig, LoopStopReason, LoopStrategyProposal,
} from './backtest-loop.types';
import type { PropFirmRule } from './backtest-stress.types';
import type { BacktestConfig } from './backtest.types';
import type { Bar, SymbolCode, Timeframe } from '@/lib/market/market.types';

export interface RunBacktestLoopArgs {
  seq: number;
  symbol: SymbolCode;
  timeframe: Timeframe;
  bars: readonly Bar[];
  baseConfig: BacktestConfig;
  config: LoopConfig;
  aiReady: boolean;
  stressRule?: PropFirmRule;
  chatRequestId?: string | null;
  optimizeScript?: { name: string; code: string } | null;
  isCancelled: () => boolean;
  onPlannedTotal?: (total: number | null) => void;
  onStatus: (text: string) => void;
  onActivity?: (patch: LoopActivityStepPatch) => void;
  onThought?: (mode: LiveThoughtMode, text: string, reset?: boolean) => void;
  onAttempt: (record: LoopAttemptRecord) => void;
}

export interface RunBacktestLoopResult { stopReason: LoopStopReason; error: string | null; }
interface BestNearMiss {
  score: number; name: string; family: string; failedReason: string;
  isPf: number; isDdPct: number; isTrades: number; code: string;
}

async function invokeProposeStrategy(request: Record<string, unknown>): Promise<LoopStrategyProposal> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<LoopStrategyProposal>('backtest_loop_propose_strategy', { request });
}

export async function invokeCancelBacktestLoop(): Promise<void> {
  if (!isTauriRuntime()) return;
  try { const { invoke } = await import('@tauri-apps/api/core'); await invoke('backtest_loop_cancel'); } catch { /* ignore */ }
}

export async function runAutonomousBacktestLoop(args: RunBacktestLoopArgs): Promise<RunBacktestLoopResult> {
  const {
    seq, symbol, timeframe, bars, baseConfig, config: cfg, aiReady, stressRule, chatRequestId,
    optimizeScript, isCancelled, onPlannedTotal, onStatus, onActivity, onThought, onAttempt,
  } = args;
  const isOptimize = cfg.mode === 'script_optimize' && Boolean(optimizeScript);

  if (!isOptimize && (!aiReady || !isTauriRuntime())) {
    return { stopReason: 'ai_error', error: 'Connect an AI provider (Settings -> AI Chat) before running AI /loop.' };
  }

  const split = splitBarsForOos(bars, cfg.oosPct);
  const spec = getSymbolSpec(symbol);
  const budgetMin = Math.max(5, Math.min(240, cfg.timeBudgetMin || 30));
  const maxIdeas = isOptimize ? 1 : Math.max(60, Math.min(500, Math.max(cfg.maxIdeas || 0, Math.round(budgetMin * 6))));
  const targetWinners = Math.max(1, Math.min(5, cfg.targetWinners || 2));
  const timeBudgetMs = budgetMin * 60_000;
  const startedAtMs = Date.now();

  const isBacktestCfg: BacktestConfig = { ...baseConfig, fromDate: '', toDate: '', maxBars: null };
  const oosBacktestCfg: BacktestConfig = { ...baseConfig, fromDate: new Date(split.splitTime * 1000).toISOString(), toDate: '', maxBars: null };
  const { minPf, maxDdPct, minTrades } = extractLegacyGateTargets(cfg.criteria);
  const criteriaSummary = buildLoopCriteriaSummary(cfg, stressRule);
  const accountContext = buildLoopAccountContext(baseConfig, spec, split.inSampleBars);

  const priorDigests: LoopAttemptDigest[] = [];
  let bestNearMiss: BestNearMiss | null = null;
  let syntaxRepair: { error: string; code: string } | null = null;
  let repairedLastRound = false;
  let archetypeIdx = 0, stalledRefinements = 0, consecutiveAiErrors = 0, winnersFound = 0, attemptNo = 0;

  for (let ideaIdx = 0; ideaIdx < maxIdeas; ideaIdx += 1) {
    if (isCancelled()) return { stopReason: 'user_stopped', error: null };
    if (winnersFound >= targetWinners) return { stopReason: 'target_reached', error: null };
    if (ideaIdx > 0 && Date.now() - startedAtMs >= timeBudgetMs) return { stopReason: 'time_budget', error: null };

    const ideaNum = ideaIdx + 1;
    let proposal: LoopStrategyProposal;
    if (isOptimize && optimizeScript) {
      proposal = {
        name: optimizeScript.name,
        family: 'Selected Script',
        thesis: 'In-Sample parameter optimization with strict Never-Seen Out-of-Sample verification.',
        code: optimizeScript.code,
      };
    } else {
      const canRefine = !syntaxRepair && Boolean(bestNearMiss && bestNearMiss.isPf >= 1.05 && bestNearMiss.isTrades >= 15);
      const evolveMode = canRefine ? (stalledRefinements < 2 ? 'refine' : 'pivot') : null;
      const suggestedArchetype = !syntaxRepair && evolveMode !== 'refine' ? pickLoopArchetype(archetypeIdx) : null;
      const designStart = Date.now();
      const designPatch = syntaxRepair
        ? makeRepairRunningPatch(ideaNum)
        : makeDesignRunningPatch(ideaNum, evolveMode, bestNearMiss?.name, bestNearMiss?.failedReason);
      const isRepairRound = Boolean(syntaxRepair);
      onStatus(`${designPatch.summary}…`);
      onActivity?.(designPatch);
      onThought?.('thinking', '', true);
      try {
        proposal = await invokeProposeStrategy({
          requestId: chatRequestId ?? null,
          symbol, timeframe, goal: cfg.goal, direction: cfg.direction,
          minPf, maxDdPct, minTrades, criteriaSummary, accountContext,
          bestCandidate: evolveMode && bestNearMiss ? { ...bestNearMiss, mode: evolveMode } : null,
          suggestedArchetype, triedFamilies: summarizeTriedFamilies(priorDigests), syntaxRepair,
          iteration: ideaNum, inSampleBars: split.inSampleBars.length,
          inSampleRange: `${split.isStartIso} to ${split.splitIso}`, priorAttempts: priorDigests,
        });
        consecutiveAiErrors = 0;
        repairedLastRound = isRepairRound;
        syntaxRepair = null;
        if (suggestedArchetype) archetypeIdx += 1;
        onActivity?.(makeDesignDonePatch(ideaNum, proposal, Math.max(1, Date.now() - designStart)));
      } catch (err) {
        if (isCancelled()) return { stopReason: 'user_stopped', error: null };
        consecutiveAiErrors += 1;
        const msg = extractLoopErr(err);
        const transient = isTransientLoopAiError(msg);
        const maxRetries = transient ? 3 : 1;
        if (consecutiveAiErrors <= maxRetries) {
          const waitMs = transient ? [3_000, 8_000, 15_000][consecutiveAiErrors - 1] ?? 15_000 : 1_200;
          onStatus(`${transient ? 'Tunnel/network blip' : 'AI call failed'} — retrying in ${Math.round(waitMs / 1000)}s (${consecutiveAiErrors}/${maxRetries})…`);
          if (!(await sleepCancellable(waitMs, isCancelled))) return { stopReason: 'user_stopped', error: null };
          ideaIdx -= 1;
          continue;
        }
        onActivity?.({ callId: designPatch.callId, name: 'loop_design', status: 'error', summary: `Idea #${ideaNum} failed: ${msg.slice(0, 72)}`, durationMs: Math.max(1, Date.now() - designStart) });
        return { stopReason: 'ai_error', error: `AI model error: ${msg}` };
      }
      if (evolveMode === 'pivot') { stalledRefinements = 0; bestNearMiss = null; }
    }

    if (isCancelled()) return { stopReason: 'user_stopped', error: null };
    const variants = generateParamSweepVariants(proposal.code, isOptimize ? 16 : cfg.sweepPerIdea);
    if (isOptimize) onPlannedTotal?.(variants.length);
    const ideaRecords: LoopAttemptRecord[] = [];
    const testStart = Date.now();
    let bestDigestForIdea: LoopAttemptDigest | null = null;
    let improvedBestThisRound = false;

    onThought?.('drafting', `${proposal.name} (${proposal.family}) — ${proposal.thesis}`, true);

    for (let vIdx = 0; vIdx < variants.length; vIdx += 1) {
      if (isCancelled()) return { stopReason: 'user_stopped', error: null };
      if (!isOptimize && winnersFound >= targetWinners) {
        onActivity?.(makeBacktestDonePatch(ideaNum, proposal, ideaRecords.length, variants.length, ideaRecords, Math.max(1, Date.now() - testStart)));
        return { stopReason: 'target_reached', error: null };
      }
      if (attemptNo > 0 && Date.now() - startedAtMs >= timeBudgetMs) {
        onActivity?.(makeBacktestDonePatch(ideaNum, proposal, ideaRecords.length, variants.length, ideaRecords, Math.max(1, Date.now() - testStart)));
        return { stopReason: 'time_budget', error: null };
      }

      const variant = variants[vIdx];
      attemptNo += 1;
      onStatus(`Testing #${attemptNo} · ${proposal.name} (${variant.label})`);
      onActivity?.(makeBacktestRunningPatch(ideaNum, proposal, vIdx + 1, variants.length, variant.label, bestDigestForIdea?.isPf));

      const isReport = await runStrategyBacktestAsync({
        scriptId: `loop-${attemptNo}`, scriptName: proposal.name, code: proposal.code,
        inputOverrides: variant.overrides, bars: split.inSampleBars, symbol, timeframe,
        spec, dataSourceLabel: `IS ${symbol} ${timeframe}`, config: isBacktestCfg,
      });
      if (isCancelled()) return { stopReason: 'user_stopped', error: null };

      const isGate = evaluateInSampleGate(isReport, cfg, stressRule);
      if (!isOptimize && vIdx === 0 && isReport.error) {
        if (!repairedLastRound) {
          syntaxRepair = { error: isReport.error, code: proposal.code };
          onThought?.('drafting', `\n• Script error: ${isReport.error} — auto-repairing next turn…`, false);
        }
        break;
      }
      let record: LoopAttemptRecord;
      if (!isGate.passedInSample || !isGate.isMetrics) {
        record = buildLoopAttemptRecord(seq, attemptNo, proposal, variant, {
          reachedGate: isGate.reachedGate, failedReason: isGate.failedReason,
          isMetrics: isGate.isMetrics, oosMetrics: null, oosHoldUpScore: 0,
          equityCurveIs: isGate.equityCurveIs, equityCurveOos: [],
        });
      } else {
        const oosReport = await runStrategyBacktestAsync({
          scriptId: `loop-oos-${attemptNo}`, scriptName: proposal.name, code: proposal.code,
          inputOverrides: variant.overrides, bars, symbol, timeframe, spec,
          dataSourceLabel: `OOS ${symbol} ${timeframe}`, config: oosBacktestCfg,
        });
        if (isCancelled()) return { stopReason: 'user_stopped', error: null };
        record = buildLoopAttemptRecord(seq, attemptNo, proposal, variant, evaluateOosGate(isGate.isMetrics, isGate.equityCurveIs, oosReport, cfg));
        if (record.reachedGate === 4) winnersFound += 1;
      }

      ideaRecords.push(record);
      onThought?.('drafting', formatVariantThoughtLine(record), false);

      if (record.isMetrics && (!bestDigestForIdea || record.isMetrics.profitFactor > bestDigestForIdea.isPf)) {
        bestDigestForIdea = {
          name: record.name, family: record.family,
          failedGate: loopGateName(record.reachedGate === 3 ? 2 : record.reachedGate),
          isPf: record.isMetrics.profitFactor, isDdPct: record.isMetrics.maxDrawdownPct,
          isTrades: record.isMetrics.totalTrades, isWinRate: record.isMetrics.winRatePct,
        };
      }
      if (record.reachedGate < 3 && record.isMetrics) {
        const fit = computeIsFitness(record);
        if (!bestNearMiss || fit > bestNearMiss.score + 0.02) {
          improvedBestThisRound = true;
          bestNearMiss = {
            score: fit, name: record.name, family: record.family,
            failedReason: record.failedReason ?? 'IS gate',
            isPf: record.isMetrics.profitFactor, isDdPct: record.isMetrics.maxDrawdownPct,
            isTrades: record.isMetrics.totalTrades, code: record.code,
          };
        }
      }

      onAttempt(record);
      await new Promise((r) => window.setTimeout(r, 16));
    }

    onActivity?.(makeBacktestDonePatch(ideaNum, proposal, ideaRecords.length, variants.length, ideaRecords, Math.max(1, Date.now() - testStart)));
    if (bestDigestForIdea) priorDigests.push(bestDigestForIdea);
    if (improvedBestThisRound) stalledRefinements = 0;
    else stalledRefinements += 1;
  }

  return { stopReason: winnersFound >= targetWinners ? 'target_reached' : 'cap_reached', error: null };
}
