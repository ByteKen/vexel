export interface LogicalSpan {
  from: number;
  to: number;
}

export interface PriceSpan {
  from: number;
  to: number;
}

export interface VelocitySample {
  x: number;
  y: number;
  tMs: number;
}

export const INERTIA_FRICTION = 5.4;
export const INERTIA_STOP_PX_PER_SEC = 14;
export const INERTIA_MIN_LAUNCH_PX_PER_SEC = 95;
export const INERTIA_MAX_PX_PER_SEC = 4200;
export const WHEEL_DAMP_LAMBDA = 18;
export const RANGE_SNAP_EPSILON = 0.004;
export const MIN_VISIBLE_BARS = 8;
export const MAX_VISIBLE_BARS = 1200;

const VELOCITY_WINDOW_MS = 95;
const RELEASE_PAUSE_CUTOFF_MS = 75;

export function normalizeWheelDeltaPx(delta: number, deltaMode: number): number {
  if (!Number.isFinite(delta)) return 0;
  if (deltaMode === 1) return delta * 16;
  if (deltaMode === 2) return delta * 120;
  return delta;
}

/**
 * Computes smoothed pointer release velocity (px/sec) from trailing samples.
 * Returns zero if the user paused before lifting the mouse button.
 */
export function computeReleaseVelocity(
  samples: readonly VelocitySample[],
  nowMs: number,
): { vx: number; vy: number } {
  if (samples.length < 2) return { vx: 0, vy: 0 };
  const last = samples[samples.length - 1];
  if (nowMs - last.tMs > RELEASE_PAUSE_CUTOFF_MS) return { vx: 0, vy: 0 };

  const cutoff = last.tMs - VELOCITY_WINDOW_MS;
  let first = samples[0];
  for (let i = samples.length - 2; i >= 0; i--) {
    first = samples[i];
    if (first.tMs <= cutoff) break;
  }

  const dtSec = (last.tMs - first.tMs) / 1000;
  if (dtSec <= 0.004) return { vx: 0, vy: 0 };

  const rawVx = (last.x - first.x) / dtSec;
  const rawVy = (last.y - first.y) / dtSec;
  const speed = Math.hypot(rawVx, rawVy);
  if (!Number.isFinite(speed) || speed < INERTIA_MIN_LAUNCH_PX_PER_SEC) {
    return { vx: 0, vy: 0 };
  }
  const scale = speed > INERTIA_MAX_PX_PER_SEC ? INERTIA_MAX_PX_PER_SEC / speed : 1;
  return { vx: rawVx * scale, vy: rawVy * scale };
}

/** Frame-rate-independent exponential friction decay for inertial panning. */
export function stepInertiaVelocity(
  vx: number,
  vy: number,
  dtSec: number,
  friction = INERTIA_FRICTION,
): { vx: number; vy: number; stopped: boolean } {
  const safeDt = Math.min(0.05, Math.max(0, dtSec));
  const decay = Math.exp(-friction * safeDt);
  const nextVx = vx * decay;
  const nextVy = vy * decay;
  if (Math.hypot(nextVx, nextVy) < INERTIA_STOP_PX_PER_SEC) {
    return { vx: 0, vy: 0, stopped: true };
  }
  return { vx: nextVx, vy: nextVy, stopped: false };
}

/**
 * Computes a zoomed logical range anchored exactly under `anchorRatio` (0 = left edge, 1 = right edge).
 * Positive `deltaPx` zooms out (more visible bars); negative zooms in (fewer bars).
 */
export function computeZoomTargetRange(
  current: LogicalSpan,
  anchorRatio: number,
  deltaPx: number,
  minBars = MIN_VISIBLE_BARS,
  maxBars = MAX_VISIBLE_BARS,
): LogicalSpan {
  const span = current.to - current.from;
  if (!Number.isFinite(span) || span <= 0) return current;
  const clampedAnchor = Math.min(1, Math.max(0, anchorRatio));
  const clampedDelta = Math.min(480, Math.max(-480, deltaPx));
  const factor = Math.exp(clampedDelta * 0.00145);
  const nextSpan = Math.min(maxBars, Math.max(minBars, span * factor));
  const pivot = current.from + span * clampedAnchor;
  return {
    from: pivot - nextSpan * clampedAnchor,
    to: pivot + nextSpan * (1 - clampedAnchor),
  };
}

