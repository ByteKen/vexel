import {
  DEFAULT_PROP_FIRM_PRESETS,
  runJsFallbackStressTest,
} from './backtest-stress-fallback';
import type {
  LoopCriterionId,
  LoopCriterionOp,
  LoopCriterionRule,
} from './backtest-loop.types';
import type { PropFirmRule } from './backtest-stress.types';
import type { BacktestReport } from './backtest.types';

export type CriterionCategory = 'Performance' | 'Risk' | 'Risk-Adjusted' | 'Activity' | 'Monte Carlo';

export interface LoopCriterionMeta {
  id: LoopCriterionId;
  label: string;
  shortLabel: string;
  category: CriterionCategory;
  defaultOp: LoopCriterionOp;
  defaultThreshold: number;
  step: number;
  min: number;
  max: number;
  unit: string;
  hint: string;
}

export const LOOP_CRITERIA_CATALOG: readonly LoopCriterionMeta[] = [
  { id: 'profitFactor', label: 'Profit factor', shortLabel: 'PF', category: 'Performance', defaultOp: 'gte', defaultThreshold: 1.5, step: 0.1, min: 0.5, max: 10, unit: '', hint: 'Gross profit divided by gross loss (e.g. $1.50 won per $1 lost)' },
  { id: 'netProfitPct', label: 'Net profit %', shortLabel: 'Net %', category: 'Performance', defaultOp: 'gte', defaultThreshold: 5, step: 1, min: -50, max: 500, unit: '%', hint: 'Total percentage return on initial capital' },
  { id: 'winRatePct', label: 'Win rate %', shortLabel: 'WR', category: 'Performance', defaultOp: 'gte', defaultThreshold: 40, step: 2, min: 5, max: 95, unit: '%', hint: 'Share of closed trades finishing profitable' },
  { id: 'expectancyUsd', label: 'Expectancy ($)', shortLabel: 'Exp', category: 'Performance', defaultOp: 'gte', defaultThreshold: 10, step: 5, min: -500, max: 5000, unit: '$', hint: 'Average net profit per trade after spread & fees' },
  { id: 'avgRMultiple', label: 'Average R-multiple', shortLabel: 'Avg R', category: 'Performance', defaultOp: 'gte', defaultThreshold: 0.2, step: 0.1, min: -2, max: 5, unit: 'R', hint: 'Mean reward-to-risk realized across trades' },
  { id: 'payoffRatio', label: 'Payoff ratio', shortLabel: 'Payoff', category: 'Performance', defaultOp: 'gte', defaultThreshold: 1.5, step: 0.1, min: 0.3, max: 10, unit: '', hint: 'Average winner size divided by average loser size' },
  { id: 'maxDrawdownPct', label: 'Max drawdown %', shortLabel: 'DD', category: 'Risk', defaultOp: 'lte', defaultThreshold: 15, step: 1, min: 1, max: 80, unit: '%', hint: 'Largest peak-to-trough equity drop' },
  { id: 'ulcerIndex', label: 'Ulcer index', shortLabel: 'Ulcer', category: 'Risk', defaultOp: 'lte', defaultThreshold: 6, step: 0.5, min: 0.5, max: 40, unit: '', hint: 'RMS depth and duration of drawdowns — lower is smoother' },
  { id: 'maxConsecutiveLosses', label: 'Max losing streak', shortLabel: 'Streak', category: 'Risk', defaultOp: 'lte', defaultThreshold: 8, step: 1, min: 1, max: 40, unit: '', hint: 'Longest run of consecutive losing trades' },
  { id: 'calmarRatio', label: 'Return / DD ratio', shortLabel: 'Ret/DD', category: 'Risk', defaultOp: 'gte', defaultThreshold: 1.0, step: 0.2, min: 0.1, max: 20, unit: '', hint: 'Net return % divided by max drawdown %' },
  { id: 'sharpeRatio', label: 'Sharpe ratio', shortLabel: 'Sharpe', category: 'Risk-Adjusted', defaultOp: 'gte', defaultThreshold: 1.0, step: 0.2, min: -2, max: 10, unit: '', hint: 'Mean trade return divided by return standard deviation' },
  { id: 'sortinoRatio', label: 'Sortino ratio', shortLabel: 'Sortino', category: 'Risk-Adjusted', defaultOp: 'gte', defaultThreshold: 1.2, step: 0.2, min: -2, max: 15, unit: '', hint: 'Return divided by downside-only trade volatility' },
  { id: 'totalTrades', label: 'Closed trades', shortLabel: 'Trades', category: 'Activity', defaultOp: 'gte', defaultThreshold: 20, step: 5, min: 5, max: 1000, unit: '', hint: 'Minimum closed trades for statistical significance' },
  { id: 'winningTrades', label: 'Winning trades', shortLabel: 'Wins', category: 'Activity', defaultOp: 'gte', defaultThreshold: 10, step: 5, min: 1, max: 500, unit: '', hint: 'Minimum number of profitable closed trades' },
  { id: 'longWinRatePct', label: 'Long win rate %', shortLabel: 'L-WR', category: 'Activity', defaultOp: 'gte', defaultThreshold: 40, step: 5, min: 5, max: 95, unit: '%', hint: 'Win percentage specifically on long entries' },
  { id: 'shortWinRatePct', label: 'Short win rate %', shortLabel: 'S-WR', category: 'Activity', defaultOp: 'gte', defaultThreshold: 40, step: 5, min: 5, max: 95, unit: '%', hint: 'Win percentage specifically on short entries' },
  { id: 'mcDrawdown95Pct', label: 'Monte Carlo P95 DD %', shortLabel: 'MC DD', category: 'Monte Carlo', defaultOp: 'lte', defaultThreshold: 12, step: 0.5, min: 2, max: 50, unit: '%', hint: '95th-percentile worst drawdown across 400 shuffled paths' },
  { id: 'ftmoPassRatePct', label: 'Prop-firm pass %', shortLabel: 'Pass %', category: 'Monte Carlo', defaultOp: 'gte', defaultThreshold: 35, step: 5, min: 5, max: 99, unit: '%', hint: 'Simulated pass rate against the selected Stress Test prop firm (400 paths)' },
];

