import { useMemo, useState } from 'react';
import { downsampleEquityCurve } from '@/lib/backtest/backtest-metrics';
import { formatMoney, formatSignedMoney } from '@/lib/risk/risk-utils';
import type { EquityPoint } from '@/lib/backtest/backtest.types';

interface EquityCurveChartProps {
  points: readonly EquityPoint[];
  initialCapital: number;
}

const VIEW_W = 800;
const VIEW_H = 148;
const PAD_L = 8;
const PAD_R = 8;
const PAD_T = 10;
const PAD_B = 18;

export function EquityCurveChart({ points, initialCapital }: EquityCurveChartProps) {
  const sampled = useMemo(() => downsampleEquityCurve(points, 280), [points]);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const geom = useMemo(() => {
    if (sampled.length < 2) return null;
    let minEq = initialCapital;
    let maxEq = initialCapital;
    let maxDd = 0;
    for (const p of sampled) {
      if (p.equity < minEq) minEq = p.equity;
      if (p.equity > maxEq) maxEq = p.equity;
      if (p.drawdownPct > maxDd) maxDd = p.drawdownPct;
    }
    const span = Math.max(maxEq - minEq, initialCapital * 0.005, 1);
    const lo = minEq - span * 0.08;
    const hi = maxEq + span * 0.08;
    const plotW = VIEW_W - PAD_L - PAD_R;
    const plotH = VIEW_H - PAD_T - PAD_B;

    const toX = (i: number) => PAD_L + (i / (sampled.length - 1)) * plotW;
    const toY = (eq: number) => PAD_T + (1 - (eq - lo) / (hi - lo)) * plotH;
    const baseY = toY(initialCapital);

    const coords = sampled.map((p, i) => ({ x: toX(i), y: toY(p.equity), p }));
    const linePath = coords.map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
    const areaPath = `${linePath} L${coords[coords.length - 1].x.toFixed(1)},${baseY.toFixed(1)} L${coords[0].x.toFixed(1)},${baseY.toFixed(1)} Z`;

    const ddScale = maxDd > 0 ? Math.min(26, plotH * 0.24) / maxDd : 0;
    const ddBottom = PAD_T + plotH;
    const ddPath = maxDd > 0
      ? [
          `M${coords[0].x.toFixed(1)},${ddBottom.toFixed(1)}`,
          ...coords.map((c) => `L${c.x.toFixed(1)},${(ddBottom - c.p.drawdownPct * ddScale).toFixed(1)}`),
          `L${coords[coords.length - 1].x.toFixed(1)},${ddBottom.toFixed(1)} Z`,
        ].join(' ')
      : '';

    const lastEq = sampled[sampled.length - 1].equity;
    return { coords, linePath, areaPath, ddPath, baseY, isPositive: lastEq >= initialCapital, minEq, maxEq };
  }, [sampled, initialCapital]);

  if (!geom) {
    return (
      <div className="flex h-full min-h-[110px] items-center justify-center rounded-[5px] border border-line-muted bg-surface-deep text-[10.5px] text-ink-muted">
        Run a strategy script to visualize its equity &amp; drawdown curve.
      </div>
    );
  }

  const active = hoverIdx !== null ? geom.coords[Math.min(geom.coords.length - 1, Math.max(0, hoverIdx))] : null;
  const stroke = geom.isPositive ? '#0fb397' : '#f5505e';
  const fill = geom.isPositive ? 'rgba(8, 153, 129, 0.14)' : 'rgba(242, 54, 69, 0.14)';

  const handleMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = (e.clientX - rect.left) / rect.width;
    setHoverIdx(Math.round(ratio * (geom.coords.length - 1)));
  };

  return (
    <div className="relative flex h-full min-h-[112px] w-full flex-col overflow-hidden rounded-[5px] border border-line-muted bg-surface-deep">
      <div className="pointer-events-none absolute top-1.5 left-2.5 z-10 flex items-center gap-3 font-num text-[9.5px]">
        <span className="uppercase tracking-[0.06em] text-ink-muted">Equity Curve</span>
        {active ? (
          <>
            <span className="text-ink-secondary">{new Date(active.p.time * 1000).toISOString().slice(0, 16).replace('T', ' ')} UTC</span>
            <span className="font-semibold text-ink">{formatMoney(active.p.equity)}</span>
            <span className={active.p.equity >= initialCapital ? 'text-bull-bright' : 'text-bear-bright'}>
              {formatSignedMoney(active.p.equity - initialCapital)}
            </span>
            {active.p.drawdownPct > 0 && (
              <span className="text-bear-bright">DD -{active.p.drawdownPct.toFixed(2)}%</span>
            )}
          </>
        ) : (
          <span className="text-ink-muted">
            Peak {formatMoney(geom.maxEq)} · Low {formatMoney(geom.minEq)}
          </span>
        )}
      </div>

      <svg
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        preserveAspectRatio="none"
        onMouseMove={handleMove}
        onMouseLeave={() => setHoverIdx(null)}
        className="h-full w-full cursor-crosshair"
      >
        <line
          x1={PAD_L} y1={geom.baseY} x2={VIEW_W - PAD_R} y2={geom.baseY}
          stroke="rgba(255,255,255,0.16)" strokeWidth="1" strokeDasharray="3 3"
        />
        {geom.ddPath && <path d={geom.ddPath} fill="rgba(242, 54, 69, 0.16)" />}
        <path d={geom.areaPath} fill={fill} />
        <path d={geom.linePath} fill="none" stroke={stroke} strokeWidth="1.7" vectorEffect="non-scaling-stroke" />
        {active && (
          <>
            <line
              x1={active.x} y1={PAD_T} x2={active.x} y2={VIEW_H - PAD_B}
              stroke="rgba(255,255,255,0.32)" strokeWidth="1" strokeDasharray="2 2"
            />
            <circle cx={active.x} cy={active.y} r="3.2" fill={stroke} stroke="#080808" strokeWidth="1.2" />
          </>
        )}
      </svg>
    </div>
  );
}
