import type { ScriptInputValue } from '@/lib/script/script.types';

export type LoopDirection = 'long_short' | 'long_only' | 'short_only';
export type LoopEngineMode = 'ai_discovery' | 'script_optimize';
export type LoopPhase = 'wizard' | 'running' | 'done';
export type LoopStopReason = 'target_reached' | 'time_budget' | 'cap_reached' | 'user_stopped' | 'ai_error' | null;

export type LoopCriterionId =
  | 'totalTrades'
  | 'profitFactor'
  | 'maxDrawdownPct'
  | 'netProfitPct'
  | 'winRatePct'
  | 'sharpeRatio'
  | 'sortinoRatio'
  | 'ulcerIndex'
  | 'expectancyUsd'
  | 'avgRMultiple'
  | 'payoffRatio'
  | 'calmarRatio'
  | 'maxConsecutiveLosses'
  | 'winningTrades'
  | 'longWinRatePct'
  | 'shortWinRatePct'
  | 'mcDrawdown95Pct'
  | 'ftmoPassRatePct';

export type LoopCriterionOp = 'gte' | 'lte';

export interface LoopCriterionRule {
  id: LoopCriterionId;
  op: LoopCriterionOp;
  threshold: number;
}

export interface LoopConfig {
  goal: string;
  direction: LoopDirection;
  mode: LoopEngineMode;
  oosPct: number;
  criteria: LoopCriterionRule[];
  targetWinners: number;
  timeBudgetMin: number;
  maxIdeas: number;
  sweepPerIdea: number;
}

export interface LoopMetricsSnapshot {
  profitFactor: number;
  maxDrawdownPct: number;
  netProfitPct: number;
  winRatePct: number;
  sharpeRatio: number;
  ulcerIndex: number;
  totalTrades: number;
}

export interface LoopAttemptRecord {
  id: string;
  attemptNo: number;
  name: string;
  family: string;
  thesis: string;
  code: string;
  inputOverrides: Record<string, ScriptInputValue>;
  variantLabel: string;
  /** 0=runs/trades, 1=primary performance, 2=risk/other IS criteria, 3=failed OOS, 4=passed OOS */
  reachedGate: 0 | 1 | 2 | 3 | 4;
  failedReason: string | null;
  isMetrics: LoopMetricsSnapshot | null;
  oosMetrics: LoopMetricsSnapshot | null;
  oosHoldUpScore: number;
  equityCurveIs: number[];
  equityCurveOos: number[];
  timestampMs: number;
}

export interface LoopStrategyProposal {
  name: string;
  family: string;
  thesis: string;
  code: string;
}

export interface LoopAttemptDigest {
  name: string;
  family: string;
  failedGate: string;
  isPf: number;
  isDdPct: number;
  isTrades: number;
  isWinRate: number;
}

export const DEFAULT_LOOP_CRITERIA: LoopCriterionRule[] = [
  { id: 'totalTrades', op: 'gte', threshold: 20 },
  { id: 'profitFactor', op: 'gte', threshold: 1.4 },
  { id: 'maxDrawdownPct', op: 'lte', threshold: 15 },
];

export const DEFAULT_LOOP_CONFIG: LoopConfig = {
  goal: '',
  direction: 'long_short',
  mode: 'ai_discovery',
  oosPct: 20,
  criteria: DEFAULT_LOOP_CRITERIA.map((c) => ({ ...c })),
  targetWinners: 2,
  timeBudgetMin: 30,
  maxIdeas: 240,
  sweepPerIdea: 6,
};
