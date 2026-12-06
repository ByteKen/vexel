import { Check } from 'lucide-react';
import { ALL_TIMEFRAMES, isFibThreeClickKind } from '@/lib/drawings/fib-presets';
import { cn } from '@/lib/utils';
import type { ChartPoint, DrawingItem } from '@/lib/drawings/drawing.types';
import type { Timeframe } from '@/lib/market/market.types';

function unixToLocalInput(sec: number): string {
  const d = new Date(sec * 1000);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function localInputToUnix(value: string): number | null {
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? Math.round(ms / 1000) : null;
}

interface CoordsTabProps {
  drawing: DrawingItem;
  precision: number;
  onPatch: (patch: Partial<DrawingItem>) => void;
}

export function FibCoordinatesTab({ drawing, precision, onPatch }: CoordsTabProps) {
  const isThree = isFibThreeClickKind(drawing.kind);
  const points: ChartPoint[] = isThree
    ? drawing.path && drawing.path.length > 0
      ? drawing.path
      : [drawing.p1, drawing.p2 ?? drawing.p1]
    : [drawing.p1, ...(drawing.p2 ? [drawing.p2] : [])];

  const step = Math.pow(10, -Math.min(precision, 5));

  const updatePoint = (idx: number, nextPt: ChartPoint) => {
    if (isThree) {
      const nextPath = points.map((p, i) => (i === idx ? nextPt : p));
      onPatch({ path: nextPath, p1: nextPath[0] ?? drawing.p1, p2: nextPath[1] ?? drawing.p2 });
    } else if (idx === 0) {
      onPatch({ p1: nextPt });
    } else {
      onPatch({ p2: nextPt });
    }
  };

  return (
    <div className="space-y-3 text-[12px] text-[#d6d6d6]">
      <p className="text-[11px] text-ink-muted">
        Pin exact anchor prices and timestamps. Changes preview live on the chart.
      </p>
      {points.map((pt, idx) => (
        <div key={idx} className="grid grid-cols-[54px_1fr_1.2fr] items-center gap-2">
          <span className="text-[#a8a8a8]">#{idx + 1}</span>
          <input
            type="number"
            step={step}
            value={Number(pt.price.toFixed(precision))}
            aria-label={`Anchor ${idx + 1} price`}
            onChange={(e) => {
              const num = Number.parseFloat(e.target.value);
              if (Number.isFinite(num)) updatePoint(idx, { ...pt, price: Number(num.toFixed(precision)) });
            }}
            className="h-[30px] rounded-[5px] border border-[#323232] bg-[#121212] px-2.5 font-num text-[11.5px] text-ink outline-none focus:border-[#2962ff]"
          />
          <input
            type="datetime-local"
            value={unixToLocalInput(pt.time)}
            aria-label={`Anchor ${idx + 1} time`}
            onChange={(e) => {
              const nextSec = localInputToUnix(e.target.value);
              if (nextSec !== null) updatePoint(idx, { ...pt, time: nextSec });
            }}
            className="h-[30px] rounded-[5px] border border-[#323232] bg-[#121212] px-2 font-num text-[11px] text-ink outline-none focus:border-[#2962ff] [color-scheme:dark]"
          />
        </div>
      ))}
    </div>
  );
}

interface VisibilityTabProps {
  visibleTimeframes: Timeframe[] | undefined;
  onChange: (next: Timeframe[] | undefined) => void;
}

export function FibVisibilityTab({ visibleTimeframes, onChange }: VisibilityTabProps) {
  const showAll = !visibleTimeframes || visibleTimeframes.length === 0;
  const activeSet = new Set<Timeframe>(showAll ? ALL_TIMEFRAMES : visibleTimeframes);

  const toggleAll = () => {
    onChange(showAll ? ['5m', '15m', '1H', '4H'] : undefined);
  };

  const toggleTf = (tf: Timeframe) => {
    const next = new Set(activeSet);
    if (next.has(tf)) {
      if (next.size <= 1) return; // keep at least one visible timeframe
      next.delete(tf);
    } else {
      next.add(tf);
    }
    const ordered = ALL_TIMEFRAMES.filter((t) => next.has(t));
    onChange(ordered.length === ALL_TIMEFRAMES.length ? undefined : ordered);
  };

  return (
    <div className="space-y-3.5 text-[12px] text-[#d6d6d6]">
      <p className="text-[11px] text-ink-muted">
        Choose which chart timeframes display this drawing.
      </p>
      <button
        type="button"
        onClick={toggleAll}
        className="flex w-full items-center justify-between rounded-[6px] border border-[#2c2c2c] bg-[#141414] px-3 py-2 text-left hover:border-[#444444] cursor-pointer"
      >
        <span>Visible on all timeframes</span>
        <span
          className={cn(
            'flex h-[16px] w-[16px] items-center justify-center rounded-[3px] border',
            showAll ? 'border-white bg-white text-black' : 'border-[#4a4a4a] text-transparent',
          )}
        >
          <Check className="h-[11px] w-[11px]" strokeWidth={3} />
        </span>
      </button>

      <div className="grid grid-cols-2 gap-2">
        {ALL_TIMEFRAMES.map((tf) => {
          const checked = activeSet.has(tf);
          return (
            <button
              key={tf}
              type="button"
              onClick={() => toggleTf(tf)}
              className={cn(
                'flex items-center justify-between rounded-[5px] border px-3 py-2 font-num text-[11.5px] transition-colors cursor-pointer',
                checked
                  ? 'border-[#3c3c3c] bg-[#181818] text-white'
                  : 'border-[#232323] bg-[#0f0f0f] text-[#666666] hover:text-[#9a9a9a]',
              )}
            >
              <span>{tf}</span>
              <span
                className={cn(
                  'flex h-[15px] w-[15px] items-center justify-center rounded-[3px] border',
                  checked ? 'border-white bg-white text-black' : 'border-[#454545] text-transparent',
                )}
              >
                <Check className="h-[10px] w-[10px]" strokeWidth={3} />
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
