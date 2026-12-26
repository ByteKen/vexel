import { CheckCircle2, Code2, Eye, FileBarChart2, Sparkles } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import type { LoopAttemptRecord } from '@/lib/backtest/backtest-loop.types';

interface BacktestLoopWinnersProps {
  winners: readonly LoopAttemptRecord[];
  running: boolean;
  onAddToChart: (winner: LoopAttemptRecord) => void;
  onOpenReport: (winner: LoopAttemptRecord) => void;
  onInspectCode: (winner: LoopAttemptRecord) => void;
}

export function BacktestLoopWinners({
  winners, running, onAddToChart, onOpenReport, onInspectCode,
}: BacktestLoopWinnersProps) {
  const reducedMotion = useReducedMotion();

  if (winners.length === 0) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-[7px] border border-dashed border-line-muted bg-surface-deep/55 px-3.5 py-2.5 text-[11px] text-ink-muted">
        <span className="inline-flex items-center gap-2">
          <Sparkles className={running ? 'h-3.5 w-3.5 shrink-0 animate-pulse text-bull-bright' : 'h-3.5 w-3.5 shrink-0 text-ink-muted'} />
          <span>
            {running
              ? 'Hunting for out-of-sample validated winners — passing strategies will pop in here automatically.'
              : 'No strategy cleared every gate + unseen OOS holdout. Inspect the closest runner-ups below or adjust criteria.'}
          </span>
        </span>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between px-0.5">
        <span className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-bull-bright">
          <CheckCircle2 className="h-3.5 w-3.5" />
          <span>Out-of-Sample Validated ({winners.length})</span>
        </span>
        <span className="text-[10px] text-ink-muted">Ranked by OOS hold-up score</span>
      </div>

      <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
        {winners.map((w) => (
          <WinnerCard
            key={w.id}
            winner={w}
            reducedMotion={Boolean(reducedMotion)}
            onAddToChart={() => onAddToChart(w)}
            onOpenReport={() => onOpenReport(w)}
            onInspectCode={() => onInspectCode(w)}
          />
        ))}
      </div>
    </div>
  );
}

