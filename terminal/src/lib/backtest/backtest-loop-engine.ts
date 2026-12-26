import {
  computeExtraCriteriaMetrics,
  computeUlcerIndex,
  criterionPasses,
  extractLegacyGateTargets,
  formatCriterionValue,
  getCriterionMeta,
  readCriterionValue,
} from './backtest-loop-criteria';
import type { LoopConfig, LoopMetricsSnapshot } from './backtest-loop.types';
import type { PropFirmRule } from './backtest-stress.types';
import type { BacktestReport, EquityPoint } from './backtest.types';
import type { Bar } from '@/lib/market/market.types';
import type { ScriptInputValue } from '@/lib/script/script.types';

export interface OosDataSplit {
  splitIndex: number;
  splitTime: number;
  inSampleBars: Bar[];
  oosBarCount: number;
  isStartIso: string;
  splitIso: string;
  oosEndIso: string;
}

export interface SweepVariant {
  label: string;
  overrides: Record<string, ScriptInputValue>;
}

export interface GateEvalOutcome {
  reachedGate: 0 | 1 | 2 | 3 | 4;
  failedReason: string | null;
  isMetrics: LoopMetricsSnapshot | null;
  oosMetrics: LoopMetricsSnapshot | null;
  oosHoldUpScore: number;
  equityCurveIs: number[];
  equityCurveOos: number[];
}

function fmtIsoDay(unixSec: number): string {
  return unixSec > 0 ? new Date(unixSec * 1000).toISOString().slice(0, 10) : '';
}

/** Chronologically splits candles into an In-Sample optimization slice and a strictly unseen OOS holdout. */
export function splitBarsForOos(bars: readonly Bar[], oosPct: number): OosDataSplit {
  const clampedPct = Math.max(10, Math.min(50, Math.round(oosPct)));
  const total = bars.length;
  const oosCount = Math.max(20, Math.floor((total * clampedPct) / 100));
  const splitIndex = Math.max(20, Math.min(total - 10, total - oosCount));
  const inSampleBars = bars.slice(0, splitIndex);
  const splitTime = bars[splitIndex]?.time ?? 0;
  return {
    splitIndex,
    splitTime,
    inSampleBars,
    oosBarCount: Math.max(0, total - splitIndex),
    isStartIso: fmtIsoDay(bars[0]?.time ?? 0),
    splitIso: fmtIsoDay(splitTime),
    oosEndIso: fmtIsoDay(bars[total - 1]?.time ?? 0),
  };
}

interface ParsedInputSpec {
  id: string;
  kind: 'int' | 'float';
  defVal: number;
  minVal: number;
  maxVal: number;
  step: number;
}

function parseNumericInputs(code: string): ParsedInputSpec[] {
  const specs: ParsedInputSpec[] = [];
  const re = /^\s*([A-Za-z_]\w*)\s*=\s*input\.(int|float)\s*\(([^)]+)\)/gm;
  let match: RegExpExecArray | null;
  while ((match = re.exec(code)) !== null) {
    const varName = match[1];
    const kind = match[2] as 'int' | 'float';
    const argsStr = match[3];
    const defMatch = /^\s*(-?\d+(?:\.\d+)?)/.exec(argsStr);
    if (!defMatch) continue;
    const defVal = Number(defMatch[1]);
    if (!Number.isFinite(defVal)) continue;

    const titleMatch = /,\s*(?:title\s*=\s*)?["']([^"']+)["']/.exec(argsStr);
    const id = titleMatch ? titleMatch[1] : varName;
    const minM = /minval\s*=\s*(-?\d+(?:\.\d+)?)/.exec(argsStr);
    const maxM = /maxval\s*=\s*(-?\d+(?:\.\d+)?)/.exec(argsStr);
    const stepM = /step\s*=\s*(-?\d+(?:\.\d+)?)/.exec(argsStr);
    const minVal = minM ? Number(minM[1]) : Math.max(kind === 'int' ? 2 : 0.2, defVal * 0.5);
    const maxVal = maxM ? Number(maxM[1]) : defVal * 1.8;
    const step = stepM
      ? Math.max(kind === 'int' ? 1 : 0.1, Number(stepM[1]))
      : kind === 'int' ? Math.max(1, Math.round((maxVal - minVal) / 4)) : 0.25;

    if (maxVal > minVal) specs.push({ id, kind, defVal, minVal, maxVal, step });
  }
  return specs;
}