/** Shifts a logical range horizontally by pixel drag/wheel delta (positive delta = pan right / earlier bars). */
export function shiftLogicalRangeByPx(
  current: LogicalSpan,
  deltaPx: number,
  plotWidth: number,
): LogicalSpan {
  const span = current.to - current.from;
  if (!Number.isFinite(span) || span <= 0 || plotWidth <= 0) return current;
  const barDelta = (deltaPx / plotWidth) * span;
  return { from: current.from + barDelta, to: current.to + barDelta };
}

/** Frame-rate-independent exponential damping from `current` toward `target`. */
export function dampRange(
  current: LogicalSpan,
  target: LogicalSpan,
  dtSec: number,
  lambda = WHEEL_DAMP_LAMBDA,
): { range: LogicalSpan; settled: boolean } {
  const safeDt = Math.min(0.05, Math.max(0, dtSec));
  const alpha = 1 - Math.exp(-lambda * safeDt);
  const nextFrom = current.from + (target.from - current.from) * alpha;
  const nextTo = current.to + (target.to - current.to) * alpha;
  const rem = Math.max(Math.abs(target.from - nextFrom), Math.abs(target.to - nextTo));
  if (rem <= RANGE_SNAP_EPSILON) {
    return { range: { from: target.from, to: target.to }, settled: true };
  }
  return { range: { from: nextFrom, to: nextTo }, settled: false };
}

/** Shifts vertical visible price range in Free Pan mode from screen Y pixel delta (downward = +deltaYPx). */
export function shiftPriceRangeByDeltaY(
  range: PriceSpan,
  deltaYPx: number,
  paneHeight: number,
): PriceSpan {
  const span = range.to - range.from;
  if (!Number.isFinite(span) || span <= 0 || paneHeight <= 0 || !Number.isFinite(deltaYPx)) {
    return range;
  }
  const deltaPrice = (deltaYPx / paneHeight) * span;
  return { from: range.from + deltaPrice, to: range.to + deltaPrice };
}

export function easeOutCubic(t: number): number {
  const clamped = Math.min(1, Math.max(0, t));
  return 1 - Math.pow(1 - clamped, 3);
}

export function shiftSpan(span: LogicalSpan, delta: number): LogicalSpan {
  return { from: span.from + delta, to: span.to + delta };
}

export type WheelGestureAction =
  | { kind: 'zoom'; deltaPx: number; direct: boolean }
  | { kind: 'pan'; deltaPx: number; direct: boolean }
  | { kind: 'none' };

const PINCH_ZOOM_SCALE = 4.2;
const AXIS_LOCK_RATIO = 1.25;

/**
 * Classifies trackpad pinch-zoom (`ctrlKey`), continuous pixel streams (macOS/Linux touchpads),
 * and notched mouse-wheel ticks so trackpads avoid double-inertia and diagonal pan jitter.
 */
export function classifyWheelGesture(input: {
  deltaX: number;
  deltaY: number;
  deltaMode: number;
  ctrlKey: boolean;
  shiftKey: boolean;
}): WheelGestureAction {
  const dx = normalizeWheelDeltaPx(input.deltaX, input.deltaMode);
  const dy = normalizeWheelDeltaPx(input.deltaY, input.deltaMode);
  if (input.ctrlKey && dy !== 0) {
    return { kind: 'zoom', deltaPx: dy * PINCH_ZOOM_SCALE, direct: true };
  }
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  // Notched mouse wheels typically emit deltaMode != 0 or exact integer multiples of ~100/120px on Y only.
  const isDiscreteNotch =
    input.deltaMode !== 0 || (absX === 0 && absY >= 48 && (absY % 50 === 0 || absY % 40 === 0 || absY % 30 === 0));
  const direct = !isDiscreteNotch && input.deltaMode === 0;
  if (absX > 0 && absX >= absY * AXIS_LOCK_RATIO) {
    return { kind: 'pan', deltaPx: dx, direct };
  }
  if (input.shiftKey && dy !== 0) {
    return { kind: 'pan', deltaPx: dy, direct };
  }
  if (dy !== 0) {
    return { kind: 'zoom', deltaPx: dy, direct };
  }
  return { kind: 'none' };
}

export function interpolateRange(fromRange: LogicalSpan, toRange: LogicalSpan, t: number): LogicalSpan {
  const e = easeOutCubic(t);
  return {
    from: fromRange.from + (toRange.from - fromRange.from) * e,
    to: fromRange.to + (toRange.to - fromRange.to) * e,
  };
}
