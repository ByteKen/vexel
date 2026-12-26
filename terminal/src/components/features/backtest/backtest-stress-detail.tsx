import { RefreshCw, Sparkles } from 'lucide-react';
import { cn } from '@/lib/utils';
import { fmtCompactUsd, fmtSignedCompactUsd } from './backtest-view-utils';
import { MonteCarloFanChart } from './monte-carlo-fan-chart';
import type { StressTestResult } from '@/lib/backtest/backtest-stress.types';

export function stressToneClass(passRate: number): string {
  if (passRate >= 65) return 'border-bull/45 bg-bull/12 text-bull-bright';
  if (passRate >= 35) return 'border-amber-500/45 bg-amber-500/12 text-amber-300';
  return 'border-bear/45 bg-bear/12 text-bear-bright';
}

interface BacktestStressDetailProps {
  result: StressTestResult;
  simulations: number;
  loading: boolean;
  onSimulationsChange: (n: number) => void;
  onReroll: () => void;
}

export function BacktestStressDetail({
  result, simulations, loading, onSimulationsChange, onReroll,
}: BacktestStressDetailProps) {
  const fb = result.failureBreakdown;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-line bg-surface px-3 py-2">
        <div className="flex items-baseline gap-2.5">
          <span className="font-num text-[22px] font-bold leading-none text-ink">
            {result.passRatePct.toFixed(1)}%
          </span>
          <div className="flex flex-col">
            <span className="text-[10.5px] font-medium text-ink">
              {result.rule.firm} · {result.rule.name}
            </span>
            <span className="font-num text-[9.5px] text-ink-muted">
              {result.passedCount.toLocaleString()} / {result.simulations.toLocaleString()} pass · 95% CI {result.ci95LowPct.toFixed(1)}%–{result.ci95HighPct.toFixed(1)}%
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <span className={cn('rounded-[4px] border px-2 py-0.5 text-[10px] font-semibold', stressToneClass(result.passRatePct))}>
            {result.robustness}
          </span>
          <span className="inline-flex items-center gap-1 rounded-[4px] border border-line bg-surface-deep px-1.5 py-0.5 font-num text-[9.5px] text-ink-muted">
            <Sparkles className="h-2.5 w-2.5 text-ink-secondary" />
            {result.engine === 'rust' ? 'Rust' : 'JS'} · {result.durationMs}ms
          </span>
          <div className="flex rounded-[4px] border border-line bg-surface-deep p-0.5 font-num text-[9.5px]">
            {[1_000, 2_000, 5_000].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => onSimulationsChange(n)}
                className={cn(
                  'rounded-[3px] px-1.5 py-0.5 transition-colors cursor-pointer',
                  simulations === n ? 'bg-elevated font-semibold text-ink' : 'text-ink-muted hover:text-ink',
                )}
              >
                {n / 1000}k
              </button>
            ))}
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={onReroll}
            title="Re-roll Monte Carlo trade order seed"
            className="inline-flex h-[24px] items-center gap-1 rounded-[4px] border border-line bg-elevated px-2 text-[10px] font-medium text-ink-secondary hover:border-line-focus hover:text-ink disabled:opacity-40 cursor-pointer"
          >
            <RefreshCw className={cn('h-3 w-3', loading && 'animate-spin')} />
            <span>Re-roll</span>
          </button>
        </div>
      </div>

      <MonteCarloFanChart
        paths={result.samplePaths}
        medianPath={result.medianPath}
        targetPct={result.rule.targetPct}
        maxDdPct={result.rule.maxDdPct}
        passedCount={result.passedCount}
        failedCount={result.failedCount}
      />

      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
        <KpiTile label="Days to Funded" value={result.medianDaysToPass > 0 ? `${result.medianDaysToPass}d` : '—'} sub={`~${result.expectedAttempts.toFixed(1)} attempts avg`} />
        <KpiTile label="Est. Fees to Pass" value={fmtCompactUsd(result.expectedFeesUsd)} sub={`$${result.rule.feeUsd} per attempt`} />
        <KpiTile label="MC 95% Max DD" value={`-${result.mcMaxDdP95Pct.toFixed(1)}%`} sub={`P50 -${result.mcMaxDdP50Pct.toFixed(1)}% · Ruin ${result.riskOfRuinPct.toFixed(1)}%`} tone={result.mcMaxDdP95Pct < result.rule.maxDdPct ? 'bull' : 'bear'} />
        <KpiTile label="Expected Value" value={fmtSignedCompactUsd(result.expectedValueUsd)} sub={`Funded +5% prob ${result.payoutOnceFundedPct.toFixed(0)}%`} tone={result.expectedValueUsd >= 0 ? 'bull' : 'bear'} />
      </div>

      <div className="grid grid-cols-1 gap-1.5 xl:grid-cols-12">
        <div className="rounded-[6px] border border-line bg-surface p-2 xl:col-span-8">
          <div className="mb-1.5 flex items-center justify-between gap-2 text-[9.5px]">
            <span className="font-semibold uppercase tracking-[0.06em] text-ink-muted">Position-Size Multiplier Sweep</span>
            <span className="text-ink-muted">Pass rate at each multiple of backtest size</span>
          </div>
          <div className="grid grid-cols-4 gap-1 sm:grid-cols-8">
            {result.sizingSweep.map((pt) => (
              <div
                key={pt.multiplier}
                className={cn(
                  'flex flex-col items-center rounded-[4px] border px-1 py-1 font-num',
                  pt.isBestPass
                    ? 'border-bull/55 bg-bull/12 text-bull-bright'
                    : pt.multiplier === 1
                      ? 'border-line-focus bg-elevated text-ink'
                      : 'border-line-muted bg-surface-deep text-ink-secondary',
                )}
              >
                <span className="text-[10.5px] font-semibold">{pt.passRatePct.toFixed(0)}%</span>
                <span className="text-[9px] text-ink-muted">{pt.multiplier}×</span>
                {pt.isBestEv && <span className="mt-0.5 text-[7.5px] uppercase tracking-wider text-ink">Best EV</span>}
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-[6px] border border-line bg-surface p-2 xl:col-span-4">
          <span className="text-[9.5px] font-semibold uppercase tracking-[0.06em] text-ink-muted">Why Attempts Fail</span>
          {result.failedCount === 0 ? (
            <div className="py-2 text-[10.5px] text-bull-bright">Zero failed attempts in this batch.</div>
          ) : (
            <div className="mt-1.5 flex flex-col gap-1 font-num text-[10px]">
              <FailBar label="Max DD" pct={fb.maxDdPct} color="bg-bear-bright" />
              <FailBar label="Daily DD" pct={fb.dailyDdPct} color="bg-amber-400" />
              <FailBar label="Too Slow" pct={fb.tooSlowPct} color="bg-ink-muted" />
            </div>
          )}
        </div>
      </div>
    </>
  );
}

function KpiTile({ label, value, sub, tone }: { label: string; value: string; sub: string; tone?: 'bull' | 'bear' }) {
  return (
    <div className="rounded-[6px] border border-line bg-surface px-2.5 py-2">
      <div className="text-[9px] font-semibold uppercase tracking-[0.06em] text-ink-muted">{label}</div>
      <div className={cn('mt-0.5 font-num text-[14px] font-semibold', tone === 'bull' ? 'text-bull-bright' : tone === 'bear' ? 'text-bear-bright' : 'text-ink')}>
        {value}
      </div>
      <div className="mt-0.5 truncate font-num text-[9px] text-ink-muted">{sub}</div>
    </div>
  );
}

function FailBar({ label, pct, color }: { label: string; pct: number; color: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-14 shrink-0 text-ink-secondary">{label}</span>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-elevated">
        <div className={cn('h-full rounded-full', color)} style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />
      </div>
      <span className="w-9 text-right text-ink">{pct.toFixed(0)}%</span>
    </div>
  );
}
