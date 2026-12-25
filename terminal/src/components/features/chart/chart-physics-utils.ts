export interface LogicalSpan { from: number; to: number; }
export interface PriceSpan { from: number; to: number; }
export interface PriceBounds { minValue: number; maxValue: number; }
export interface VelocitySample { x: number; y: number; tMs: number; }

export const INERTIA_FRICTION = 4.2;
export const INERTIA_STOP_PX_PER_SEC = 12;
export const INERTIA_MIN_LAUNCH_PX_PER_SEC = 85;
export const INERTIA_MAX_PX_PER_SEC = 4200;
export const ZOOM_EASE_TAU_MS = 90;
export const PAN_EASE_TAU_MS = 80;
export const TRACKPAD_EASE_TAU_MS = 45;
export const AUTOSCALE_EASE_TAU_MS = 105;
export const RANGE_SNAP_EPSILON = 0.004;
export const MIN_VISIBLE_BARS = 8;
export const MAX_VISIBLE_BARS = 1200;

const VELOCITY_WINDOW_MS = 95;
const RELEASE_PAUSE_CUTOFF_MS = 75;
const PINCH_ZOOM_SCALE = 4.2;
const AXIS_LOCK_RATIO = 1.25;

export function normalizeWheelDeltaPx(delta: number, deltaMode: number): number {
  if (!Number.isFinite(delta)) return 0;
  if (deltaMode === 1) return delta * 16;
  if (deltaMode === 2) return delta * 120;
  return delta;
}

/** Frame-rate-independent exponential approach of `current` toward `target` (tauMs <= 0 snaps). */
export function easeToward(current: number, target: number, dtMs: number, tauMs: number): number {
  if (tauMs <= 0) return target;
  const safeDt = Math.min(64, Math.max(0, dtMs));
  return current + (target - current) * (1 - Math.exp(-safeDt / tauMs));
}

/** Computes smoothed pointer release velocity (px/sec); returns zero if paused before release. */
export function computeReleaseVelocity(samples: readonly VelocitySample[], nowMs: number): { vx: number; vy: number } {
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
  if (!Number.isFinite(speed) || speed < INERTIA_MIN_LAUNCH_PX_PER_SEC) return { vx: 0, vy: 0 };
  const scale = speed > INERTIA_MAX_PX_PER_SEC ? INERTIA_MAX_PX_PER_SEC / speed : 1;
  return { vx: rawVx * scale, vy: rawVy * scale };
}

/** Frame-rate-independent exponential friction decay for inertial panning. */
export function stepInertiaVelocity(
  vx: number, vy: number, dtSec: number, friction = INERTIA_FRICTION,
): { vx: number; vy: number; stopped: boolean } {
  const decay = Math.exp(-friction * Math.min(0.064, Math.max(0, dtSec)));
  const nextVx = vx * decay;
  const nextVy = vy * decay;
  if (Math.hypot(nextVx, nextVy) < INERTIA_STOP_PX_PER_SEC) return { vx: 0, vy: 0, stopped: true };
  return { vx: nextVx, vy: nextVy, stopped: false };
}

/** Computes a zoomed logical range anchored under `anchorRatio` (0 = left, 1 = right). */
export function computeZoomTargetRange(
  current: LogicalSpan, anchorRatio: number, deltaPx: number,
  minBars = MIN_VISIBLE_BARS, maxBars = MAX_VISIBLE_BARS,
): LogicalSpan {
  const span = current.to - current.from;
  if (!Number.isFinite(span) || span <= 0) return current;
  const clampedAnchor = Math.min(1, Math.max(0, anchorRatio));
  const clampedDelta = Math.min(480, Math.max(-480, deltaPx));
  const nextSpan = Math.min(maxBars, Math.max(minBars, span * Math.exp(clampedDelta * 0.00145)));
  const pivot = current.from + span * clampedAnchor;
  return { from: pivot - nextSpan * clampedAnchor, to: pivot + nextSpan * (1 - clampedAnchor) };
}

/** Shifts a logical range horizontally by pixel drag/wheel delta. */
export function shiftLogicalRangeByPx(current: LogicalSpan, deltaPx: number, plotWidth: number): LogicalSpan {
  const span = current.to - current.from;
  if (!Number.isFinite(span) || span <= 0 || plotWidth <= 0) return current;
  const barDelta = (deltaPx / plotWidth) * span;
  return { from: current.from + barDelta, to: current.to + barDelta };
}

