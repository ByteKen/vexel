import { useMemo, useRef } from 'react';
import { GripVertical } from 'lucide-react';
import { splitBarsForOos } from '@/lib/backtest/backtest-loop-engine';
import { cn } from '@/lib/utils';
import type { Bar } from '@/lib/market/market.types';

interface BacktestOosSliderProps {
  bars: readonly Bar[];
  oosPct: number;
  onChange: (nextPct: number) => void;
}

const PRESETS = [15, 20, 30, 40] as const;
const VIEW_W = 640;
const VIEW_H = 154;

export function BacktestOosSlider({ bars, oosPct, onChange }: BacktestOosSliderProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const split = useMemo(() => splitBarsForOos(bars, oosPct), [bars, oosPct]);

  const geom = useMemo(() => {
    if (bars.length < 4) return null;
    const sampleN = Math.min(180, bars.length);
    const last = bars.length - 1;
    const pts: Array<{ idx: number; close: number }> = [];
    let minP = Infinity;
    let maxP = -Infinity;
    for (let i = 0; i < sampleN; i += 1) {
      const idx = Math.floor((i * last) / (sampleN - 1));
      const close = bars[idx].close;
      pts.push({ idx, close });
      if (close < minP) minP = close;
      if (close > maxP) maxP = close;
    }
    const span = Math.max(1e-6, maxP - minP);
    const toX = (idx: number) => 8 + (idx / last) * (VIEW_W - 16);
    const toY = (p: number) => 14 + (1 - (p - minP) / span) * (VIEW_H - 28);

    const splitX = toX(split.splitIndex);
    const isPts = pts.filter((p) => p.idx <= split.splitIndex);
    const oosPts = pts.filter((p) => p.idx >= split.splitIndex);
    const splitY = toY(bars[split.splitIndex]?.close ?? bars[last].close);

    const isPath = [
      ...isPts.map((p, i) => `${i === 0 ? 'M' : 'L'}${toX(p.idx).toFixed(1)},${toY(p.close).toFixed(1)}`),
      `L${splitX.toFixed(1)},${splitY.toFixed(1)}`,
    ].join(' ');
    const oosPath = [
      `M${splitX.toFixed(1)},${splitY.toFixed(1)}`,
      ...oosPts.map((p) => `L${toX(p.idx).toFixed(1)},${toY(p.close).toFixed(1)}`),
    ].join(' ');
    return { isPath, oosPath, splitX, splitPctLeft: (splitX / VIEW_W) * 100 };
  }, [bars, split.splitIndex]);

  const updateFromClientX = (clientX: number) => {
    const rect = boxRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const fracFromLeft = Math.max(0.5, Math.min(0.9, (clientX - rect.left) / rect.width));
    const nextOos = Math.max(10, Math.min(50, Math.round((1 - fracFromLeft) * 100)));
    onChange(nextOos);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    updateFromClientX(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.buttons & 1) === 0) return;
    updateFromClientX(e.clientX);
  };

  const isPct = 100 - oosPct;

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-end justify-between gap-4">
        <div>
          <div className="font-num text-[22px] font-bold leading-none text-ink">{isPct}%</div>
          <div className="mt-1 text-[10.5px] text-ink-secondary">
            Backtested (In-Sample) · <span className="font-num text-ink-muted">{split.inSampleBars.length.toLocaleString()} bars</span>
          </div>
        </div>
        <div className="text-right">
          <div className="font-num text-[22px] font-bold leading-none text-bull-bright">{oosPct}%</div>
          <div className="mt-1 text-[10.5px] text-bull-bright/85">
            Never seen (OOS Firewall) · <span className="font-num">{split.oosBarCount.toLocaleString()} bars</span>
          </div>
        </div>
      </div>

      <div
        ref={boxRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        className="relative h-[156px] w-full overflow-hidden rounded-[8px] border border-line bg-surface-deep select-none cursor-ew-resize"
      >
        {geom ? (
          <>
            <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} preserveAspectRatio="none" className="block h-full w-full">
              <rect
                x={geom.splitX}
                y={0}
                width={VIEW_W - geom.splitX}
                height={VIEW_H}
                fill="rgba(20, 212, 176, 0.09)"
              />
              <path d={geom.isPath} fill="none" stroke="rgba(244, 244, 245, 0.9)" strokeWidth="1.8" vectorEffect="non-scaling-stroke" />
              <path d={geom.oosPath} fill="none" stroke="#14d4b0" strokeWidth="1.8" strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />
              <line x1={geom.splitX} y1={0} x2={geom.splitX} y2={VIEW_H} stroke="#14d4b0" strokeWidth="1.5" />
            </svg>
            <div
              style={{ left: `${geom.splitPctLeft}%` }}
              className="pointer-events-none absolute top-1/2 flex h-7 w-5 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-[5px] border border-bull/60 bg-surface text-bull-bright shadow-lg"
            >
              <GripVertical className="h-3.5 w-3.5" />
            </div>
          </>
        ) : (
          <div className="flex h-full items-center justify-center text-[11px] text-ink-muted">
            Load chart history to preview split
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 font-num text-[10px] text-ink-muted">
        <span>{split.isStartIso || 'Start'}</span>
        <span className="rounded-[4px] border border-bull/35 bg-bull/10 px-2 py-0.5 text-bull-bright">
          Holdout starts {split.splitIso || '—'}
        </span>
        <span>{split.oosEndIso || 'Latest'}</span>
      </div>

      <div className="flex items-center justify-between gap-2 pt-1">
        <span className="text-[10.5px] text-ink-muted">Drag handle or pick a holdout preset:</span>
        <div className="flex items-center gap-1">
          {PRESETS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => onChange(p)}
              className={cn(
                'h-[24px] rounded-[4px] border px-2 font-num text-[10px] font-medium transition-colors cursor-pointer',
                oosPct === p
                  ? 'border-bull/55 bg-bull/14 text-bull-bright'
                  : 'border-line bg-elevated text-ink-secondary hover:border-line-focus hover:text-ink',
              )}
            >
              {p}%
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
