import { useId, useMemo, useState } from 'react';
import { downsampleEquityCurve } from '@/lib/backtest/backtest-metrics';
import { formatMoney, formatSignedMoney, formatSignedPct } from '@/lib/risk/risk-utils';
import { cn } from '@/lib/utils';
import {
  buildEquityCurveGeometry,
  EQUITY_PAD_B,
  EQUITY_PAD_L,
  EQUITY_PAD_R,
  EQUITY_PAD_T,
  EQUITY_VIEW_H,
  EQUITY_VIEW_W,
  fmtCompactUsd,
} from './backtest-view-utils';
import type { EquityPoint, OpenSimulatedPosition } from '@/lib/backtest/backtest.types';

interface EquityCurveChartProps {
  points: readonly EquityPoint[];
  initialCapital: number;
  evaluatedBars: number;
  tradeCount: number;
  openPosition: OpenSimulatedPosition | null;
  onJumpToTime?: (unixSec: number) => void;
}

export function EquityCurveChart({
  points,
  initialCapital,
  evaluatedBars,
  tradeCount,
  openPosition,
  onJumpToTime,
}: EquityCurveChartProps) {
  const gradId = useId();
  const sampled = useMemo(() => downsampleEquityCurve(points, 300), [points]);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [showDd, setShowDd] = useState(true);

  const geom = useMemo(
    () => buildEquityCurveGeometry(sampled, initialCapital),
    [sampled, initialCapital],
  );

  if (!geom) {
    return (
      <div className="flex h-full min-h-[140px] items-center justify-center rounded-[6px] border border-line bg-surface text-[11px] text-ink-muted">
        Not enough candles in this window to render an equity curve.
      </div>
    );
  }

  const active = hoverIdx !== null ? geom.coords[Math.min(geom.coords.length - 1, Math.max(0, hoverIdx))] : null;
  const stroke = geom.isPositive ? '#0fb397' : '#f5505e';
  const fillColor = geom.isPositive ? '#089981' : '#f23645';

  const handleMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    setHoverIdx(Math.round(ratio * (geom.coords.length - 1)));
  };

  const activeNet = active ? active.p.equity - initialCapital : 0;
  const activeNetPct = initialCapital > 0 ? (activeNet / initialCapital) * 100 : 0;

  return (
    <div className="flex h-full min-h-[150px] w-full flex-col overflow-hidden rounded-[6px] border border-line bg-surface">
      <div className="flex h-[28px] shrink-0 items-center justify-between gap-2 border-b border-line-muted/80 px-2.5">
        <div className="flex min-w-0 items-center gap-2 font-num text-[10px]">
          <span className="font-sans text-[9.5px] font-semibold uppercase tracking-[0.07em] text-ink-muted">
            Equity Curve
          </span>
          <span className="hidden sm:inline text-ink-muted">·</span>
          <span className="hidden sm:inline truncate text-ink-secondary">
            {geom.dateSpan || `${evaluatedBars.toLocaleString()} bars`}
          </span>
          <span className="hidden xl:inline text-ink-muted">
            ({evaluatedBars.toLocaleString()} bars · {tradeCount} trades)
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {openPosition && (
            <span className="hidden md:inline-flex items-center gap-1 rounded-[4px] border border-amber-500/35 bg-amber-500/10 px-1.5 py-0.5 font-num text-[9.5px] text-amber-200">
              <span>Open {openPosition.side} {openPosition.lots.toFixed(2)}</span>
              <span className={openPosition.unrealizedPnl >= 0 ? 'text-bull-bright' : 'text-bear-bright'}>
                {formatSignedMoney(openPosition.unrealizedPnl)}
              </span>
            </span>
          )}
          {geom.maxDd > 0 && (
            <button
              type="button"
              onClick={() => setShowDd((v) => !v)}
              title="Toggle drawdown shading"
              className={cn(
                'inline-flex h-[18px] items-center gap-1 rounded-[3px] border px-1.5 font-num text-[9px] font-medium transition-colors cursor-pointer',
                showDd
                  ? 'border-bear/45 bg-bear/12 text-bear-bright'
                  : 'border-line text-ink-muted hover:text-ink',
              )}
            >
              <span className={cn('h-1.5 w-1.5 rounded-full', showDd ? 'bg-bear' : 'bg-ink-muted/50')} />
              DD
            </button>
          )}
        </div>
      </div>

      <div className="relative flex min-h-0 flex-1">
        <div
          onMouseMove={handleMove}
          onMouseLeave={() => setHoverIdx(null)}
          onClick={() => { if (active && onJumpToTime) onJumpToTime(active.p.time); }}
          className="relative min-w-0 flex-1 cursor-crosshair select-none"
        >
          <svg
            viewBox={`0 0 ${EQUITY_VIEW_W} ${EQUITY_VIEW_H}`}
            preserveAspectRatio="none"
            className="h-full w-full"
          >
            <defs>
              <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={fillColor} stopOpacity="0.26" />
                <stop offset="100%" stopColor={fillColor} stopOpacity="0.01" />
              </linearGradient>
            </defs>

            <line x1={EQUITY_PAD_L} y1={EQUITY_PAD_T} x2={EQUITY_VIEW_W - EQUITY_PAD_R} y2={EQUITY_PAD_T} stroke="rgba(255,255,255,0.05)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
            <line x1={EQUITY_PAD_L} y1={EQUITY_VIEW_H - EQUITY_PAD_B} x2={EQUITY_VIEW_W - EQUITY_PAD_R} y2={EQUITY_VIEW_H - EQUITY_PAD_B} stroke="rgba(255,255,255,0.05)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
            <line
              x1={EQUITY_PAD_L} y1={geom.baseY} x2={EQUITY_VIEW_W - EQUITY_PAD_R} y2={geom.baseY}
              stroke="rgba(255,255,255,0.18)" strokeWidth="1" strokeDasharray="3 3" vectorEffect="non-scaling-stroke"
            />

            {showDd && geom.ddPath && <path d={geom.ddPath} fill="rgba(242, 54, 69, 0.16)" />}
            <path d={geom.areaPath} fill={`url(#${gradId})`} />
            <path d={geom.linePath} fill="none" stroke={stroke} strokeWidth="1.75" vectorEffect="non-scaling-stroke" />
          </svg>

          {active && (
            <>
              <div
                className="pointer-events-none absolute top-0 bottom-0 w-px border-l border-dashed border-white/30"
                style={{ left: `${active.xPct}%` }}
              />
              <div
                className="pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface shadow-sm"
                style={{ left: `${active.xPct}%`, top: `${active.yPct}%`, backgroundColor: stroke }}
              />
              <div
                className="pointer-events-none absolute top-2 z-20 rounded-[6px] border border-line bg-surface-deep/95 px-2.5 py-1.5 font-num text-[10px] shadow-xl backdrop-blur-xs"
                style={
                  active.xPct > 64
                    ? { right: `${Math.max(2, 100 - active.xPct + 1.5)}%` }
                    : { left: `${Math.min(72, active.xPct + 1.5)}%` }
                }
              >
                <div className="text-[9px] text-ink-muted">
                  {new Date(active.p.time * 1000).toISOString().slice(0, 16).replace('T', ' ')} UTC
                </div>
                <div className="mt-0.5 flex items-baseline gap-2">
                  <span className="font-semibold text-ink">{formatMoney(active.p.equity)}</span>
                  <span className={activeNet >= 0 ? 'text-bull-bright' : 'text-bear-bright'}>
                    {formatSignedMoney(activeNet)} ({formatSignedPct(activeNetPct)})
                  </span>
                </div>
                <div className="mt-0.5 flex items-center justify-between gap-3 text-[9px]">
                  {active.p.drawdownPct > 0 ? (
                    <span className="text-bear-bright">DD -{active.p.drawdownPct.toFixed(2)}%</span>
                  ) : (
                    <span className="text-bull-bright/80">Equity High</span>
                  )}
                  {onJumpToTime && <span className="font-sans text-ink-muted">Click to jump</span>}
                </div>
              </div>
            </>
          )}
        </div>

        <div className="flex w-[64px] shrink-0 flex-col justify-between border-l border-line-muted/70 bg-surface-deep/35 px-1.5 py-1.5 text-right font-num text-[9px] text-ink-muted select-none">
          <span className="truncate text-ink-secondary" title={`Peak ${formatMoney(geom.maxEq)}`}>
            {fmtCompactUsd(geom.maxEq)}
          </span>
          <span className="truncate text-ink-muted" title={`Initial ${formatMoney(initialCapital)}`}>
            {fmtCompactUsd(initialCapital)}
          </span>
          <span className="truncate text-ink-muted" title={`Low ${formatMoney(geom.minEq)}`}>
            {fmtCompactUsd(geom.minEq)}
          </span>
        </div>
      </div>
    </div>
  );
}
