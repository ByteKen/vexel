import { DEFAULT_BACKTEST_CONFIG } from '@/lib/backtest/backtest.types';
import { isStrategyCode, runStrategyBacktest } from '@/lib/backtest/strategy-backtest-runner';
import { evaluateScript } from './script-runtime';
import type { BacktestConfig, BacktestReport } from '@/lib/backtest/backtest.types';
import type { Bar, SymbolCode, SymbolSpec, Timeframe } from '@/lib/market/market.types';

export interface PineValidationBacktestSummary {
  totalTrades: number;
  winningTrades: number;
  losingTrades: number;
  winRatePct: number;
  netProfit: number;
  netProfitPct: number;
  profitFactor: number;
  maxDrawdownPct: number;
  expectancyUsd: number;
  avgRMultiple: number;
  sharpeRatio: number;
}

export interface PineValidationOosSummary {
  oosPct: number;
  isBars: number;
  oosBars: number;
  isRange: string;
  oosRange: string;
  inSample: PineValidationBacktestSummary | null;
  outOfSample: PineValidationBacktestSummary | null;
}

export interface PineValidationStressSummary {
  engine: 'rust' | 'js-fallback';
  firm: string;
  ruleName: string;
  passRatePct: number;
  ci95LowPct: number;
  ci95HighPct: number;
  mcMaxDdP95Pct: number;
  expectedValueUsd: number;
  ruinProbPct: number;
  verdict: string;
}

export interface PineValidationReport {
  ok: boolean;
  engine: 'tavi-local-runtime';
  symbol: string;
  timeframe: string;
  barCount: number;
  dataSource?: string;
  configUsed?: {
    initialCapital: number;
    sizingMode: string;
    defaultLots: number;
    riskPct: number;
    spreadPips: number;
  };
  title?: string;
  overlay?: boolean;
  isStrategy: boolean;
  durationMs: number;
  error: { line: number; col: number; message: string } | null;
  warnings: string[];
  outputs?: {
    inputs: number;
    plots: number;
    shapes: number;
    hlines: number;
    boxes: number;
    labels: number;
    lines: number;
    signals: number;
  };
  backtest?: PineValidationBacktestSummary | null;
  oos?: PineValidationOosSummary | null;
  stressTest?: PineValidationStressSummary | null;
}

const WARNING_PATTERNS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\btable\./, '`table.*` is not supported in Tavi’s local Pine runtime.'],
  [/\bpolyline\./, '`polyline.*` is not supported in Tavi’s local Pine runtime.'],
  [/\bmap\./, '`map.*` is not supported in Tavi’s local Pine runtime.'],
  [/\bmatrix\./, '`matrix.*` is not supported in Tavi’s local Pine runtime.'],
  [/\bshortname\s*=/, 'Use Pine v5 `shorttitle=` instead of `shortname=`.'],
  [/barmerge\.lookahead_on\b/, '`barmerge.lookahead_on` can repaint historical HTF bars; prefer `barmerge.lookahead_off`.'],
];

export function collectStaticPineWarnings(code: string): string[] {
  const warnings: string[] = [];
  const lines = code.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const clean = lines[i].split('//')[0] ?? '';
    for (const [re, msg] of WARNING_PATTERNS) {
      if (re.test(clean)) warnings.push(`Line ${i + 1}: ${msg}`);
    }
  }
  return warnings.slice(0, 8);
}

export function summarizeBacktestReport(bt: BacktestReport): PineValidationBacktestSummary {
  const m = bt.metrics;
  return {
    totalTrades: m.totalTrades,
    winningTrades: m.winningTrades,
    losingTrades: m.losingTrades,
    winRatePct: Math.round(m.winRatePct * 10) / 10,
    netProfit: Math.round(m.netProfit * 100) / 100,
    netProfitPct: Math.round(m.netProfitPct * 100) / 100,
    profitFactor: Number.isFinite(m.profitFactor) ? Math.round(m.profitFactor * 100) / 100 : 0,
    maxDrawdownPct: Math.round(m.maxDrawdownPct * 100) / 100,
    expectancyUsd: Math.round(m.expectancyUsd * 100) / 100,
    avgRMultiple: Math.round(m.avgRMultiple * 100) / 100,
    sharpeRatio: Math.round(m.sharpeRatio * 100) / 100,
  };
}

