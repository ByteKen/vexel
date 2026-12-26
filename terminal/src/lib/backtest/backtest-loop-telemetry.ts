import { formatCriterionValue, getCriterionMeta } from './backtest-loop-criteria';
import type { LoopActivityStepPatch } from '@/lib/chat/chat-loop-bridge';
import type { Bar, SymbolSpec } from '@/lib/market/market.types';
import type { GateEvalOutcome, SweepVariant } from './backtest-loop-engine';
import type {
  LoopAttemptDigest, LoopAttemptRecord, LoopConfig, LoopStopReason, LoopStrategyProposal,
} from './backtest-loop.types';
import type { PropFirmRule } from './backtest-stress.types';
import type { BacktestConfig } from './backtest.types';

export const LOOP_ARCHETYPE_WHEEL: readonly string[] = [
  'London/NY Session Opening-Range Breakout (UTC hour filter + ATR stop & trail)',
  'Volatility Squeeze Expansion (ta.bbw / ta.kc compression release + ADX filter)',
  'Higher-Timeframe Trend Pullback (1H/4H request.security bias + LTF entry)',
  'ADX + Supertrend Regime Trend Follower (ta.dmi + ta.supertrend + trailing stop)',
  'Swing Pivot Liquidity Sweep Reclaim (ta.pivothigh/ta.pivotlow + confirmation)',
  'Intraday VWAP Deviation Mean Reversion (ta.vwap + stdev bands + session filter)',
  'Donchian Channel Breakout with Trailing Stop (ta.highest/ta.lowest + trail_offset)',
  'Linear Regression Slope Momentum Continuation (ta.linreg + ta.atr volatility filter)',
  'Volume-Confirmed Keltner Breakout (ta.kc + ta.mfi / ta.obv confirmation)',
  'Hull MA + Parabolic SAR Dynamic Trail (ta.hma + ta.sar trend capture)',
];

export function pickLoopArchetype(index: number): string {
  return LOOP_ARCHETYPE_WHEEL[Math.abs(index) % LOOP_ARCHETYPE_WHEEL.length];
}

export function summarizeTriedFamilies(digests: readonly LoopAttemptDigest[]): string[] {
  const counts = new Map<string, number>();
  for (const d of digests) {
    const f = d.family.trim() || 'Adaptive';
    counts.set(f, (counts.get(f) ?? 0) + 1);
  }
  return [...counts.entries()].map(([k, v]) => (v > 1 ? `${k} (${v})` : k)).slice(-14);
}

export function isTransientLoopAiError(msg: string): boolean {
  return /\b(502|503|504|52\d|530|429)\b|cloudflare|tunnel|ai_network|ai_stream_read|timed?\s*out|econnreset|connection\s+refused|rate\s*limit/i.test(msg);
}

export async function sleepCancellable(ms: number, isCancelled: () => boolean): Promise<boolean> {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    if (isCancelled()) return false;
    await new Promise((r) => window.setTimeout(r, Math.min(250, until - Date.now())));
  }
  return !isCancelled();
}

export function extractLoopErr(err: unknown): string {
  if (typeof err === 'string') return err;
  if (err && typeof err === 'object' && 'message' in err) return String((err as { message: unknown }).message);
  return 'AI strategy proposer failed.';
}

export function loopGateName(g: 0 | 1 | 2 | 3 | 4): string {
  return g === 0 ? 'runs' : g === 1 ? 'pf' : g === 2 ? 'dd' : g === 3 ? 'oos' : 'passed';
}

export function computeIsFitness(rec: LoopAttemptRecord): number {
  const m = rec.isMetrics;
  if (!m || m.totalTrades < 10) return -1;
  const gateBonus = rec.reachedGate >= 2 ? 2.0 : rec.reachedGate === 1 ? 1.0 : 0;
  const ddPenalty = Math.max(0, m.maxDrawdownPct - 10) * 0.03;
  return gateBonus + Math.min(3.5, m.profitFactor) - ddPenalty;
}

export function makeDesignRunningPatch(
  ideaNum: number,
  evolveMode: 'refine' | 'pivot' | null,
  bestName?: string,
  bestReason?: string,
): LoopActivityStepPatch {
  const summary = evolveMode === 'refine' && bestName
    ? `Refining "${bestName}" (${bestReason ?? 'IS gate'})`
    : evolveMode === 'pivot'
      ? `Pivoting to fresh archetype (idea #${ideaNum})`
      : `Designing strategy idea #${ideaNum}`;
  return {
    callId: `loop-design-${ideaNum}`,
    name: 'loop_design',
    status: 'running',
    summary,
    focus: summary,
  };
}

