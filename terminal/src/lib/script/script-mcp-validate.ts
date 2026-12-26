import { getSymbolSpec } from '@/constants/symbols';
import { getMarketDataset } from '@/hooks/use-market-stream';
import { loadWarehouseBars, runStressTest } from '@/lib/backtest/backtest-engine-client';
import { splitBarsForOos } from '@/lib/backtest/backtest-loop-engine';
import { DEFAULT_PROP_FIRM_PRESETS } from '@/lib/backtest/backtest-stress-fallback';
import { runStrategyBacktestAsync } from '@/lib/backtest/backtest-worker-client';
import { isStrategyCode } from '@/lib/backtest/strategy-backtest-runner';
import { MAX_DEEP_WAREHOUSE_BARS, useBacktestStore } from '@/stores/backtest-state';
import { CUSTOM_RULE_ID, useBacktestStressStore } from '@/stores/backtest-stress-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import {
  collectStaticPineWarnings,
  summarizeBacktestReport,
  validatePineScriptLocally,
} from './script-validate-utils';
import type { BacktestConfig } from '@/lib/backtest/backtest.types';
import type { ScriptValidateReqPayload } from '@/lib/bridge/agent-client.types';
import type { Bar, SymbolCode, Timeframe } from '@/lib/market/market.types';
import type {
  PineValidationOosSummary,
  PineValidationReport,
  PineValidationStressSummary,
} from './script-validate-utils';

const DEFAULT_MCP_BAR_CAP = 20_000;

export function resolveEffectiveMcpBacktestConfig(
  base: BacktestConfig,
  req: Pick<ScriptValidateReqPayload, 'sizingMode' | 'riskPct' | 'spreadPips'>,
): BacktestConfig {
  return {
    ...base,
    sizingMode: req.sizingMode ?? base.sizingMode,
    riskPct: typeof req.riskPct === 'number' && req.riskPct > 0 ? req.riskPct : base.riskPct,
    spreadPips: typeof req.spreadPips === 'number' && req.spreadPips >= 0 ? req.spreadPips : base.spreadPips,
    fromDate: '',
    toDate: '',
    maxBars: null,
  };
}

export function resolveEffectiveBarCap(
  reqMaxBars: number | null | undefined,
  configMaxBars: number | null,
  availableBars: number,
): number {
  const cap = reqMaxBars && reqMaxBars > 0
    ? Math.min(MAX_DEEP_WAREHOUSE_BARS, Math.round(reqMaxBars))
    : configMaxBars && configMaxBars > 0
      ? Math.min(MAX_DEEP_WAREHOUSE_BARS, Math.round(configMaxBars))
      : DEFAULT_MCP_BAR_CAP;
  return Math.max(0, Math.min(availableBars, cap));
}

function parseErrorLine(msg: string): { line: number; col: number; message: string } {
  const m = /^Line\s+(\d+):\s*(.*)$/i.exec(msg.trim());
  return m ? { line: Math.max(1, Number(m[1])), col: 1, message: m[2] || msg } : { line: 1, col: 1, message: msg };
}

async function resolveMcpBars(
  sym: SymbolCode,
  tf: Timeframe,
  reqMaxBars: number | null | undefined,
  btConfigMaxBars: number | null,
): Promise<{ bars: readonly Bar[]; dataSource: string }> {
  const bt = useBacktestStore.getState();
  const liveBars = getMarketDataset(sym, tf).bars;
  const key = `${sym}:${tf}`;
  let rawBars: readonly Bar[] = liveBars;
  let source = `MT5 ${sym} ${tf}`;

  if (bt.dataSource === 'csv' && bt.csvDataset && bt.csvDataset.bars.length > 0) {
    rawBars = bt.csvDataset.bars;
    source = `CSV: ${bt.csvDataset.name}`;
  } else if (bt.warehouseKey === key && bt.warehouseBars.length > liveBars.length) {
    rawBars = bt.warehouseBars;
    source = `SQLite ${sym} ${tf}`;
  } else {
    const loadCap = Math.min(MAX_DEEP_WAREHOUSE_BARS, reqMaxBars ?? btConfigMaxBars ?? DEFAULT_MCP_BAR_CAP);
    const wh = await loadWarehouseBars(sym, tf, { maxBars: loadCap });
    if (wh.length > liveBars.length) {
      rawBars = wh;
      source = `SQLite ${sym} ${tf}`;
    }
  }

  const cap = resolveEffectiveBarCap(reqMaxBars, btConfigMaxBars, rawBars.length);
  const bars = cap > 0 && rawBars.length > cap ? rawBars.slice(-cap) : rawBars;
  return { bars, dataSource: `${source} (${bars.length.toLocaleString()} / ${rawBars.length.toLocaleString()} bars)` };
}

