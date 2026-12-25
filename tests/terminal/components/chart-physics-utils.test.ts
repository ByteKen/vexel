import { describe, expect, it } from 'vitest';
import {
  classifyWheelGesture,
  computeReleaseVelocity,
  computeZoomTargetRange,
  easeAutoscaleBounds,
  easeLogicalRange,
  easeToward,
  interpolateRange,
  PAN_EASE_TAU_MS,
  shiftLogicalRangeByPx,
  shiftPriceRangeByDeltaY,
  stepInertiaVelocity,
  TRACKPAD_EASE_TAU_MS,
  ZOOM_EASE_TAU_MS,
} from '@/components/features/chart/chart-physics-utils';

describe('chart-physics-utils', () => {
  it('computes release velocity on fast flicks and zeroes out after a pause', () => {
    const flick = computeReleaseVelocity(
      [
        { x: 100, y: 200, tMs: 1000 },
        { x: 140, y: 210, tMs: 1032 },
        { x: 190, y: 225, tMs: 1064 },
      ],
      1070,
    );
    expect(flick.vx).toBeGreaterThan(1200);
    expect(flick.vy).toBeGreaterThan(300);

    const paused = computeReleaseVelocity(
      [
        { x: 100, y: 200, tMs: 1000 },
        { x: 220, y: 200, tMs: 1050 },
      ],
      1200,
    );
    expect(paused).toEqual({ vx: 0, vy: 0 });
  });

  it('decays inertial velocity smoothly and snaps to stopped', () => {
    const step1 = stepInertiaVelocity(1000, 0, 0.016);
    expect(step1.stopped).toBe(false);
    expect(step1.vx).toBeLessThan(1000);
    expect(step1.vx).toBeGreaterThan(880);

    const tiny = stepInertiaVelocity(6, 4, 0.016);
    expect(tiny.stopped).toBe(true);
    expect(tiny.vx).toBe(0);
    expect(tiny.vy).toBe(0);
  });

  it('keeps the cursor anchor bar fixed while zooming in and out and respects bounds', () => {
    const cur = { from: 100, to: 200 };
    const anchor = 0.7;
    const pivotBefore = cur.from + (cur.to - cur.from) * anchor;

    const zoomedIn = computeZoomTargetRange(cur, anchor, -120);
    expect(zoomedIn.to - zoomedIn.from).toBeLessThan(100);
    expect(zoomedIn.from + (zoomedIn.to - zoomedIn.from) * anchor).toBeCloseTo(pivotBefore, 6);

    const zoomedOut = computeZoomTargetRange(cur, anchor, 120);
    expect(zoomedOut.to - zoomedOut.from).toBeGreaterThan(100);
    expect(zoomedOut.from + (zoomedOut.to - zoomedOut.from) * anchor).toBeCloseTo(pivotBefore, 6);

    const clampedMin = computeZoomTargetRange({ from: 95, to: 105 }, 0.5, -480, 8, 500);
    expect(clampedMin.to - clampedMin.from).toBeCloseTo(8, 6);
  });

  it('eases logical ranges smoothly without overshoot, shifts free-pan Y, and interpolates glides', () => {
    expect(easeToward(0, 100, 50, 50)).toBeCloseTo(63.212, 2);
    expect(easeToward(0, 100, 5000, 90)).toBeCloseTo(easeToward(0, 100, 64, 90), 6);
    expect(easeToward(0, 100, 16, 0)).toBe(100);

    const mid = easeLogicalRange({ from: 100, to: 200 }, { from: 120, to: 220 }, 16, ZOOM_EASE_TAU_MS);
    expect(mid.settled).toBe(false);
    expect(mid.range.from).toBeGreaterThan(100);
    expect(mid.range.from).toBeLessThan(120);

    const snapped = easeLogicalRange({ from: 119.999, to: 219.999 }, { from: 120, to: 220 }, 16);
    expect(snapped.settled).toBe(true);
    expect(snapped.range).toEqual({ from: 120, to: 220 });

    expect(shiftLogicalRangeByPx({ from: 100, to: 200 }, 50, 500)).toEqual({ from: 110, to: 210 });
    expect(shiftPriceRangeByDeltaY({ from: 3600, to: 3700 }, 40, 400)).toEqual({ from: 3610, to: 3710 });
    expect(interpolateRange({ from: 0, to: 100 }, { from: 100, to: 200 }, 0.5).from).toBeCloseTo(87.5, 4);
    expect(interpolateRange({ from: 0, to: 100 }, { from: 100, to: 200 }, 1)).toEqual({ from: 100, to: 200 });
  });

  it('glides Y-axis autoscale monotonically and snaps cleanly across symbol jumps', () => {
    const glide = easeAutoscaleBounds({ minValue: 3600, maxValue: 3650 }, { minValue: 3610, maxValue: 3670 }, 16);
    expect(glide.settled).toBe(false);
    expect(glide.bounds.minValue).toBeGreaterThan(3600);
    expect(glide.bounds.minValue).toBeLessThan(3610);
    expect(glide.bounds.maxValue).toBeGreaterThan(3650);
    expect(glide.bounds.maxValue).toBeLessThan(3670);

    // Cross-symbol jump (GOLD -> EURUSD) snaps immediately instead of swooping across 3600 points
    const symbolSwitch = easeAutoscaleBounds({ minValue: 3600, maxValue: 3650 }, { minValue: 1.07, maxValue: 1.09 }, 16);
    expect(symbolSwitch.settled).toBe(true);
    expect(symbolSwitch.bounds).toEqual({ minValue: 1.07, maxValue: 1.09 });
  });

  it('classifies pinch-zoom as direct while easing mouse wheels, DPI-scaled ticks, and trackpad pans', () => {
    const pinch = classifyWheelGesture({ deltaX: 0, deltaY: -4, deltaMode: 0, ctrlKey: true, shiftKey: false });
    expect(pinch.kind).toBe('zoom');
    if (pinch.kind === 'zoom') {
      expect(pinch.direct).toBe(true);
      expect(pinch.deltaPx).toBeLessThan(-10);
    }

    const trackpadPan = classifyWheelGesture({ deltaX: 14, deltaY: 3, deltaMode: 0, ctrlKey: false, shiftKey: false });
    expect(trackpadPan).toEqual({ kind: 'pan', deltaPx: 14, direct: false, tauMs: TRACKPAD_EASE_TAU_MS });

    const diagZoom = classifyWheelGesture({ deltaX: 11, deltaY: 10, deltaMode: 0, ctrlKey: false, shiftKey: false });
    expect(diagZoom).toEqual({ kind: 'zoom', deltaPx: 10, direct: false, tauMs: TRACKPAD_EASE_TAU_MS });

    const mouseWheel = classifyWheelGesture({ deltaX: 0, deltaY: 120, deltaMode: 0, ctrlKey: false, shiftKey: false });
    expect(mouseWheel).toEqual({ kind: 'zoom', deltaPx: 120, direct: false, tauMs: ZOOM_EASE_TAU_MS });

    const dpiScaledWheel = classifyWheelGesture({ deltaX: 0, deltaY: 66.6667, deltaMode: 0, ctrlKey: false, shiftKey: false });
    expect(dpiScaledWheel).toEqual({ kind: 'zoom', deltaPx: 66.6667, direct: false, tauMs: ZOOM_EASE_TAU_MS });

    const shiftPan = classifyWheelGesture({ deltaX: 0, deltaY: 100, deltaMode: 0, ctrlKey: false, shiftKey: true });
    expect(shiftPan).toEqual({ kind: 'pan', deltaPx: 100, direct: false, tauMs: PAN_EASE_TAU_MS });
  });
});