function quantize(val: number, spec: ParsedInputSpec): number {
  const clamped = Math.max(spec.minVal, Math.min(spec.maxVal, val));
  const snapped = spec.minVal + Math.round((clamped - spec.minVal) / spec.step) * spec.step;
  const finalVal = Math.max(spec.minVal, Math.min(spec.maxVal, snapped));
  return spec.kind === 'int' ? Math.round(finalVal) : Number(finalVal.toFixed(2));
}

/** Generates local parameter-sweep override sets from a Pine script's `input.int`/`input.float` declarations. */
export function generateParamSweepVariants(code: string, maxVariants: number): SweepVariant[] {
  const cap = Math.max(1, Math.min(16, Math.round(maxVariants)));
  const variants: SweepVariant[] = [{ label: 'Default', overrides: {} }];
  if (cap === 1) return variants;

  const specs = parseNumericInputs(code).slice(0, 3);
  if (specs.length === 0) return variants;

  const seen = new Set<string>(['{}']);
  const pushVariant = (overrides: Record<string, ScriptInputValue>) => {
    if (variants.length >= cap) return;
    const key = JSON.stringify(overrides);
    if (seen.has(key)) return;
    seen.add(key);
    const label = Object.entries(overrides).map(([k, v]) => `${k.slice(0, 6)}=${v}`).join(' · ');
    variants.push({ label: label || 'Variant', overrides });
  };

  for (const sp of specs) {
    const lo = quantize(sp.minVal + (sp.defVal - sp.minVal) * 0.4, sp);
    const hi = quantize(sp.defVal + (sp.maxVal - sp.defVal) * 0.6, sp);
    if (lo !== sp.defVal) pushVariant({ [sp.id]: lo });
    if (hi !== sp.defVal) pushVariant({ [sp.id]: hi });
  }

  if (specs.length >= 2) {
    const [a, b] = specs;
    const aVals = [quantize(a.minVal + (a.maxVal - a.minVal) * 0.25, a), quantize(a.minVal + (a.maxVal - a.minVal) * 0.75, a)];
    const bVals = [quantize(b.minVal + (b.maxVal - b.minVal) * 0.25, b), quantize(b.minVal + (b.maxVal - b.minVal) * 0.75, b)];
    for (const av of aVals) for (const bv of bVals) pushVariant({ [a.id]: av, [b.id]: bv });
  }
  return variants;
}

export function toMetricsSnapshot(report: BacktestReport): LoopMetricsSnapshot {
  const m = report.metrics;
  return {
    profitFactor: Number(m.profitFactor.toFixed(2)),
    maxDrawdownPct: Number(m.maxDrawdownPct.toFixed(1)),
    netProfitPct: Number(m.netProfitPct.toFixed(1)),
    winRatePct: Number(m.winRatePct.toFixed(1)),
    sharpeRatio: Number(m.sharpeRatio.toFixed(2)),
    ulcerIndex: computeUlcerIndex(report),
    totalTrades: m.totalTrades,
  };
}

export function downsampleEquityPct(curve: readonly EquityPoint[], initialCapital: number, targetLen: number): number[] {
  if (curve.length === 0 || initialCapital <= 0) return [0];
  const base = curve[0].equity > 0 ? curve[0].equity : initialCapital;
  const toPct = (eq: number) => Number((((eq - base) / initialCapital) * 100).toFixed(2));
  if (curve.length <= targetLen) return curve.map((p) => toPct(p.equity));
  const last = curve.length - 1;
  return Array.from({ length: targetLen }, (_, i) => toPct(curve[Math.floor((i * last) / (targetLen - 1))].equity));
}