export interface PropFirmGateDefaults {
  maxDdPct: number;
  mcDrawdown95Pct: number;
  passRatePct: number;
  minTrades: number;
}

/** Resolves the prop-firm rule from an explicit goal mention, falling back to the user's selected Stress Test rule. */
export function resolvePropFirmRuleForGoal(
  goal: string,
  selectedRule: PropFirmRule,
  presets: readonly PropFirmRule[] = DEFAULT_PROP_FIRM_PRESETS,
): PropFirmRule {
  const g = goal.toLowerCase();
  if (g.includes('fundingpips') || g.includes('funding pips')) {
    return presets.find((r) => r.id.includes('fundingpips')) ?? selectedRule;
  }
  if (g.includes('funding traders') || g.includes('fundingtraders')) {
    return presets.find((r) => r.id.includes('fundingtraders')) ?? selectedRule;
  }
  if (g.includes('the5ers') || g.includes('5ers') || g.includes('high stakes')) {
    return presets.find((r) => r.id.includes('the5ers')) ?? selectedRule;
  }
  if (g.includes('ftmo') && (g.includes('1-step') || g.includes('1 step') || g.includes('200k'))) {
    return presets.find((r) => r.id.includes('ftmo-1step')) ?? selectedRule;
  }
  if (g.includes('ftmo') && (g.includes('2-step') || g.includes('2 step'))) {
    return presets.find((r) => r.id.includes('ftmo-2step')) ?? selectedRule;
  }
  return selectedRule;
}

/** Derives realistic IS/Monte Carlo gate thresholds aligned directly to the selected prop-firm rule. */
export function propFirmGateDefaults(rule: PropFirmRule): PropFirmGateDefaults {
  const maxDd = Math.max(3, Number(rule.maxDdPct.toFixed(1)));
  const mcFactor = rule.trailingDd ? 1.15 : 1.2;
  const mcDrawdown95Pct = Math.round(maxDd * mcFactor * 2) / 2;
  const passRatePct = rule.phase2TargetPct && rule.phase2TargetPct > 0 ? 35 : 40;
  return { maxDdPct: maxDd, mcDrawdown95Pct, passRatePct, minTrades: 35 };
}

