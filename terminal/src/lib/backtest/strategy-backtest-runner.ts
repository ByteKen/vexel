import { evaluateScript } from '@/lib/script/script-runtime';
import { computeBacktestMetrics } from './backtest-metrics';
import type { Bar, SymbolCode, SymbolSpec, Timeframe } from '@/lib/market/market.types';
import type { ScriptInputValue, StrategyCostOptions } from '@/lib/script/script.types';
import type { BacktestConfig, BacktestReport } from './backtest.types';

export interface RunStrategyBacktestParams {
  scriptId: string;
  scriptName: string;
  code: string;
  inputOverrides: Record<string, ScriptInputValue>;
  bars: readonly Bar[];
  symbol: SymbolCode;
  timeframe: Timeframe;
  spec: SymbolSpec;
  dataSourceLabel: string;
  config: BacktestConfig;
}

export function isStrategyCode(code: string): boolean {
  return /\bstrategy\s*\(/.test(code) || /\bstrategy\.(entry|order|close|exit)\s*\(/.test(code);
}

function parseIsoBoundary(dateStr: string, endOfDay: boolean): number | null {
  const trimmed = dateStr.trim();
  if (!trimmed) return null;
  const suffix = endOfDay ? 'T23:59:59Z' : 'T00:00:00Z';
  const ms = Date.parse(trimmed.includes('T') ? trimmed : `${trimmed}${suffix}`);
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
}

export function runStrategyBacktest(params: RunStrategyBacktestParams): BacktestReport {
  const { scriptId, scriptName, code, inputOverrides, bars: rawBars, symbol, timeframe, spec, dataSourceLabel, config } = params;
  const fromTime = parseIsoBoundary(config.fromDate, false);
  const toTime = parseIsoBoundary(config.toDate, true);
  const hasDateRange = fromTime !== null || toTime !== null;
  const bars = !hasDateRange && config.maxBars !== null && config.maxBars > 0 && rawBars.length > config.maxBars
    ? rawBars.slice(-config.maxBars)
    : rawBars;
  const mintick = Number((1 / Math.pow(10, spec.precision)).toFixed(spec.precision));
  const pnlPerPriceUnit = (config.sizingMode === 'lots' || config.sizingMode === 'risk') && spec.pipSize > 0
    ? spec.pipValuePerLot / spec.pipSize
    : 1;

  const strategyCosts: StrategyCostOptions = {
    initialCapital: config.initialCapital > 0 ? config.initialCapital : 10_000,
    defaultQty: config.defaultLots > 0 ? config.defaultLots : 0.1,
    riskPct: config.sizingMode === 'risk' && config.riskPct > 0 ? config.riskPct : 0,
    pnlPerPriceUnit,
    halfSpread: (Math.max(0, config.spreadPips) * spec.pipSize) / 2,
    slippage: Math.max(0, config.slippagePips) * spec.pipSize,
    commissionPerLot: Math.max(0, config.commissionPerLot),
    fromTime,
    toTime,
  };

  const emptyMetrics = computeBacktestMetrics([], [], strategyCosts.initialCapital ?? 10_000, strategyCosts.initialCapital ?? 10_000);
  if (bars.length < 2) {
    return {
      scriptId, scriptName, symbol, timeframe, dataSourceLabel,
      totalBars: bars.length, evaluatedBars: 0, fromTime: 0, toTime: 0,
      config, metrics: emptyMetrics, trades: [], equityCurve: [], openPosition: null,
      durationMs: 0, error: 'Load MT5 history or import a CSV file with at least 2 bars to backtest.',
    };
  }

  if (fromTime !== null && toTime !== null && fromTime > toTime) {
    return {
      scriptId, scriptName, symbol, timeframe, dataSourceLabel,
      totalBars: bars.length, evaluatedBars: 0, fromTime: bars[0].time, toTime: bars[bars.length - 1].time,
      config, metrics: emptyMetrics, trades: [], equityCurve: [], openPosition: null,
      durationMs: 0, error: 'Invalid date window: From Date cannot be later than To Date.',
    };
  }

  if (hasDateRange) {
    let matched = 0;
    for (const b of bars) {
      if (fromTime !== null && b.time < fromTime) continue;
      if (toTime !== null && b.time > toTime) continue;
      matched += 1;
    }
    if (matched < 2) {
      const startIso = new Date(bars[0].time * 1000).toISOString().slice(0, 10);
      const endIso = new Date(bars[bars.length - 1].time * 1000).toISOString().slice(0, 10);
      const msg = toTime !== null && toTime < bars[0].time
        ? `No loaded candles in selected dates (loaded range: ${startIso} to ${endIso}). Click Fetch to Date or adjust Settings.`
        : `No candles found in selected date window (loaded range: ${startIso} to ${endIso}). Adjust or clear dates in Settings.`;
      return {
        scriptId, scriptName, symbol, timeframe, dataSourceLabel,
        totalBars: bars.length, evaluatedBars: matched, fromTime: bars[0].time, toTime: bars[bars.length - 1].time,
        config, metrics: emptyMetrics, trades: [], equityCurve: [], openPosition: null,
        durationMs: 0, error: msg,
      };
    }
  }

  const res = evaluateScript(code, bars, { symbol, timeframe, mintick, inputOverrides, strategyCosts });
  if (!res.ok) {
    return {
      scriptId, scriptName, symbol, timeframe, dataSourceLabel,
      totalBars: bars.length, evaluatedBars: 0, fromTime: bars[0].time, toTime: bars[bars.length - 1].time,
      config, metrics: emptyMetrics, trades: [], equityCurve: [], openPosition: null,
      durationMs: res.durationMs,
      error: res.error ? `Line ${res.error.line}: ${res.error.message}` : 'Script failed to evaluate.',
    };
  }
  if (!res.isStrategy || !res.strategySummary) {
    return {
      scriptId, scriptName: res.title || scriptName, symbol, timeframe, dataSourceLabel,
      totalBars: bars.length, evaluatedBars: bars.length, fromTime: bars[0].time, toTime: bars[bars.length - 1].time,
      config, metrics: emptyMetrics, trades: [], equityCurve: [], openPosition: null,
      durationMs: res.durationMs,
      error: 'Selected script is an indicator. Add strategy(...) + strategy.entry() calls to run a backtest.',
    };
  }

  const summary = res.strategySummary;
  const metrics = computeBacktestMetrics(summary.trades, summary.equityCurve, summary.initialCapital, summary.finalEquity);
  const firstEq = summary.equityCurve[0];
  const lastEq = summary.equityCurve[summary.equityCurve.length - 1];

  return {
    scriptId,
    scriptName: res.title && res.title !== 'Untitled Script' ? res.title : scriptName,
    symbol,
    timeframe,
    dataSourceLabel,
    totalBars: bars.length,
    evaluatedBars: summary.equityCurve.length,
    fromTime: firstEq?.time ?? bars[0].time,
    toTime: lastEq?.time ?? bars[bars.length - 1].time,
    config,
    metrics,
    trades: summary.trades,
    equityCurve: summary.equityCurve,
    openPosition: summary.openPosition,
    durationMs: res.durationMs,
    error: null,
  };
}