/** Runs MCP `validate_pine_script` using synced SQLite warehouse bars, active Backtest Settings, optional OOS split, and optional Rust stress test. */
export async function runMcpScriptValidation(req: ScriptValidateReqPayload): Promise<PineValidationReport> {
  const ws = useWorkspaceStore.getState();
  const btStore = useBacktestStore.getState();
  const sym = (req.symbol || ws.symbol) as SymbolCode;
  const tf = (req.timeframe || ws.timeframe) as Timeframe;
  const spec = getSymbolSpec(sym);
  const { bars, dataSource } = await resolveMcpBars(sym, tf, req.maxBars, btStore.config.maxBars);
  const cfg = resolveEffectiveMcpBacktestConfig(btStore.config, req);
  const configUsed = {
    initialCapital: cfg.initialCapital,
    sizingMode: cfg.sizingMode,
    defaultLots: cfg.defaultLots,
    riskPct: cfg.riskPct,
    spreadPips: cfg.spreadPips,
  };

  const trimmed = req.code.trim();
  const useDeepWorker = req.runBacktest && isStrategyCode(trimmed) && bars.length > 2_500;
  let report: PineValidationReport;
  let fullTrades: Array<{ netPnl: number; entryTime: number; exitTime: number }> = [];

  if (!useDeepWorker) {
    report = validatePineScriptLocally({
      code: req.code, bars, symbol: sym, timeframe: tf, spec, runBacktest: req.runBacktest, config: cfg, dataSource,
    });
    if (report.ok && report.isStrategy && req.runStressTest && bars.length >= 2) {
      const bt = await runStrategyBacktestAsync({
        scriptId: 'mcp-stress', scriptName: report.title ?? 'MCP Strategy', code: trimmed,
        inputOverrides: {}, bars, symbol: sym, timeframe: tf, spec, dataSourceLabel: dataSource, config: cfg,
      });
      fullTrades = bt.trades.map((t) => ({ netPnl: t.netPnl, entryTime: t.entryTime, exitTime: t.exitTime }));
    }
  } else {
    const warnings = collectStaticPineWarnings(trimmed);
    const bt = await runStrategyBacktestAsync({
      scriptId: 'mcp-validate', scriptName: 'MCP Strategy', code: trimmed,
      inputOverrides: {}, bars, symbol: sym, timeframe: tf, spec, dataSourceLabel: dataSource, config: cfg,
    });
    if (bt.error) {
      return {
        ok: false, engine: 'tavi-local-runtime', symbol: sym, timeframe: tf, barCount: bars.length,
        dataSource, configUsed, isStrategy: true, durationMs: Math.round(bt.durationMs * 10) / 10,
        error: parseErrorLine(bt.error), warnings,
      };
    }
    if (bt.metrics.totalTrades === 0) {
      warnings.push(`Strategy compiled cleanly across ${bars.length.toLocaleString()} bars but triggered 0 trades.`);
    }
    fullTrades = bt.trades.map((t) => ({ netPnl: t.netPnl, entryTime: t.entryTime, exitTime: t.exitTime }));
    report = {
      ok: true, engine: 'tavi-local-runtime', symbol: sym, timeframe: tf, barCount: bars.length,
      dataSource, configUsed, title: bt.scriptName, overlay: true, isStrategy: true,
      durationMs: Math.round(bt.durationMs * 10) / 10, error: null, warnings,
      backtest: summarizeBacktestReport(bt),
    };
  }

  if (report.ok && report.isStrategy && req.oosPct && bars.length >= 120) {
    const split = splitBarsForOos(bars, req.oosPct);
    const [isBt, oosBt] = await Promise.all([
      runStrategyBacktestAsync({
        scriptId: 'mcp-is', scriptName: report.title ?? 'MCP IS', code: trimmed, inputOverrides: {},
        bars: split.inSampleBars, symbol: sym, timeframe: tf, spec, dataSourceLabel: 'IS', config: cfg,
      }),
      runStrategyBacktestAsync({
        scriptId: 'mcp-oos', scriptName: report.title ?? 'MCP OOS', code: trimmed, inputOverrides: {},
        bars, symbol: sym, timeframe: tf, spec, dataSourceLabel: 'OOS',
        config: { ...cfg, fromDate: new Date(split.splitTime * 1000).toISOString() },
      }),
    ]);
    const oos: PineValidationOosSummary = {
      oosPct: req.oosPct,
      isBars: split.inSampleBars.length,
      oosBars: split.oosBarCount,
      isRange: `${split.isStartIso}..${split.splitIso}`,
      oosRange: `${split.splitIso}..${split.oosEndIso}`,
      inSample: isBt.error ? null : summarizeBacktestReport(isBt),
      outOfSample: oosBt.error ? null : summarizeBacktestReport(oosBt),
    };
    report.oos = oos;
  }

  if (report.ok && report.isStrategy && req.runStressTest && fullTrades.length >= 5) {
    const st = useBacktestStressStore.getState();
    const rule = st.selectedRuleId === CUSTOM_RULE_ID
      ? st.customRule
      : (st.presets.find((r) => r.id === st.selectedRuleId) ?? st.presets[0] ?? DEFAULT_PROP_FIRM_PRESETS[0]);
    const mc = await runStressTest({
      trades: fullTrades, initialCapital: cfg.initialCapital, rule, simulations: 1_000, seed: 2026_0701,
    });
    const stress: PineValidationStressSummary = {
      engine: mc.engine, firm: rule.firm, ruleName: rule.name,
      passRatePct: mc.passRatePct, ci95LowPct: mc.ci95LowPct, ci95HighPct: mc.ci95HighPct,
      mcMaxDdP95Pct: mc.mcMaxDdP95Pct, expectedValueUsd: mc.expectedValueUsd,
      ruinProbPct: mc.riskOfRuinPct, verdict: mc.robustness,
    };
    report.stressTest = stress;
  }

  return report;
}