/** Aligns default Monte Carlo / DD thresholds to the selected prop-firm rule unless explicitly overridden in `goal`. */
export function alignCriteriaToStressRule(
  criteria: readonly LoopCriterionRule[],
  goal: string,
  rule: PropFirmRule,
): LoopCriterionRule[] {
  const hasMc = criteria.some((c) => c.id === 'mcDrawdown95Pct' || c.id === 'ftmoPassRatePct');
  if (!hasMc) return criteria.map((c) => ({ ...c }));
  const defs = propFirmGateDefaults(rule);
  const explicitMcDd = /(?:mc|monte\s*carlo|p95)[^%\d]{0,16}\d+/i.test(goal);
  const explicitPass = /(?:ftmo|pass\s*rate|pass\s*%|pass\s*>=?)\s*(?:>=?|above|at\s*least)?\s*\d+/i.test(goal);
  const explicitDd = /(?:max\s*)?(?:drawdown|dd)\s*(?:<=?|under|below|max)?\s*\d+/i.test(goal);
  return criteria.map((c) => {
    if (c.id === 'mcDrawdown95Pct' && !explicitMcDd) return { ...c, threshold: defs.mcDrawdown95Pct };
    if (c.id === 'ftmoPassRatePct' && !explicitPass) return { ...c, threshold: defs.passRatePct };
    if (c.id === 'maxDrawdownPct' && !explicitDd) return { ...c, threshold: Math.min(c.threshold, defs.maxDdPct) };
    return { ...c };
  });
}

export function getCriterionMeta(id: LoopCriterionId): LoopCriterionMeta {
  return LOOP_CRITERIA_CATALOG.find((c) => c.id === id) ?? LOOP_CRITERIA_CATALOG[0];
}

export function computeUlcerIndex(report: BacktestReport): number {
  const curve = report.equityCurve;
  if (curve.length === 0) return 0;
  let sumSq = 0;
  for (const pt of curve) sumSq += pt.drawdownPct * pt.drawdownPct;
  return Number(Math.sqrt(sumSq / curve.length).toFixed(2));
}

function computeSortinoRatio(report: BacktestReport): number {
  const trades = report.trades;
  if (trades.length < 3 || report.config.initialCapital <= 0) return 0;
  const rets = trades.map((t) => t.netPnl / report.config.initialCapital);
  const mean = rets.reduce((a, b) => a + b, 0) / rets.length;
  const downSq = rets.filter((r) => r < 0).reduce((a, r) => a + r * r, 0);
  const downDev = Math.sqrt(downSq / rets.length);
  if (downDev <= 1e-9) return mean > 0 ? 5 : 0;
  return Number(((mean / downDev) * Math.sqrt(Math.min(252, trades.length))).toFixed(2));
}

export interface ComputedExtraMetrics {
  ulcerIndex: number;
  sortinoRatio: number;
  calmarRatio: number;
  mcDrawdown95Pct: number | null;
  ftmoPassRatePct: number | null;
}

export function computeExtraCriteriaMetrics(
  report: BacktestReport,
  criteria: readonly LoopCriterionRule[],
  stressRule: PropFirmRule = DEFAULT_PROP_FIRM_PRESETS[0],
): ComputedExtraMetrics {
  const ulcerIndex = computeUlcerIndex(report);
  const sortinoRatio = computeSortinoRatio(report);
  const dd = Math.max(0.1, report.metrics.maxDrawdownPct);
  const calmarRatio = Number((report.metrics.netProfitPct / dd).toFixed(2));

  const needsMc = criteria.some((c) => c.id === 'mcDrawdown95Pct' || c.id === 'ftmoPassRatePct');
  let mcDrawdown95Pct: number | null = null;
  let ftmoPassRatePct: number | null = null;
  if (needsMc && report.trades.length >= 5) {
    const stress = runJsFallbackStressTest({
      trades: report.trades.map((t) => ({ netPnl: t.netPnl, entryTime: t.entryTime, exitTime: t.exitTime })),
      initialCapital: report.config.initialCapital,
      rule: stressRule,
      simulations: 400,
      seed: 1337,
    });
    mcDrawdown95Pct = stress.mcMaxDdP95Pct;
    ftmoPassRatePct = stress.passRatePct;
  }
  return { ulcerIndex, sortinoRatio, calmarRatio, mcDrawdown95Pct, ftmoPassRatePct };
}