export function evaluateInSampleGate(
  isReport: BacktestReport,
  cfg: LoopConfig,
  stressRule?: PropFirmRule,
): {
  passedInSample: boolean;
  reachedGate: 0 | 1 | 2;
  failedReason: string | null;
  isMetrics: LoopMetricsSnapshot | null;
  equityCurveIs: number[];
} {
  if (isReport.error) {
    return { passedInSample: false, reachedGate: 0, failedReason: 'Script error', isMetrics: null, equityCurveIs: [0] };
  }
  const snap = toMetricsSnapshot(isReport);
  const curve = downsampleEquityPct(isReport.equityCurve, isReport.config.initialCapital, 34);
  if (snap.totalTrades === 0) {
    return { passedInSample: false, reachedGate: 0, failedReason: 'No trades', isMetrics: snap, equityCurveIs: curve };
  }

  const extra = computeExtraCriteriaMetrics(isReport, cfg.criteria, stressRule);
  // Check activity/trades first, then performance, then risk/Monte Carlo
  const ordered = [
    ...cfg.criteria.filter((c) => c.id === 'totalTrades' || c.id === 'winningTrades'),
    ...cfg.criteria.filter((c) => c.id !== 'totalTrades' && c.id !== 'winningTrades'),
  ];

  for (const rule of ordered) {
    const val = readCriterionValue(rule.id, isReport, extra);
    if (!criterionPasses(rule, val)) {
      const meta = getCriterionMeta(rule.id);
      const gate: 0 | 1 | 2 = rule.id === 'totalTrades' || rule.id === 'winningTrades'
        ? 0
        : meta.category === 'Performance' ? 1 : 2;
      return {
        passedInSample: false,
        reachedGate: gate,
        failedReason: `${meta.shortLabel} ${formatCriterionValue(meta, val)}`,
        isMetrics: snap,
        equityCurveIs: curve,
      };
    }
  }
  return { passedInSample: true, reachedGate: 2, failedReason: null, isMetrics: snap, equityCurveIs: curve };
}

export function evaluateOosGate(
  isMetrics: LoopMetricsSnapshot,
  isCurve: number[],
  oosReport: BacktestReport,
  cfg: LoopConfig,
): GateEvalOutcome {
  if (oosReport.error) {
    return { reachedGate: 3, failedReason: 'OOS error', isMetrics, oosMetrics: null, oosHoldUpScore: 0, equityCurveIs: isCurve, equityCurveOos: [0] };
  }
  const oos = toMetricsSnapshot(oosReport);
  const oosCurve = downsampleEquityPct(oosReport.equityCurve, oosReport.config.initialCapital, 18);
  const { minPf, maxDdPct, minTrades } = extractLegacyGateTargets(cfg.criteria);
  const minOosTrades = Math.max(4, Math.floor(minTrades * 0.2));
  const minOosPf = Math.max(1.05, Number((minPf * 0.72).toFixed(2)));
  const maxOosDd = Number((maxDdPct * 1.3).toFixed(1));

  if (oos.totalTrades < minOosTrades) {
    return { reachedGate: 3, failedReason: `Unseen ${oos.totalTrades} trades`, isMetrics, oosMetrics: oos, oosHoldUpScore: 15, equityCurveIs: isCurve, equityCurveOos: oosCurve };
  }
  if (oos.profitFactor < minOosPf || oos.netProfitPct <= 0) {
    return {
      reachedGate: 3, failedReason: `Unseen PF ${oos.profitFactor.toFixed(2)}`, isMetrics, oosMetrics: oos,
      oosHoldUpScore: Math.round(Math.min(58, (oos.profitFactor / Math.max(1, minOosPf)) * 55)),
      equityCurveIs: isCurve, equityCurveOos: oosCurve,
    };
  }
  if (oos.maxDrawdownPct > maxOosDd) {
    return { reachedGate: 3, failedReason: `Unseen DD ${oos.maxDrawdownPct.toFixed(1)}%`, isMetrics, oosMetrics: oos, oosHoldUpScore: 52, equityCurveIs: isCurve, equityCurveOos: oosCurve };
  }

  const pfRetention = Math.min(1.15, oos.profitFactor / Math.max(1, isMetrics.profitFactor));
  const ddControl = Math.max(0, 1 - oos.maxDrawdownPct / Math.max(1, maxDdPct * 1.4));
  const sharpeBonus = Math.max(0, Math.min(1, oos.sharpeRatio / 2));
  const sampleConfidence = 0.35 + 0.65 * Math.min(1, oos.totalTrades / 30);
  const rawScore = 54 + pfRetention * 22 + ddControl * 12 + sharpeBonus * 10;
  const score = Math.max(60, Math.min(100, Math.round(52 + (rawScore - 52) * sampleConfidence)));

  return { reachedGate: 4, failedReason: null, isMetrics, oosMetrics: oos, oosHoldUpScore: score, equityCurveIs: isCurve, equityCurveOos: oosCurve };
}