export function makeDesignDonePatch(ideaNum: number, proposal: LoopStrategyProposal, durationMs: number): LoopActivityStepPatch {
  return {
    callId: `loop-design-${ideaNum}`,
    name: 'loop_design',
    status: 'done',
    summary: `Idea #${ideaNum}: ${proposal.name} [${proposal.family}]`,
    durationMs,
  };
}

export function makeBacktestRunningPatch(
  ideaNum: number,
  proposal: LoopStrategyProposal,
  variantIdx: number,
  totalVariants: number,
  variantLabel: string,
  bestPf?: number,
): LoopActivityStepPatch {
  const bestHint = bestPf !== undefined ? ` · best PF ${bestPf.toFixed(2)}` : '';
  const summary = `Backtesting ${proposal.name} (${variantIdx}/${totalVariants} · ${variantLabel}${bestHint})`;
  return {
    callId: `loop-test-${ideaNum}`,
    name: 'loop_backtest',
    status: 'running',
    summary,
    focus: `Backtesting ${proposal.name} (${variantIdx}/${totalVariants} · ${variantLabel})`,
  };
}

export function makeBacktestDonePatch(
  ideaNum: number,
  proposal: LoopStrategyProposal,
  testedCount: number,
  totalVariants: number,
  records: readonly LoopAttemptRecord[],
  durationMs: number,
): LoopActivityStepPatch {
  const passed = records.filter((r) => r.reachedGate === 4).sort((a, b) => b.oosHoldUpScore - a.oosHoldUpScore);
  if (passed.length > 0) {
    const top = passed[0];
    return {
      callId: `loop-test-${ideaNum}`,
      name: 'loop_backtest',
      status: 'done',
      summary: `Tested ${proposal.name} (${testedCount}/${totalVariants}) · OOS PASS PF ${top.oosMetrics?.profitFactor.toFixed(2) ?? '—'} (score ${top.oosHoldUpScore})`,
      durationMs,
    };
  }
  const best = [...records]
    .filter((r) => r.isMetrics)
    .sort((a, b) => b.reachedGate - a.reachedGate || (b.isMetrics?.profitFactor ?? 0) - (a.isMetrics?.profitFactor ?? 0))[0];
  const tail = best?.isMetrics
    ? `best IS PF ${best.isMetrics.profitFactor.toFixed(2)} (${best.failedReason ?? 'blocked'})`
    : 'no qualifying trades';
  return {
    callId: `loop-test-${ideaNum}`,
    name: 'loop_backtest',
    status: 'done',
    summary: `Tested ${proposal.name} (${testedCount}/${totalVariants}) · ${tail}`,
    durationMs,
  };
}

export function formatVariantThoughtLine(record: LoopAttemptRecord): string {
  const is = record.isMetrics;
  if (!is) return `\n• ${record.variantLabel}: ${record.failedReason ?? 'no trades'}`;
  const base = `\n• ${record.variantLabel}: IS PF ${is.profitFactor.toFixed(2)}, DD -${is.maxDrawdownPct.toFixed(1)}% (${is.totalTrades}t)`;
  if (record.reachedGate === 4 && record.oosMetrics) {
    return `${base} → OOS PASS PF ${record.oosMetrics.profitFactor.toFixed(2)} (score ${record.oosHoldUpScore})`;
  }
  return `${base} → ${record.failedReason ?? 'blocked'}`;
}

export function buildLoopAttemptRecord(
  seq: number,
  attemptNo: number,
  proposal: LoopStrategyProposal,
  variant: SweepVariant,
  outcome: GateEvalOutcome,
): LoopAttemptRecord {
  return {
    id: `la-${seq}-${attemptNo}`,
    attemptNo,
    name: proposal.name,
    family: proposal.family,
    thesis: proposal.thesis,
    code: proposal.code,
    inputOverrides: variant.overrides,
    variantLabel: variant.label,
    ...outcome,
    timestampMs: Date.now(),
  };
}

