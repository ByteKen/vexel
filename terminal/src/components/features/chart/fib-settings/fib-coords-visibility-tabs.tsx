import { Check } from 'lucide-react';
import { classifyDrawingFamily } from '@/lib/drawings/drawing-style-utils';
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

const NUM_CLS = 'h-[30px] w-full rounded-[5px] border border-line bg-elevated px-2.5 font-num text-[11.5px] text-ink outline-none focus:border-buy';
const TIME_CLS = 'h-[30px] w-full rounded-[5px] border border-line bg-elevated px-2 font-num text-[11px] text-ink outline-none focus:border-buy [color-scheme:dark]';

interface CoordsTabProps {
  drawing: DrawingItem;
  precision: number;
  onPatch: (patch: Partial<DrawingItem>) => void;
}

export function FibCoordinatesTab({ drawing, precision, onPatch }: CoordsTabProps) {
  const step = Math.pow(10, -Math.min(precision, 5));
  const family = classifyDrawingFamily(drawing.kind);
  const parsePrice = (raw: string): number | null => {
    const num = Number.parseFloat(raw);
    return Number.isFinite(num) ? Number(num.toFixed(precision)) : null;
  };

  if (family === 'position') {
    return (
      <div className="space-y-3 text-[12px] text-ink">
        <p className="text-[11px] text-ink-muted">Set exact Entry, Take Profit, Stop Loss, and time span.</p>
        <CoordRow label="Entry">
          <input type="number" step={step} value={Number(drawing.p1.price.toFixed(precision))} onChange={(e) => { const p = parsePrice(e.target.value); if (p !== null) onPatch({ p1: { ...drawing.p1, price: p }, p2: drawing.p2 ? { ...drawing.p2, price: p } : undefined }); }} className={NUM_CLS} />
        </CoordRow>
        <CoordRow label="Take Profit">
          <input type="number" step={step} value={Number((drawing.tpPrice ?? drawing.p1.price).toFixed(precision))} onChange={(e) => { const p = parsePrice(e.target.value); if (p !== null) onPatch({ tpPrice: p }); }} className={NUM_CLS} />
        </CoordRow>
        <CoordRow label="Stop Loss">
          <input type="number" step={step} value={Number((drawing.slPrice ?? drawing.p1.price).toFixed(precision))} onChange={(e) => { const p = parsePrice(e.target.value); if (p !== null) onPatch({ slPrice: p }); }} className={NUM_CLS} />
        </CoordRow>
        <CoordRow label="Start time">
          <input type="datetime-local" value={unixToLocalInput(drawing.p1.time)} onChange={(e) => { const t = localInputToUnix(e.target.value); if (t !== null) onPatch({ p1: { ...drawing.p1, time: t } }); }} className={TIME_CLS} />
        </CoordRow>
        {drawing.p2 && (
          <CoordRow label="End time">
            <input type="datetime-local" value={unixToLocalInput(drawing.p2.time)} onChange={(e) => { const t = localInputToUnix(e.target.value); if (t !== null && drawing.p2) onPatch({ p2: { ...drawing.p2, time: t } }); }} className={TIME_CLS} />
          </CoordRow>
        )}
      </div>
    );
  }

  if (drawing.kind === 'horizontal') {
    return (
      <div className="space-y-3 text-[12px] text-ink">
        <p className="text-[11px] text-ink-muted">Pin exact horizontal level price.</p>
        <CoordRow label="Price">
          <input type="number" step={step} value={Number(drawing.p1.price.toFixed(precision))} onChange={(e) => { const p = parsePrice(e.target.value); if (p !== null) onPatch({ p1: { ...drawing.p1, price: p } }); }} className={NUM_CLS} />
        </CoordRow>
      </div>
    );
  }

  if (drawing.kind === 'vertical' || family === 'volume-profile') {
    return (
      <div className="space-y-3 text-[12px] text-ink">
        <p className="text-[11px] text-ink-muted">Pin exact time anchor{drawing.p2 ? ' range' : ''}.</p>
        <CoordRow label={drawing.p2 ? 'Start time' : 'Time'}>
          <input type="datetime-local" value={unixToLocalInput(drawing.p1.time)} onChange={(e) => { const t = localInputToUnix(e.target.value); if (t !== null) onPatch({ p1: { ...drawing.p1, time: t } }); }} className={TIME_CLS} />
        </CoordRow>
        {drawing.p2 && (
          <CoordRow label="End time">
            <input type="datetime-local" value={unixToLocalInput(drawing.p2.time)} onChange={(e) => { const t = localInputToUnix(e.target.value); if (t !== null && drawing.p2) onPatch({ p2: { ...drawing.p2, time: t } }); }} className={TIME_CLS} />
          </CoordRow>
        )}
      </div>
    );
  }

  const isThree = isFibThreeClickKind(drawing.kind);
  const points: ChartPoint[] = isThree
    ? drawing.path && drawing.path.length > 0 ? drawing.path : [drawing.p1, drawing.p2 ?? drawing.p1]
    : [drawing.p1, ...(drawing.p2 ? [drawing.p2] : [])];

  const updatePoint = (idx: number, nextPt: ChartPoint) => {
    if (isThree) {
      const nextPath = points.map((p, i) => (i === idx ? nextPt : p));
      onPatch({ path: nextPath, p1: nextPath[0] ?? drawing.p1, p2: nextPath[1] ?? drawing.p2 });
    } else if (idx === 0) onPatch({ p1: nextPt });
    else onPatch({ p2: nextPt });
  };

  return (
    <div className="space-y-3 text-[12px] text-ink">
      <p className="text-[11px] text-ink-muted">Pin exact anchor prices and timestamps. Changes preview live on the chart.</p>
      {points.map((pt, idx) => (
        <div key={idx} className="grid grid-cols-[54px_1fr_1.2fr] items-center gap-2">
          <span className="text-ink-secondary">#{idx + 1}</span>
          <input
            type="number" step={step} value={Number(pt.price.toFixed(precision))} aria-label={`Anchor ${idx + 1} price`}
            onChange={(e) => { const p = parsePrice(e.target.value); if (p !== null) updatePoint(idx, { ...pt, price: p }); }}
            className={NUM_CLS}
          />
          <input
            type="datetime-local" value={unixToLocalInput(pt.time)} aria-label={`Anchor ${idx + 1} time`}
            onChange={(e) => { const t = localInputToUnix(e.target.value); if (t !== null) updatePoint(idx, { ...pt, time: t }); }}
            className={TIME_CLS}
          />
        </div>
      ))}
    </div>
  );
}

function CoordRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[108px_1fr] items-center gap-3">
      <span className="text-[11.5px] text-ink-secondary">{label}</span>
      <div>{children}</div>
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

  const toggleAll = () => onChange(showAll ? ['5m', '15m', '1H', '4H'] : undefined);
  const toggleTf = (tf: Timeframe) => {
    const next = new Set(activeSet);
    if (next.has(tf)) { if (next.size <= 1) return; next.delete(tf); }
    else next.add(tf);
    const ordered = ALL_TIMEFRAMES.filter((t) => next.has(t));
    onChange(ordered.length === ALL_TIMEFRAMES.length ? undefined : ordered);
  };

  return (
    <div className="space-y-3.5 text-[12px] text-ink">
      <p className="text-[11px] text-ink-muted">Choose which chart timeframes display this drawing.</p>
      <button
        type="button" onClick={toggleAll}
        className="flex w-full items-center justify-between rounded-[6px] border border-line bg-elevated px-3 py-2 text-left hover:border-line-focus cursor-pointer"
      >
        <span>Visible on all timeframes</span>
        <span className={cn('flex h-[16px] w-[16px] items-center justify-center rounded-[3px] border', showAll ? 'border-white bg-white text-black' : 'border-line-focus text-transparent')}>
          <Check className="h-[11px] w-[11px]" strokeWidth={3} />
        </span>
      </button>

      <div className="grid grid-cols-2 gap-2">
        {ALL_TIMEFRAMES.map((tf) => {
          const checked = activeSet.has(tf);
          return (
            <button
              key={tf} type="button" onClick={() => toggleTf(tf)}
              className={cn(
                'flex items-center justify-between rounded-[5px] border px-3 py-2 font-num text-[11.5px] transition-colors cursor-pointer',
                checked ? 'border-line bg-elevated text-white' : 'border-line bg-elevated text-ink-muted',
              )}
            >
              <span>{tf}</span>
              <span className={cn('flex h-[15px] w-[15px] items-center justify-center rounded-[3px] border', checked ? 'border-white bg-white text-black' : 'border-line-focus text-transparent')}>
                <Check className="h-[10px] w-[10px]" strokeWidth={3} />
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