export function readCriterionValue(
  id: LoopCriterionId,
  report: BacktestReport,
  extra: ComputedExtraMetrics,
): number {
  const m = report.metrics;
  switch (id) {
    case 'totalTrades': return m.totalTrades;
    case 'profitFactor': return m.profitFactor;
    case 'maxDrawdownPct': return m.maxDrawdownPct;
    case 'netProfitPct': return m.netProfitPct;
    case 'winRatePct': return m.winRatePct;
    case 'sharpeRatio': return m.sharpeRatio;
    case 'sortinoRatio': return extra.sortinoRatio;
    case 'ulcerIndex': return extra.ulcerIndex;
    case 'expectancyUsd': return m.expectancyUsd;
    case 'avgRMultiple': return m.avgRMultiple;
    case 'payoffRatio': return m.payoffRatio;
    case 'calmarRatio': return extra.calmarRatio;
    case 'maxConsecutiveLosses': return m.maxConsecutiveLosses;
    case 'winningTrades': return m.winningTrades;
    case 'longWinRatePct': return m.longWinRatePct;
    case 'shortWinRatePct': return m.shortWinRatePct;
    case 'mcDrawdown95Pct': return extra.mcDrawdown95Pct ?? 100;
    case 'ftmoPassRatePct': return extra.ftmoPassRatePct ?? 0;
  }
}

export function criterionPasses(rule: LoopCriterionRule, value: number): boolean {
  if (!Number.isFinite(value)) return false;
  return rule.op === 'gte' ? value >= rule.threshold : value <= rule.threshold;
}

export function formatCriterionValue(meta: LoopCriterionMeta, val: number): string {
  const num = meta.step >= 1 ? String(Math.round(val)) : val.toFixed(meta.step < 0.2 ? 2 : 1);
  return meta.unit === '$' ? `$${num}` : `${num}${meta.unit}`;
}

export function extractLegacyGateTargets(criteria: readonly LoopCriterionRule[]): {
  minPf: number;
  maxDdPct: number;
  minTrades: number;
} {
  const pf = criteria.find((c) => c.id === 'profitFactor')?.threshold ?? 1.4;
  const dd = criteria.find((c) => c.id === 'maxDrawdownPct')?.threshold ?? 15;
  const trades = criteria.find((c) => c.id === 'totalTrades')?.threshold ?? 20;
  return { minPf: pf, maxDdPct: dd, minTrades: Math.round(trades) };
}

/** Parses natural-language PF / DD / Win Rate / Trades / Prop-Firm hints from a `/loop <goal>` prompt. */
export function parseGoalCriteriaHints(
  goal: string,
  base: readonly LoopCriterionRule[],
  stressRule: PropFirmRule = DEFAULT_PROP_FIRM_PRESETS[0],
): LoopCriterionRule[] {
  const next = base.map((c) => ({ ...c }));
  const upsert = (id: LoopCriterionId, op: LoopCriterionOp, threshold: number) => {
    const idx = next.findIndex((c) => c.id === id);
    if (idx >= 0) next[idx] = { id, op, threshold };
    else next.push({ id, op, threshold });
  };
  const pfM = /(?:profit\s*factor|pf)\s*(?:>=?|above|over|at\s*least)?\s*(\d+(?:\.\d+)?)/i.exec(goal);
  if (pfM) upsert('profitFactor', 'gte', Math.max(1.0, Math.min(5.0, Number(pfM[1]))));
  const ddM = /(?:drawdown|dd)\s*(?:<=?|under|below|max|less\s*than)?\s*(\d+(?:\.\d+)?)\s*%?/i.exec(goal);
  if (ddM) upsert('maxDrawdownPct', 'lte', Math.max(2, Math.min(60, Number(ddM[1]))));
  const wrM = /(?:win\s*rate|wr)\s*(?:>=?|above|over)?\s*(\d+(?:\.\d+)?)\s*%?/i.exec(goal);
  if (wrM) upsert('winRatePct', 'gte', Math.max(15, Math.min(90, Number(wrM[1]))));
  const trM = /(\d+)\+?\s*(?:closed\s*)?trades/i.exec(goal);
  if (trM) upsert('totalTrades', 'gte', Math.max(5, Math.min(500, Math.round(Number(trM[1])))));
  if (/\b(prop[- ]?firm|ftmo|fundingpips|the5ers|funding\s*traders|funded|challenge)\b/i.test(goal)) {
    const defs = propFirmGateDefaults(stressRule);
    if (!ddM) upsert('maxDrawdownPct', 'lte', defs.maxDdPct);
    if (!next.some((c) => c.id === 'ftmoPassRatePct')) upsert('ftmoPassRatePct', 'gte', defs.passRatePct);
    if (!next.some((c) => c.id === 'mcDrawdown95Pct')) upsert('mcDrawdown95Pct', 'lte', defs.mcDrawdown95Pct);
    const tradeRule = next.find((c) => c.id === 'totalTrades');
    if (!trM && tradeRule && tradeRule.threshold < defs.minTrades) tradeRule.threshold = defs.minTrades;
  }
  return next;
}
