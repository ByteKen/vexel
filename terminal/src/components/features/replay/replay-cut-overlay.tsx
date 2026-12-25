import { useState } from 'react';
import { Scissors, X } from 'lucide-react';
import { getMarketDataset } from '@/hooks/use-market-stream';
import { useBacktestStore } from '@/stores/backtest-state';
import { useReplayStore } from '@/stores/replay-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import type { IChartApi, UTCTimestamp } from 'lightweight-charts';
import type { Bar } from '@/lib/market/market.types';

interface ReplayCutOverlayProps {
  chart: IChartApi | null;
}

function resolveBarsForPick(symbol: string, timeframe: string): { bars: Bar[]; label: string } {
  const replay = useReplayStore.getState();
  if (replay.sourceBars.length >= 2 && replay.symbol === symbol && replay.timeframe === timeframe) {
    return { bars: replay.sourceBars, label: replay.sourceLabel };
  }
  const live = getMarketDataset(symbol, timeframe).bars;
  if (live.length >= 2) return { bars: live, label: 'MT5' };
  const csv = useBacktestStore.getState().csvDataset;
  if (csv && csv.bars.length >= 2) return { bars: csv.bars, label: `CSV: ${csv.name}` };
  return { bars: [], label: 'MT5' };
}

function findBarIndexByTime(bars: readonly Bar[], targetSec: number): number {
  let lo = 0;
  let hi = bars.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (bars[mid].time <= targetSec) lo = mid;
    else hi = mid - 1;
  }
  return Math.max(1, Math.min(bars.length - 1, lo));
}

export function ReplayCutOverlay({ chart }: ReplayCutOverlayProps) {
  const status = useReplayStore((s) => s.status);
  const cancelPickMode = useReplayStore((s) => s.cancelPickMode);
  const startReplayAt = useReplayStore((s) => s.startReplayAt);
  const symbol = useWorkspaceStore((s) => s.symbol);
  const timeframe = useWorkspaceStore((s) => s.timeframe);
  const [hoverX, setHoverX] = useState<number | null>(null);
  const [hoverLabel, setHoverLabel] = useState<string>('');

  if (status !== 'picking') return null;

  const resolveIndexFromX = (x: number): { idx: number; bars: Bar[]; label: string; snappedX: number } | null => {
    const { bars, label } = resolveBarsForPick(symbol, timeframe);
    if (!chart || bars.length < 2) return null;
    try {
      const plotW = chart.timeScale().width();
      if (plotW > 0 && x > plotW) return null;
      const t = chart.timeScale().coordinateToTime(x);
      let idx: number | null = null;
      if (typeof t === 'number' && Number.isFinite(t)) {
        idx = findBarIndexByTime(bars, t);
      } else {
        const logical = chart.timeScale().coordinateToLogical(x);
        if (logical !== null && Number.isFinite(Number(logical))) {
          idx = Math.max(1, Math.min(bars.length - 1, Math.round(Number(logical))));
        }
      }
      if (idx === null) return null;
      const coord = chart.timeScale().timeToCoordinate(bars[idx].time as UTCTimestamp);
      const snappedX = coord !== null && Number.isFinite(Number(coord)) ? Number(coord) : x;
      return { idx, bars, label, snappedX };
    } catch {
      // Disposed chart
    }
    return null;
  };

  const handleMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const hit = resolveIndexFromX(x);
    if (!hit) { setHoverX(null); return; }
    setHoverX(hit.snappedX);
    const bar = hit.bars[hit.idx];
    const dt = new Date(bar.time * 1000).toISOString().slice(0, 16).replace('T', ' ');
    setHoverLabel(`${dt} UTC · Bar ${hit.idx + 1}/${hit.bars.length}`);
  };

  const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const hit = resolveIndexFromX(x);
    if (!hit) return;
    startReplayAt(hit.idx, hit.bars, symbol, timeframe, hit.label);
  };

  return (
    <div
      onMouseMove={handleMove}
      onMouseLeave={() => setHoverX(null)}
      onClick={handleClick}
      className="absolute inset-0 z-35 cursor-crosshair select-none"
    >
      {/* Dimmed future region to the right of the scissors cut line */}
      {hoverX !== null && (
        <>
          <div
            style={{ left: hoverX }}
            className="pointer-events-none absolute inset-y-0 right-0 bg-black/55 backdrop-blur-[0.5px]"
          />
          <div
            style={{ left: hoverX }}
            className="pointer-events-none absolute inset-y-0 w-px border-l border-dashed border-amber-400"
          />
          {hoverLabel && (
            <div
              style={{ left: Math.max(8, hoverX - 96) }}
              className="pointer-events-none absolute bottom-10 rounded-[4px] border border-amber-500/60 bg-elevated/95 px-2 py-0.5 font-num text-[10px] text-amber-300 shadow-lg whitespace-nowrap"
            >
              {hoverLabel}
            </div>
          )}
        </>
      )}

      {/* Top instruction pill */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="absolute top-12 left-1/2 z-40 flex -translate-x-1/2 items-center gap-2 rounded-full border border-amber-500/65 bg-elevated/95 px-3.5 py-1.5 text-[11px] text-amber-200 shadow-xl backdrop-blur-md"
      >
        <Scissors className="h-3.5 w-3.5 text-amber-400" />
        <span className="font-medium">Click any candle to start Bar Replay</span>
        <span className="text-[10px] text-ink-muted">· Esc to cancel</span>
        <button
          type="button"
          aria-label="Cancel replay selection"
          onClick={cancelPickMode}
          className="ml-1 flex h-5 w-5 items-center justify-center rounded-full text-ink-muted hover:bg-white/10 hover:text-ink cursor-pointer"
        >
          <X className="h-3 w-3" />
        </button>
      </div>
    </div>
  );
}
