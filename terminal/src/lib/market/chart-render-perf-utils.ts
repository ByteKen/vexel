import type { Bar } from '@/lib/market/market.types';

export interface VisibleBarBounds {
  readonly i0: number;
  readonly i1: number;
}

export interface BgColorRun {
  readonly startIdx: number;
  readonly endIdx: number;
  readonly color: string;
}

/**
 * Clamps a lightweight-charts visible logical range into valid `[i0, i1]` bar indices,
 * adding a small overscan pad so edges never pop in while panning.
 */
export function resolveVisibleBarBounds(
  barCount: number,
  logicalRange: { from: number; to: number } | null,
  pad = 2,
): VisibleBarBounds | null {
  if (barCount <= 0) return null;
  if (!logicalRange) return { i0: 0, i1: barCount - 1 };
  const i0 = Math.max(0, Math.floor(logicalRange.from) - pad);
  const i1 = Math.min(barCount - 1, Math.ceil(logicalRange.to) + pad);
  return i1 >= i0 ? { i0, i1 } : null;
}

/** First bar index whose `time >= targetTime` (`O(log N)` on ascending bars). */
export function lowerBoundBarTime(bars: readonly Bar[], targetTime: number): number {
  let lo = 0;
  let hi = bars.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (bars[mid].time < targetTime) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Slices sorted bars within `[loT, hiT]` (or `[loT, hiT)` when `exclusiveEnd` is true) in `O(log N + K)`. */
export function sliceBarsByTimeRange(
  bars: readonly Bar[],
  loT: number,
  hiT: number,
  exclusiveEnd = false,
): Bar[] {
  if (bars.length === 0) return [];
  const start = lowerBoundBarTime(bars, loT);
  if (start >= bars.length) return [];
  let end = start;
  while (end < bars.length) {
    const t = bars[end].time;
    if (exclusiveEnd ? t >= hiT : t > hiT) break;
    end += 1;
  }
  return end > start ? bars.slice(start, end) : [];
}

/** Merges adjacent visible bars with identical `bgcolor` into contiguous spans (fewer `fillRect` calls). */
export function mergeBgColorRuns(
  bgColors: readonly (string | null)[],
  i0: number,
  i1: number,
): BgColorRun[] {
  const runs: BgColorRun[] = [];
  let activeColor: string | null = null;
  let runStart = -1;
  const hi = Math.min(i1, bgColors.length - 1);

  for (let i = Math.max(0, i0); i <= hi; i += 1) {
    const col = bgColors[i];
    if (col === activeColor) continue;
    if (activeColor !== null) {
      runs.push({ startIdx: runStart, endIdx: i - 1, color: activeColor });
    }
    activeColor = col ?? null;
    runStart = i;
  }
  if (activeColor !== null && runStart >= 0) {
    runs.push({ startIdx: runStart, endIdx: hi, color: activeColor });
  }
  return runs;
}

/** Scales live-tick script re-eval delay proportionally to last eval cost to preserve 60/120 FPS UI smoothness. */
export function computeAdaptiveScriptThrottleMs(lastEvalMs: number): number {
  if (!Number.isFinite(lastEvalMs) || lastEvalMs <= 0) return 180;
  return Math.max(180, Math.min(800, Math.round(lastEvalMs * 4)));
}