/** Smoothly eases a logical range toward `target` using an exponential time-constant (`tauMs`). */
export function easeLogicalRange(
  current: LogicalSpan, target: LogicalSpan, dtMs: number, tauMs = ZOOM_EASE_TAU_MS,
): { range: LogicalSpan; settled: boolean } {
  const nextFrom = easeToward(current.from, target.from, dtMs, tauMs);
  const nextTo = easeToward(current.to, target.to, dtMs, tauMs);
  if (Math.max(Math.abs(target.from - nextFrom), Math.abs(target.to - nextTo)) <= RANGE_SNAP_EPSILON) {
    return { range: { from: target.from, to: target.to }, settled: true };
  }
  return { range: { from: nextFrom, to: nextTo }, settled: false };
}

/** Smoothly glides autoscale Y-axis bounds toward `target`, snapping on large regime/symbol jumps. */
export function easeAutoscaleBounds(
  current: PriceBounds | null, target: PriceBounds, dtMs: number, tauMs = AUTOSCALE_EASE_TAU_MS,
): { bounds: PriceBounds; settled: boolean } {
  const targetSpan = Math.max(1e-7, target.maxValue - target.minValue);
  if (!current || !Number.isFinite(current.minValue) || !Number.isFinite(current.maxValue)) {
    return { bounds: { ...target }, settled: true };
  }
  const midCur = (current.minValue + current.maxValue) * 0.5;
  const midTarget = (target.minValue + target.maxValue) * 0.5;
  const relJump = Math.abs(midTarget - midCur) / Math.max(Math.abs(midTarget), targetSpan, 1e-6);
  if (relJump > 0.35) {
    return { bounds: { ...target }, settled: true };
  }
  const nextMin = easeToward(current.minValue, target.minValue, dtMs, tauMs);
  const nextMax = easeToward(current.maxValue, target.maxValue, dtMs, tauMs);
  const eps = Math.max(1e-7, targetSpan * 0.0005);
  if (Math.max(Math.abs(target.minValue - nextMin), Math.abs(target.maxValue - nextMax)) <= eps) {
    return { bounds: { ...target }, settled: true };
  }
  return { bounds: { minValue: nextMin, maxValue: nextMax }, settled: false };
}

/** Shifts vertical visible price range in Free Pan mode from screen Y pixel delta. */
export function shiftPriceRangeByDeltaY(range: PriceSpan, deltaYPx: number, paneHeight: number): PriceSpan {
  const span = range.to - range.from;
  if (!Number.isFinite(span) || span <= 0 || paneHeight <= 0 || !Number.isFinite(deltaYPx)) return range;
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
  | { kind: 'zoom'; deltaPx: number; direct: boolean; tauMs: number }
  | { kind: 'pan'; deltaPx: number; direct: boolean; tauMs: number }
  | { kind: 'none' };

/**
 * Classifies trackpad pinch-zoom (`ctrlKey`), continuous pixel streams, and mouse wheels.
 * Only `ctrlKey` pinch-zoom runs direct 1:1; all wheel zooms and pans glide via `easeToward`.
 */
export function classifyWheelGesture(input: {
  deltaX: number; deltaY: number; deltaMode: number; ctrlKey: boolean; shiftKey: boolean;
}): WheelGestureAction {
  const dx = normalizeWheelDeltaPx(input.deltaX, input.deltaMode);
  const dy = normalizeWheelDeltaPx(input.deltaY, input.deltaMode);
  if (input.ctrlKey && dy !== 0) return { kind: 'zoom', deltaPx: dy * PINCH_ZOOM_SCALE, direct: true, tauMs: 0 };
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  const fineStream = input.deltaMode === 0 && Math.max(absX, absY) < 32;
  if (absX > 0 && absX >= absY * AXIS_LOCK_RATIO) {
    return { kind: 'pan', deltaPx: dx, direct: false, tauMs: fineStream ? TRACKPAD_EASE_TAU_MS : PAN_EASE_TAU_MS };
  }
  if (input.shiftKey && dy !== 0) {
    return { kind: 'pan', deltaPx: dy, direct: false, tauMs: fineStream ? TRACKPAD_EASE_TAU_MS : PAN_EASE_TAU_MS };
  }
  if (dy !== 0) {
    return { kind: 'zoom', deltaPx: dy, direct: false, tauMs: fineStream ? TRACKPAD_EASE_TAU_MS : ZOOM_EASE_TAU_MS };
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
