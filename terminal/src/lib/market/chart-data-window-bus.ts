import type { LinePoint } from './market-series-utils';
import type { Bar } from './market.types';
import type { ScriptEvalResult } from '@/lib/script/script.types';

export interface ScriptPlotSeriesSnapshot {
  id: string;
  title: string;
  color: string;
  byTime: Map<number, number>;
  lastValue: number | null;
}

export interface DataWindowSnapshot {
  hoveredBar: Bar | null;
  emaByTime: Map<number, number>;
  vwapByTime: Map<number, number>;
  scriptPlots: Record<string, ScriptPlotSeriesSnapshot[]>;
  version: number;
}

const listeners = new Set<() => void>();

let state: DataWindowSnapshot = {
  hoveredBar: null,
  emaByTime: new Map(),
  vwapByTime: new Map(),
  scriptPlots: {},
  version: 0,
};

function notify(): void {
  state = { ...state, version: state.version + 1 };
  for (const fn of listeners) fn();
}

export function subscribeDataWindow(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function getDataWindowSnapshot(): DataWindowSnapshot {
  return state;
}

export function publishDataWindowCrosshair(bar: Bar | null): void {
  const prev = state.hoveredBar;
  if (
    prev === bar
    || (prev && bar && prev.time === bar.time && prev.close === bar.close && prev.volume === bar.volume)
  ) {
    return;
  }
  state = { ...state, hoveredBar: bar, version: state.version + 1 };
  if (listeners.size === 0) return;
  for (const fn of listeners) fn();
}

export function publishDataWindowBuiltins(emaPts: readonly LinePoint[], vwapPts: readonly LinePoint[]): void {
  const emaByTime = new Map<number, number>();
  for (const p of emaPts) emaByTime.set(p.time, p.value);
  const vwapByTime = new Map<number, number>();
  for (const p of vwapPts) vwapByTime.set(p.time, p.value);
  state = { ...state, emaByTime, vwapByTime };
  if (listeners.size > 0) notify();
}

export function publishDataWindowScripts(
  results: ReadonlyArray<{ id: string; res: ScriptEvalResult }>,
  bars: readonly Bar[],
): void {
  const scriptPlots: Record<string, ScriptPlotSeriesSnapshot[]> = {};
  for (const entry of results) {
    scriptPlots[entry.id] = entry.res.plots.map((pl) => {
      const byTime = new Map<number, number>();
      let lastValue: number | null = null;
      for (let i = 0; i < bars.length; i += 1) {
        const srcIdx = i - pl.offset;
        const pt = srcIdx >= 0 && srcIdx < pl.points.length ? pl.points[srcIdx] : undefined;
        if (pt && pt.value !== null && Number.isFinite(pt.value)) {
          byTime.set(bars[i].time, pt.value);
          lastValue = pt.value;
        }
      }
      return { id: pl.id, title: pl.title, color: pl.color, byTime, lastValue };
    });
  }
  state = { ...state, scriptPlots };
  if (listeners.size > 0) notify();
}

export function clearDataWindowScripts(): void {
  if (Object.keys(state.scriptPlots).length === 0) return;
  state = { ...state, scriptPlots: {} };
  if (listeners.size > 0) notify();
}