/** Compiles, executes, and optionally backtests Pine Script v5 directly in Tavi's local runtime. */
export function validatePineScriptLocally(params: {
  code: string;
  bars: readonly Bar[];
  symbol: SymbolCode;
  timeframe: Timeframe;
  spec: SymbolSpec;
  runBacktest?: boolean;
  config?: BacktestConfig;
  dataSource?: string;
}): PineValidationReport {
  const {
    code, bars, symbol, timeframe, spec, runBacktest = true,
    config = DEFAULT_BACKTEST_CONFIG, dataSource,
  } = params;
  const trimmed = code.trim();
  const warnings = collectStaticPineWarnings(trimmed);
  const strategyFlag = isStrategyCode(trimmed);
  const configUsed = {
    initialCapital: config.initialCapital,
    sizingMode: config.sizingMode,
    defaultLots: config.defaultLots,
    riskPct: config.riskPct,
    spreadPips: config.spreadPips,
  };

  if (!trimmed) {
    return {
      ok: false, engine: 'tavi-local-runtime', symbol, timeframe, barCount: bars.length,
      isStrategy: false, durationMs: 0,
      error: { line: 1, col: 1, message: 'Pine Script source is empty.' }, warnings,
    };
  }

  const mintick = Number((1 / Math.pow(10, spec.precision)).toFixed(spec.precision));
  const res = evaluateScript(trimmed, bars, { symbol, timeframe, mintick });

  if (!res.ok) {
    return {
      ok: false, engine: 'tavi-local-runtime', symbol, timeframe, barCount: bars.length,
      isStrategy: strategyFlag, durationMs: Math.round(res.durationMs * 10) / 10,
      error: res.error ?? { line: 1, col: 1, message: 'Script failed to evaluate.' },
      warnings,
    };
  }

  const outputs = {
    inputs: res.inputs.length,
    plots: res.plots.length,
    shapes: res.shapes.length,
    hlines: res.hlines.length,
    boxes: res.boxes?.length ?? 0,
    labels: res.labels?.length ?? 0,
    lines: res.lines?.length ?? 0,
    signals: res.signalCount,
  };

  let backtest: PineValidationBacktestSummary | null = null;
  if (runBacktest && res.isStrategy && bars.length >= 2) {
    const bt = runStrategyBacktest({
      scriptId: 'ai-validate',
      scriptName: res.title || 'AI Strategy',
      code: trimmed,
      inputOverrides: {},
      bars,
      symbol,
      timeframe,
      spec,
      dataSourceLabel: dataSource ?? `${symbol} ${timeframe} (${bars.length} bars)`,
      config,
    });
    if (!bt.error) {
      backtest = summarizeBacktestReport(bt);
      if (bt.metrics.totalTrades === 0) {
        warnings.push(`Strategy compiled cleanly across ${bars.length} bars but triggered 0 trades.`);
      }
    } else {
      warnings.push(bt.error);
    }
  } else if (bars.length < 2) {
    warnings.push('No loaded MT5 bars for this symbol/timeframe; syntax validated without bar simulation.');
  }

  return {
    ok: true,
    engine: 'tavi-local-runtime',
    symbol,
    timeframe,
    barCount: bars.length,
    dataSource,
    configUsed,
    title: res.title,
    overlay: res.overlay,
    isStrategy: res.isStrategy,
    durationMs: Math.round(res.durationMs * 10) / 10,
    error: null,
    warnings,
    outputs,
    backtest,
  };
}