export function formatLoopCompletionStatus(
  stopReason: LoopStopReason,
  cfg: LoopConfig,
  testedCount: number,
  winnersCount: number,
  runErr: string | null,
): string {
  const unit = winnersCount === 1 ? 'strategy' : 'strategies';
  if (stopReason === 'ai_error') return runErr ?? 'AI provider failed during loop.';
  if (stopReason === 'target_reached') return `Target reached: found ${winnersCount} out-of-sample validated ${unit}.`;
  if (stopReason === 'time_budget') return `Time budget (${cfg.timeBudgetMin}m) reached after ${testedCount} candidates — ${winnersCount} passed OOS.`;
  if (winnersCount > 0) return `Found ${winnersCount} out-of-sample validated ${unit}.`;
  return `Evaluated ${testedCount} candidates — inspect runner-ups below or adjust criteria.`;
}

export function buildLoopCriteriaSummary(cfg: LoopConfig, stressRule?: PropFirmRule): string {
  const base = cfg.criteria.map((c) => {
    const m = getCriterionMeta(c.id);
    return `${m.label} ${c.op === 'gte' ? '>=' : '<='} ${formatCriterionValue(m, c.threshold)}`;
  }).join(', ');
  const hasMc = cfg.criteria.some((c) => c.id === 'mcDrawdown95Pct' || c.id === 'ftmoPassRatePct');
  if (!hasMc || !stressRule) return base;
  const p2 = stressRule.phase2TargetPct ? `/+${stressRule.phase2TargetPct}%` : '';
  return `${base} [Prop Firm: ${stressRule.firm} ${stressRule.name} +${stressRule.targetPct}%${p2}, -${stressRule.dailyDdPct}% day, -${stressRule.maxDdPct}% ${stressRule.trailingDd ? 'trailing' : 'static'} DD]`;
}

export function buildLoopAccountContext(
  cfg: BacktestConfig,
  spec: SymbolSpec,
  inSampleBars: readonly Bar[],
): string {
  const cap = Math.max(100, cfg.initialCapital || 10_000);
  const pv = (cfg.sizingMode === 'lots' || cfg.sizingMode === 'risk') && spec.pipSize > 0
    ? Number((spec.pipValuePerLot / spec.pipSize).toFixed(4))
    : 1;
  const trs: number[] = [];
  const step = Math.max(1, Math.floor(inSampleBars.length / 400));
  for (let i = Math.max(1, step); i < inSampleBars.length; i += step) {
    const b = inSampleBars[i], prev = inSampleBars[i - 1].close;
    trs.push(Math.max(b.high - b.low, Math.abs(b.high - prev), Math.abs(b.low - prev)));
  }
  trs.sort((a, b) => a - b);
  const medTr = trs.length > 0 ? trs[Math.floor(trs.length / 2)] : spec.pipSize * 10;
  const trStr = medTr.toFixed(spec.precision);
  if (cfg.sizingMode === 'risk') {
    return `Capital $${cap.toLocaleString()}, mode=risk (auto ${cfg.riskPct}% equity risk/trade from entry-to-SL), syminfo.pointvalue=${pv}, median bar TR=${trStr}. Omit qty= in strategy.entry; Tavi sizes every trade automatically from your strategy.exit stop.`;
  }
  if (cfg.sizingMode === 'units') {
    return `Capital $${cap.toLocaleString()}, mode=units, default=${cfg.defaultLots} units, syminfo.pointvalue=1, median bar TR=${trStr}. For risk sizing use qty = (strategy.equity * 0.005) / (stopDist * syminfo.pointvalue).`;
  }
  const trUsd = medTr * cfg.defaultLots * pv;
  const trPct = (trUsd / cap) * 100;
  return `Capital $${cap.toLocaleString()}, mode=lots, default=${cfg.defaultLots} lots, syminfo.pointvalue=${pv} ($${pv} per 1.0 move per 1.00 lot), median bar TR=${trStr} ($${trUsd.toFixed(0)} = ${trPct.toFixed(2)}% of capital at ${cfg.defaultLots} lots). For low-DD sizing, compute lotQty = math.max(0.01, math.round((strategy.equity * 0.005 / (stopDist * syminfo.pointvalue)) * 100) / 100) and pass qty=lotQty — NEVER omit * syminfo.pointvalue.`;
}

export function makeRepairRunningPatch(ideaNum: number): LoopActivityStepPatch {
  return { callId: `loop-design-${ideaNum}`, name: 'loop_design', status: 'running', summary: `Repairing Pine syntax error (idea #${ideaNum})`, focus: 'Repairing Pine syntax error' };
}

export type LoopGateResult = GateEvalOutcome;

