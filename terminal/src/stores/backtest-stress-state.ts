import { create } from 'zustand';
import {
  getPropFirmPresets,
  matchPropFirms,
  runStressTest,
} from '@/lib/backtest/backtest-engine-client';
import { DEFAULT_PROP_FIRM_PRESETS } from '@/lib/backtest/backtest-stress-fallback';
import type {
  PropFirmMatchSummary,
  PropFirmRule,
  StressTestResult,
  StressTradeInput,
} from '@/lib/backtest/backtest-stress.types';
import type { BacktestReport } from '@/lib/backtest/backtest.types';

export const CUSTOM_RULE_ID = 'custom-challenge';

const DEFAULT_CUSTOM_RULE: PropFirmRule = {
  id: CUSTOM_RULE_ID,
  firm: 'Custom',
  name: 'Custom Rules',
  accountSize: 100_000,
  targetPct: 10,
  dailyDdPct: 5,
  maxDdPct: 10,
  trailingDd: false,
  minTradingDays: 4,
  maxCalendarDays: 90,
  feeUsd: 500,
  payoutSplitPct: 80,
};

function toStressTrades(report: BacktestReport): StressTradeInput[] {
  return report.trades.map((t) => ({
    netPnl: t.netPnl,
    entryTime: t.entryTime,
    exitTime: t.exitTime,
  }));
}

function reportKey(report: BacktestReport): string {
  const first = report.trades[0]?.id ?? '';
  const last = report.trades[report.trades.length - 1]?.id ?? '';
  return `${report.scriptId}|${report.symbol}|${report.timeframe}|${report.trades.length}|${report.metrics.netProfit.toFixed(2)}|${first}|${last}`;
}

interface BacktestStressStore {
  presets: PropFirmRule[];
  selectedRuleId: string;
  customRule: PropFirmRule;
  simulations: number;
  seed: number;
  evaluatedReportKey: string | null;
  matchSummary: PropFirmMatchSummary | null;
  activeResult: StressTestResult | null;
  loadingMatch: boolean;
  loadingStress: boolean;
  error: string | null;

  hydratePresets: () => Promise<void>;
  evaluateReport: (report: BacktestReport | null, force?: boolean) => Promise<void>;
  selectRule: (ruleId: string, report: BacktestReport | null) => Promise<void>;
  updateCustomRule: (patch: Partial<PropFirmRule>, report: BacktestReport | null) => Promise<void>;
  setSimulations: (sims: number, report: BacktestReport | null) => Promise<void>;
  rerollSeed: (report: BacktestReport | null) => Promise<void>;
  clear: () => void;
}

let stressSeq = 0;

export const useBacktestStressStore = create<BacktestStressStore>((set, get) => {
  const resolveRule = (ruleId: string): PropFirmRule => {
    const s = get();
    if (ruleId === CUSTOM_RULE_ID) return s.customRule;
    return s.presets.find((r) => r.id === ruleId) ?? s.presets[0] ?? DEFAULT_PROP_FIRM_PRESETS[0];
  };

  const runSingle = async (report: BacktestReport, ruleId: string, sims: number, seed: number) => {
    const seq = ++stressSeq;
    const rule = resolveRule(ruleId);
    set({ loadingStress: true, error: null });
    try {
      const res = await runStressTest({
        trades: toStressTrades(report),
        initialCapital: report.config.initialCapital,
        rule,
        simulations: sims,
        seed,
      });
      if (seq !== stressSeq) return;
      set({ activeResult: res, loadingStress: false });
    } catch (err) {
      if (seq !== stressSeq) return;
      set({
        activeResult: null,
        loadingStress: false,
        error: err instanceof Error ? err.message : 'Stress test failed.',
      });
    }
  };

  return {
    presets: [...DEFAULT_PROP_FIRM_PRESETS],
    selectedRuleId: DEFAULT_PROP_FIRM_PRESETS[0].id,
    customRule: { ...DEFAULT_CUSTOM_RULE },
    simulations: 2_000,
    seed: 2026_0701,
    evaluatedReportKey: null,
    matchSummary: null,
    activeResult: null,
    loadingMatch: false,
    loadingStress: false,
    error: null,

    hydratePresets: async () => {
      const loaded = await getPropFirmPresets();
      if (loaded.length > 0) set({ presets: loaded });
    },

    evaluateReport: async (report, force = false) => {
      if (!report || report.error || report.trades.length < 3) {
        set({
          evaluatedReportKey: null,
          matchSummary: null,
          activeResult: null,
          loadingMatch: false,
          loadingStress: false,
          error: report && !report.error && report.trades.length < 3
            ? 'Run a strategy with at least 3 closed trades to unlock Monte Carlo stress testing.'
            : null,
        });
        return;
      }
      const key = reportKey(report);
      if (!force && get().evaluatedReportKey === key && get().matchSummary && get().activeResult) return;

      const { selectedRuleId, simulations, seed } = get();
      set({ loadingMatch: true, loadingStress: true, error: null, evaluatedReportKey: key });
      const trades = toStressTrades(report);
      const matchPromise = matchPropFirms(trades, report.config.initialCapital, simulations, seed)
        .then((summary) => {
          if (get().evaluatedReportKey !== key) return;
          set({ matchSummary: summary, loadingMatch: false });
        })
        .catch(() => {
          if (get().evaluatedReportKey === key) set({ loadingMatch: false });
        });

      await Promise.all([matchPromise, runSingle(report, selectedRuleId, simulations, seed)]);
    },

    selectRule: async (ruleId, report) => {
      set({ selectedRuleId: ruleId });
      if (!report || report.error || report.trades.length < 3) return;
      const { simulations, seed } = get();
      await runSingle(report, ruleId, simulations, seed);
    },

    updateCustomRule: async (patch, report) => {
      const nextCustom = { ...get().customRule, ...patch, id: CUSTOM_RULE_ID };
      set({ customRule: nextCustom, selectedRuleId: CUSTOM_RULE_ID });
      if (!report || report.error || report.trades.length < 3) return;
      const { simulations, seed } = get();
      await runSingle(report, CUSTOM_RULE_ID, simulations, seed);
    },

    setSimulations: async (sims, report) => {
      const clamped = Math.max(200, Math.min(10_000, Math.round(sims)));
      set({ simulations: clamped });
      if (!report || report.error || report.trades.length < 3) return;
      await get().evaluateReport(report, true);
    },

    rerollSeed: async (report) => {
      const nextSeed = Math.floor(Math.random() * 0x7fff_ffff) + 1;
      set({ seed: nextSeed });
      if (!report || report.error || report.trades.length < 3) return;
      await get().evaluateReport(report, true);
    },

    clear: () => {
      stressSeq += 1;
      set({ evaluatedReportKey: null, matchSummary: null, activeResult: null, loadingMatch: false, loadingStress: false, error: null });
    },
  };
});
