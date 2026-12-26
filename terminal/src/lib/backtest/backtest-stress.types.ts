export interface BarWarehouseStats {
  symbol: string;
  timeframe: string;
  barCount: number;
  earliestTime: number | null;
  latestTime: number | null;
}

export interface StressTradeInput {
  netPnl: number;
  entryTime: number;
  exitTime: number;
}

export interface PropFirmRule {
  id: string;
  firm: string;
  name: string;
  accountSize: number;
  targetPct: number;
  phase2TargetPct?: number | null;
  dailyDdPct: number;
  maxDdPct: number;
  trailingDd: boolean;
  minTradingDays: number;
  maxCalendarDays: number;
  feeUsd: number;
  payoutSplitPct: number;
}

export interface StressTestRequest {
  trades: StressTradeInput[];
  initialCapital: number;
  rule: PropFirmRule;
  simulations: number;
  seed: number;
}

export interface StressSamplePath {
  passed: boolean;
  daysUsed?: number;
  points: number[];
}

export interface StressSizingPoint {
  multiplier: number;
  passRatePct: number;
  expectedValueUsd: number;
  isBestPass: boolean;
  isBestEv: boolean;
}

export interface StressFailureBreakdown {
  dailyDdPct: number;
  maxDdPct: number;
  tooSlowPct: number;
}

export interface StressTestResult {
  rule: PropFirmRule;
  simulations: number;
  passedCount: number;
  failedCount: number;
  passRatePct: number;
  ci95LowPct: number;
  ci95HighPct: number;
  robustness: 'Robust' | 'Moderate' | 'Fragile' | 'Unlikely' | string;
  medianDaysToPass: number;
  avgDaysToPass: number;
  expectedAttempts: number;
  expectedFeesUsd: number;
  payoutOnceFundedPct: number;
  expectedValueUsd: number;
  mcMaxDdP50Pct: number;
  mcMaxDdP95Pct: number;
  mcMaxDdP99Pct: number;
  riskOfRuinPct: number;
  failureBreakdown: StressFailureBreakdown;
  samplePaths: StressSamplePath[];
  medianPath: number[];
  sizingSweep: StressSizingPoint[];
  durationMs: number;
  engine: 'rust' | 'js-fallback';
}

export interface PropFirmMatchItem {
  rule: PropFirmRule;
  passRatePct: number;
  ci95LowPct: number;
  ci95HighPct: number;
  robustness: string;
  medianDaysToPass: number;
  expectedFeesUsd: number;
  expectedValueUsd: number;
  mcMaxDdP95Pct: number;
  medianPath: number[];
}

export interface PropFirmMatchSummary {
  passedFirms: number;
  totalFirms: number;
  simulationsPerFirm: number;
  durationMs: number;
  matches: PropFirmMatchItem[];
  engine: 'rust' | 'js-fallback';
}