function WinnerCard({
  winner, reducedMotion, onAddToChart, onOpenReport, onInspectCode,
}: {
  winner: LoopAttemptRecord;
  reducedMotion: boolean;
  onAddToChart: () => void;
  onOpenReport: () => void;
  onInspectCode: () => void;
}) {
  const isM = winner.isMetrics;
  const oosM = winner.oosMetrics;

  return (
    <motion.div
      layout={!reducedMotion}
      initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: 10, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={reducedMotion ? { duration: 0 } : { type: 'spring', stiffness: 360, damping: 28 }}
      className="flex flex-col gap-2.5 rounded-[8px] border border-bull/35 bg-surface p-3 shadow-sm"
    >
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-bull-bright/80 bg-bull/12 font-num text-[13px] font-bold text-bull-bright">
            {winner.oosHoldUpScore}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-[12px] font-semibold text-ink">{winner.name}</span>
              <span className="shrink-0 rounded-[4px] border border-line bg-elevated px-1.5 py-px font-num text-[9px] text-ink-muted">
                #{winner.attemptNo}
              </span>
            </div>
            <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-bull-bright">
              <span>Held up out of sample</span>
              <span className="text-ink-muted">· {winner.family}</span>
              {winner.variantLabel !== 'Default' && (
                <span className="truncate font-num text-[9px] text-ink-muted">({winner.variantLabel})</span>
              )}
            </div>
          </div>
        </div>
      </div>

      <p className="line-clamp-2 text-[10.5px] leading-relaxed text-ink-secondary">{winner.thesis}</p>

      <SplitEquityMini isCurve={winner.equityCurveIs} oosCurve={winner.equityCurveOos} />

      <div className="grid grid-cols-2 gap-1.5 font-num text-[10px]">
        <div className="rounded-[5px] border border-line-muted bg-surface-deep px-2 py-1.5">
          <div className="text-[8.5px] uppercase tracking-wider text-ink-muted">In-Sample</div>
          <div className="mt-0.5 text-ink">
            PF <strong>{isM?.profitFactor.toFixed(2) ?? '—'}</strong> · DD -{isM?.maxDrawdownPct.toFixed(1) ?? '0'}% · {isM?.totalTrades ?? 0}t
          </div>
        </div>
        <div className="rounded-[5px] border border-bull/25 bg-bull/[0.06] px-2 py-1.5">
          <div className="flex items-center justify-between gap-1 text-[8.5px] uppercase tracking-wider text-bull-bright/85">
            <span>Unseen OOS</span>
            {(oosM?.totalTrades ?? 0) < 20 && (
              <span title="Under 20 OOS trades — verify on more bars or higher trade frequency before trusting live." className="rounded bg-amber-500/15 px-1 py-px text-[7.5px] font-semibold text-amber-300">
                Low sample
              </span>
            )}
          </div>
          <div className="mt-0.5 text-bull-bright">
            PF <strong>{oosM?.profitFactor.toFixed(2) ?? '—'}</strong> · DD -{oosM?.maxDrawdownPct.toFixed(1) ?? '0'}% · {oosM?.totalTrades ?? 0}t
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1.5 pt-0.5">
        <button
          type="button"
          onClick={onAddToChart}
          className="inline-flex h-[28px] flex-1 items-center justify-center gap-1.5 rounded-[5px] bg-white px-2.5 text-[10.5px] font-semibold text-black hover:bg-neutral-200 cursor-pointer"
        >
          <Eye className="h-3 w-3" />
          <span>Add to chart</span>
        </button>
        <button
          type="button"
          onClick={onOpenReport}
          className="inline-flex h-[28px] flex-1 items-center justify-center gap-1.5 rounded-[5px] border border-line bg-elevated px-2.5 text-[10.5px] font-medium text-ink hover:border-line-focus cursor-pointer"
        >
          <FileBarChart2 className="h-3 w-3" />
          <span>Open report</span>
        </button>
        <button
          type="button"
          onClick={onInspectCode}
          title="Inspect Pine Script in Editor"
          className="flex h-[28px] w-[28px] shrink-0 items-center justify-center rounded-[5px] border border-line bg-elevated text-ink-secondary hover:border-line-focus hover:text-ink cursor-pointer"
        >
          <Code2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </motion.div>
  );
}

function SplitEquityMini({ isCurve, oosCurve }: { isCurve: readonly number[]; oosCurve: readonly number[] }) {
  const isEnd = isCurve[isCurve.length - 1] ?? 0;
  const combined = [...isCurve, ...oosCurve.map((v) => isEnd + v)];
  if (combined.length < 2) return null;
  let minV = 0;
  let maxV = 0;
  for (const v of combined) {
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }
  const span = Math.max(1, maxV - minV);
  const w = 260;
  const h = 44;
  const splitIdx = Math.max(0, isCurve.length - 1);
  const toX = (i: number) => 2 + (i / (combined.length - 1)) * (w - 4);
  const toY = (v: number) => 4 + (1 - (v - minV) / span) * (h - 8);
  const splitX = toX(splitIdx);
  const isPath = combined.slice(0, splitIdx + 1).map((v, i) => `${i === 0 ? 'M' : 'L'}${toX(i).toFixed(1)},${toY(v).toFixed(1)}`).join(' ');
  const oosPath = combined.slice(splitIdx).map((v, i) => `${i === 0 ? 'M' : 'L'}${toX(splitIdx + i).toFixed(1)},${toY(v).toFixed(1)}`).join(' ');

  return (
    <div className="h-[46px] w-full overflow-hidden rounded-[5px] border border-line-muted bg-surface-deep">
      <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="block h-full w-full">
        <rect x={splitX} y={0} width={w - splitX} height={h} fill="rgba(20, 212, 176, 0.08)" />
        <line x1={splitX} y1={0} x2={splitX} y2={h} stroke="rgba(20, 212, 176, 0.35)" strokeDasharray="2 2" strokeWidth="1" />
        <path d={isPath} fill="none" stroke="rgba(244, 244, 245, 0.8)" strokeWidth="1.4" vectorEffect="non-scaling-stroke" />
        {oosCurve.length > 0 && (
          <path d={oosPath} fill="none" stroke="#14d4b0" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
        )}
      </svg>
    </div>
  );
}
