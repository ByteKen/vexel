import { formatCompactSignedMoney } from '@/lib/history/performance-calendar-utils';
import { formatSignedMoney } from '@/lib/risk/risk-utils';
import { cn } from '@/lib/utils';
import type { EquityCurvePoint, PerformanceSummary } from '@/lib/history/performance-calendar-utils';

interface HistoryKpiStripProps {
  summary: PerformanceSummary;
  curve: EquityCurvePoint[];
  scopeLabel: string;
}

export function HistoryKpiStrip({ summary, curve, scopeLabel }: HistoryKpiStripProps) {
  const pfLabel =
    summary.profitFactor === null
      ? '—'
      : Number.isFinite(summary.profitFactor)
        ? summary.profitFactor.toFixed(2)
        : '∞';
  const netTone =
    summary.netPnl > 0.004
      ? 'text-bull-bright'
      : summary.netPnl < -0.004
        ? 'text-bear-bright'
        : 'text-ink';
  const decisive = summary.wins + summary.losses;
  const winWidth = decisive > 0 ? (summary.wins / decisive) * 100 : 0;

  return (
    <div className="grid grid-cols-2 gap-2 border-b border-line bg-surface-deep px-4 py-3 md:grid-cols-3 lg:grid-cols-6">
      <div className="flex flex-col justify-between rounded-[5px] border border-line bg-elevated px-3 py-2">
        <span className="text-[9.5px] font-semibold uppercase tracking-[0.07em] text-ink-muted">
          Net P&amp;L · {scopeLabel}
        </span>
        <span className={cn('mt-1 font-num text-[15px] font-semibold leading-tight', netTone)}>
          {summary.totalTrades > 0 ? formatSignedMoney(summary.netPnl) : '$0.00'}
        </span>
        <span className="mt-0.5 font-num text-[9.5px] text-ink-muted">
          {summary.totalTrades > 0
            ? `Exp ${formatCompactSignedMoney(summary.expectancy)} / trade`
            : 'No closed deals'}
        </span>
      </div>

      <div className="flex flex-col justify-between rounded-[5px] border border-line bg-elevated px-3 py-2">
        <span className="text-[9.5px] font-semibold uppercase tracking-[0.07em] text-ink-muted">
          Win Rate
        </span>
        <div className="mt-1 flex items-baseline gap-1.5 font-num">
          <span className="text-[15px] font-semibold leading-tight text-ink">
            {decisive > 0 ? `${summary.winRatePct.toFixed(1)}%` : '—'}
          </span>
          <span className="text-[9.5px] text-ink-muted">
            <span className="text-bull-bright">{summary.wins}W</span> ·{' '}
            <span className="text-bear-bright">{summary.losses}L</span>
          </span>
        </div>
        <div className="mt-1.5 flex h-1.5 w-full overflow-hidden rounded-full bg-surface-deep">
          {decisive > 0 && (
            <>
              <div className="h-full bg-bull" style={{ width: `${winWidth}%` }} />
              <div className="h-full bg-bear" style={{ width: `${100 - winWidth}%` }} />
            </>
          )}
        </div>
      </div>

      <div className="flex flex-col justify-between rounded-[5px] border border-line bg-elevated px-3 py-2">
        <span className="text-[9.5px] font-semibold uppercase tracking-[0.07em] text-ink-muted">
          Profit Factor
        </span>
        <span className="mt-1 font-num text-[15px] font-semibold leading-tight text-ink">
          {pfLabel}
        </span>
        <span className="mt-0.5 truncate font-num text-[9.5px] text-ink-muted">
          <span className="text-bull-bright">+{formatCompactSignedMoney(summary.grossProfit).replace('+', '')}</span>
          {' / '}
          <span className="text-bear-bright">-{formatCompactSignedMoney(summary.grossLoss).replace('+', '')}</span>
        </span>
      </div>

      <div className="flex flex-col justify-between rounded-[5px] border border-line bg-elevated px-3 py-2">
        <span className="text-[9.5px] font-semibold uppercase tracking-[0.07em] text-ink-muted">
          Avg Win / Loss
        </span>
        <div className="mt-1 flex items-baseline gap-1 font-num text-[12px] font-semibold leading-tight">
          <span className="text-bull-bright">
            {summary.wins > 0 ? formatCompactSignedMoney(summary.avgWin) : '—'}
          </span>
          <span className="text-ink-muted">/</span>
          <span className="text-bear-bright">
            {summary.losses > 0 ? formatCompactSignedMoney(-summary.avgLoss) : '—'}
          </span>
        </div>
        <span className="mt-0.5 font-num text-[9.5px] text-ink-muted">
          Max streak {summary.maxWinStreak}W · {summary.maxLossStreak}L
        </span>
      </div>

      <div className="flex flex-col justify-between rounded-[5px] border border-line bg-elevated px-3 py-2">
        <span className="text-[9.5px] font-semibold uppercase tracking-[0.07em] text-ink-muted">
          Trading Days
        </span>
        <span className="mt-1 font-num text-[15px] font-semibold leading-tight text-ink">
          {summary.tradingDays}
        </span>
        <span className="mt-0.5 font-num text-[9.5px] text-ink-muted">
          <span className="text-bull-bright">{summary.winDays} green</span> ·{' '}
          <span className="text-bear-bright">{summary.lossDays} red</span>
        </span>
      </div>

      <div className="flex flex-col justify-between rounded-[5px] border border-line bg-elevated px-3 py-2">
        <div className="flex items-center justify-between">
          <span className="text-[9.5px] font-semibold uppercase tracking-[0.07em] text-ink-muted">
            Equity Curve
          </span>
          <span className="font-num text-[9px] text-ink-muted">{summary.totalTrades}t</span>
        </div>
        <EquitySparkline points={curve} />
      </div>
    </div>
  );
}

function EquitySparkline({ points }: { points: EquityCurvePoint[] }) {
  if (points.length < 2) {
    return (
      <div className="mt-2 flex h-[30px] items-center justify-center rounded-[3px] border border-dashed border-line-muted text-[9.5px] text-ink-muted">
        Awaiting deals
      </div>
    );
  }
  const w = 148;
  const h = 32;
  const padY = 3;
  const vals = points.map((p) => p.cumPnl);
  const min = Math.min(0, ...vals);
  const max = Math.max(0, ...vals);
  const span = Math.max(1e-6, max - min);
  const toX = (i: number) => (i / (points.length - 1)) * w;
  const toY = (v: number) => padY + ((max - v) / span) * (h - padY * 2);
  const zeroY = toY(0);
  const linePts = points.map((p, i) => `${toX(i).toFixed(1)},${toY(p.cumPnl).toFixed(1)}`).join(' ');
  const areaPts = `0,${zeroY.toFixed(1)} ${linePts} ${w},${zeroY.toFixed(1)}`;
  const last = points[points.length - 1];
  const stroke = last.cumPnl >= 0 ? '#0fb397' : '#f5505e';
  const fill = last.cumPnl >= 0 ? 'rgba(8, 153, 129, 0.16)' : 'rgba(242, 54, 69, 0.16)';

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="mt-1.5 h-[32px] w-full overflow-visible" preserveAspectRatio="none">
      <line x1={0} y1={zeroY} x2={w} y2={zeroY} stroke="rgba(255,255,255,0.14)" strokeDasharray="2 2" strokeWidth={0.8} />
      <polygon points={areaPts} fill={fill} />
      <polyline points={linePts} fill="none" stroke={stroke} strokeWidth={1.5} strokeLinejoin="round" />
      <circle cx={w} cy={toY(last.cumPnl)} r={2.2} fill={stroke} />
    </svg>
  );
}
