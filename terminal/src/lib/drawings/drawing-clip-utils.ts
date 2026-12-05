import type { ScreenPoint } from './drawing.types';
import type { Bar } from '@/lib/market/market.types';

export interface ClippedHorizontalRange {
  left: number;
  right: number;
  width: number;
  rawLeft: number;
  rawRight: number;
  clippedLeft: boolean;
  clippedRight: boolean;
}

export interface ClippedVerticalRange {
  top: number;
  bottom: number;
  height: number;
}

export interface HorizontalClipOptions {
  minWidth?: number;
  anchorLeft?: boolean;
  extendRight?: boolean;
  pad?: number;
}

/**
 * Maps an anchor Unix timestamp (seconds) to a chart logical bar index across timeframes.
 * Uses TradingView-style containing-bar snap: timestamps inside `[bar.time, bar.time + stepSec)`
 * anchor cleanly to that candle's center so lower-TF wick anchors don't float off higher-TF bars.
 */
export function timeToLogicalIndex(bars: Bar[], stepSec: number, time: number): number | null {
  if (bars.length === 0 || stepSec <= 0 || !Number.isFinite(time)) return null;

  const first = bars[0];
  if (time < first.time) {
    return (time - first.time) / stepSec;
  }

  const lastIdx = bars.length - 1;
  const last = bars[lastIdx];
  if (time >= last.time) {
    if (time < last.time + stepSec) return lastIdx;
    return lastIdx + (time - last.time) / stepSec;
  }

  // Binary search largest index `lo` with `bars[lo].time <= time`
  let lo = 0;
  let hi = lastIdx;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (bars[mid].time <= time) lo = mid;
    else hi = mid;
  }

  const bar = bars[lo];
  if (time < bar.time + stepSec) return lo;

  // Timestamp falls inside a missing-bar or weekend/session gap between `lo` and `lo + 1`
  const next = bars[lo + 1];
  const gapStart = bar.time + stepSec;
  const gapSpan = Math.max(1, next.time - gapStart);
  const ratio = Math.min(1, Math.max(0, (time - gapStart) / gapSpan));
  return lo + 0.1 + ratio * 0.8;
}

/**
 * Converts a (possibly fractional) logical bar index to a screen X coordinate.
 * lightweight-charts v5's `logicalToCoordinate()` silently returns `0` (not `null`)
 * for ANY non-integer input (`!isInteger(index)`), so we strictly query adjacent
 * integer indices and linearly interpolate the fractional offset.
 */
export function logicalToScreenX(
  logical: number,
  intLogicalToCoord: (index: number) => number | null,
): number | null {
  if (!Number.isFinite(logical) || Math.abs(logical) > 1e8) return null;
  const baseIdx = Math.floor(logical);
  const frac = logical - baseIdx;
  const xBase = intLogicalToCoord(baseIdx);
  if (xBase === null || !Number.isFinite(xBase)) return null;
  if (frac === 0) return xBase;
  const xNext = intLogicalToCoord(baseIdx + 1);
  if (xNext === null || !Number.isFinite(xNext)) return xBase;
  return xBase + frac * (xNext - xBase);
}

export function clipHorizontalRange(
  rawX1: number,
  rawX2: number,
  canvasWidth: number,
  opts: HorizontalClipOptions = {},
): ClippedHorizontalRange | null {
  if (!Number.isFinite(rawX1) || !Number.isFinite(rawX2) || canvasWidth <= 0) return null;
  const { minWidth = 0, anchorLeft = false, extendRight = false, pad = 4 } = opts;

  let rawLeft = Math.min(rawX1, rawX2);
  let rawRight = extendRight ? Math.max(rawX1, rawX2, canvasWidth + pad) : Math.max(rawX1, rawX2);

  if (minWidth > 0 && rawRight - rawLeft < minWidth) {
    if (anchorLeft) {
      rawRight = rawLeft + minWidth;
    } else {
      const center = (rawLeft + rawRight) / 2;
      rawLeft = center - minWidth / 2;
      rawRight = center + minWidth / 2;
    }
  }

  if (rawRight < -pad || rawLeft > canvasWidth + pad) return null;

  const left = Math.max(-pad, rawLeft);
  const right = Math.min(canvasWidth + pad, rawRight);
  return {
    left,
    right,
    width: Math.max(1, right - left),
    rawLeft,
    rawRight,
    clippedLeft: rawLeft < 0,
    clippedRight: rawRight > canvasWidth,
  };
}

