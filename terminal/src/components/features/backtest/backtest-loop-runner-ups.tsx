import { Code2, FileBarChart2 } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { rankClosestRunnerUps } from '@/lib/backtest/backtest-loop-summary';
import type { LoopAttemptRecord } from '@/lib/backtest/backtest-loop.types';

interface BacktestLoopRunnerUpsProps {
  attempts: readonly LoopAttemptRecord[];
  onOpenReport: (rec: LoopAttemptRecord) => void;
  onInspectCode: (rec: LoopAttemptRecord) => void;
}

export function BacktestLoopRunnerUps({
  attempts,
  onOpenReport,
  onInspectCode,
}: BacktestLoopRunnerUpsProps) {
  const reducedMotion = useReducedMotion();
  const runners = rankClosestRunnerUps(attempts, 10);
  if (runners.length === 0) return null;

  return (
    <div className="rounded-[8px] border border-line bg-surface">
      <div className="flex items-center justify-between border-b border-line-muted px-3 py-2 text-[10px] font-semibold uppercase tracking-[0.06em] text-ink-muted">
        <span>Closest Tested Candidates ({runners.length})</span>
        <span className="font-num font-normal">Ranked by gate &amp; In-Sample PF</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse font-num text-[10.5px]">
          <thead>
            <tr className="border-b border-line-muted bg-surface-deep/60 text-[9.5px] uppercase text-ink-muted">
              <th className="px-2.5 py-1.5 text-left">#</th>
              <th className="px-2.5 py-1.5 text-left">Strategy</th>
              <th className="px-2.5 py-1.5 text-center">IS Curve</th>
              <th className="px-2.5 py-1.5 text-right">IS PF</th>
              <th className="px-2.5 py-1.5 text-right">IS DD</th>
              <th className="px-2.5 py-1.5 text-right">Win %</th>
              <th className="px-2.5 py-1.5 text-right">Trades</th>
              <th className="px-2.5 py-1.5 text-left">Blocked By</th>
              <th className="px-2.5 py-1.5 text-right">Inspect</th>
            </tr>
          </thead>
          <tbody>
            {runners.map((r, idx) => (
              <motion.tr
                key={r.id}
                layout={reducedMotion ? false : 'position'}
                initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.16 }}
                className={
                  idx === 0
                    ? 'border-t border-line-muted/70 bg-white/[0.025] hover:bg-white/[0.04]'
                    : 'border-t border-line-muted/70 hover:bg-white/[0.025]'
                }
              >
                <td className="px-2.5 py-1.5 text-ink-muted">#{r.attemptNo}</td>
                <td className="max-w-[230px] px-2.5 py-1.5 font-sans text-ink">
                  <div className="flex items-center gap-1.5">
                    {idx === 0 && (
                      <span className="shrink-0 rounded-[3px] border border-bull/40 bg-bull/12 px-1 py-px font-num text-[8.5px] font-semibold text-bull-bright">
                        TOP
                      </span>
                    )}
                    <span className="truncate">{r.name}</span>
                    {r.variantLabel !== 'Default' && (
                      <span className="shrink-0 font-num text-[9.5px] text-ink-muted">({r.variantLabel})</span>
                    )}
                  </div>
                </td>
                <td className="px-2.5 py-1.5 text-center">
                  <MiniEquitySparkline curve={r.equityCurveIs} positive={(r.isMetrics?.profitFactor ?? 0) >= 1} />
                </td>
                <td className="px-2.5 py-1.5 text-right font-semibold text-ink">
                  {r.isMetrics?.profitFactor.toFixed(2) ?? '—'}
                </td>
                <td className="px-2.5 py-1.5 text-right text-bear-bright">
                  -{r.isMetrics?.maxDrawdownPct.toFixed(1) ?? '0'}%
                </td>
                <td className="px-2.5 py-1.5 text-right text-ink-secondary">
                  {r.isMetrics?.winRatePct.toFixed(1) ?? '0'}%
                </td>
                <td className="px-2.5 py-1.5 text-right text-ink-secondary">
                  {r.isMetrics?.totalTrades ?? 0}
                </td>
                <td className="px-2.5 py-1.5 text-amber-300/90">{r.failedReason ?? '—'}</td>
                <td className="px-2.5 py-1.5 text-right">
                  <span className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onOpenReport(r)}
                      title="Open full Backtest Report"
                      className="inline-flex h-[22px] items-center gap-1 rounded-[4px] border border-line bg-elevated px-1.5 font-sans text-[10px] text-ink transition-colors hover:border-line-focus cursor-pointer"
                    >
                      <FileBarChart2 className="h-3 w-3" />
                      <span>Report</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onInspectCode(r)}
                      title="Inspect Pine Script"
                      className="flex h-[22px] w-[22px] items-center justify-center rounded-[4px] border border-line bg-elevated text-ink-secondary transition-colors hover:border-line-focus hover:text-ink cursor-pointer"
                    >
                      <Code2 className="h-3 w-3" />
                    </button>
                  </span>
                </td>
              </motion.tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function MiniEquitySparkline({ curve, positive }: { curve: readonly number[]; positive: boolean }) {
  if (curve.length < 2) return <span className="text-[9px] text-ink-muted">—</span>;
  let minV = 0;
  let maxV = 0;
  for (const v of curve) {
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }
  const span = Math.max(1, maxV - minV);
  const w = 58;
  const h = 18;
  const toX = (i: number) => 1 + (i / (curve.length - 1)) * (w - 2);
  const toY = (v: number) => 2 + (1 - (v - minV) / span) * (h - 4);
  const zeroY = toY(0);
  const d = curve.map((v, i) => `${i === 0 ? 'M' : 'L'}${toX(i).toFixed(1)},${toY(v).toFixed(1)}`).join(' ');

  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="mx-auto block">
      <line x1={0} y1={zeroY} x2={w} y2={zeroY} stroke="rgba(255,255,255,0.12)" strokeDasharray="2 2" strokeWidth="1" />
      <path d={d} fill="none" stroke={positive ? '#14d4b0' : '#f5505e'} strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