export function clipVerticalRange(
  rawY1: number,
  rawY2: number,
  canvasHeight: number,
  minHeight = 1,
  pad = 4,
): ClippedVerticalRange | null {
  if (!Number.isFinite(rawY1) || !Number.isFinite(rawY2) || canvasHeight <= 0) return null;
  let rawTop = Math.min(rawY1, rawY2);
  let rawBot = Math.max(rawY1, rawY2);
  if (minHeight > 0 && rawBot - rawTop < minHeight) {
    const mid = (rawTop + rawBot) / 2;
    rawTop = mid - minHeight / 2;
    rawBot = mid + minHeight / 2;
  }
  if (rawBot < -pad || rawTop > canvasHeight + pad) return null;
  const top = Math.max(-pad, rawTop);
  const bottom = Math.min(canvasHeight + pad, rawBot);
  return { top, bottom, height: Math.max(0.5, bottom - top) };
}

/**
 * Liang-Barsky exact line segment clipping against `[-pad, width + pad] x [-pad, height + pad]`.
 * Prevents Chromium/Skia overflow when off-screen anchors project to tens of thousands of pixels.
 */
export function clipSegmentToViewport(
  a: ScreenPoint,
  b: ScreenPoint,
  width: number,
  height: number,
  pad = 8,
): { start: ScreenPoint; end: ScreenPoint } | null {
  if (!Number.isFinite(a.x) || !Number.isFinite(a.y) || !Number.isFinite(b.x) || !Number.isFinite(b.y)) {
    return null;
  }
  const minX = -pad;
  const maxX = width + pad;
  const minY = -pad;
  const maxY = height + pad;
  const dx = b.x - a.x;
  const dy = b.y - a.y;

  let t0 = 0;
  let t1 = 1;
  const checks: Array<[number, number]> = [
    [-dx, a.x - minX],
    [dx, maxX - a.x],
    [-dy, a.y - minY],
    [dy, maxY - a.y],
  ];

  for (const [p, q] of checks) {
    if (Math.abs(p) < 1e-9) {
      if (q < 0) return null;
      continue;
    }
    const r = q / p;
    if (p < 0) {
      if (r > t1) return null;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return null;
      if (r < t1) t1 = r;
    }
  }

  return {
    start: { x: a.x + t0 * dx, y: a.y + t0 * dy },
    end: { x: a.x + t1 * dx, y: a.y + t1 * dy },
  };
}

export function clipParallelChannelToViewport(
  p1: ScreenPoint,
  p2: ScreenPoint,
  offsetY: number,
  canvasWidth: number,
  canvasHeight: number,
  pad = 8,
): { a1: ScreenPoint; a2: ScreenPoint; b1: ScreenPoint; b2: ScreenPoint } | null {
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  let t0 = 0;
  let t1 = 1;

  if (Math.abs(dx) < 1e-6) {
    if (p1.x < -pad || p1.x > canvasWidth + pad) return null;
  } else {
    const txA = (-pad - p1.x) / dx;
    const txB = (canvasWidth + pad - p1.x) / dx;
    t0 = Math.max(t0, Math.min(txA, txB));
    t1 = Math.min(t1, Math.max(txA, txB));
    if (t0 > t1) return null;
  }

  const a1 = { x: p1.x + t0 * dx, y: p1.y + t0 * dy };
  const a2 = { x: p1.x + t1 * dx, y: p1.y + t1 * dy };
  const b1 = { x: a1.x, y: a1.y + offsetY };
  const b2 = { x: a2.x, y: a2.y + offsetY };

  const minY = Math.min(a1.y, a2.y, b1.y, b2.y);
  const maxY = Math.max(a1.y, a2.y, b1.y, b2.y);
  if (maxY < -pad || minY > canvasHeight + pad) return null;

  return { a1, a2, b1, b2 };
}

export function isPointVisible(pt: ScreenPoint, canvasWidth: number, canvasHeight: number, pad = 12): boolean {
  return (
    Number.isFinite(pt.x) && Number.isFinite(pt.y) &&
    pt.x >= -pad && pt.x <= canvasWidth + pad && pt.y >= -pad && pt.y <= canvasHeight + pad
  );
}
