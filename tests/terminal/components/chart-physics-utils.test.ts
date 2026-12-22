import { describe, expect, it } from 'vitest';
import {
  classifyWheelGesture,
  computeReleaseVelocity,
  computeZoomTargetRange,
  dampRange,
  interpolateRange,
  shiftLogicalRangeByPx,
  shiftPriceRangeByDeltaY,
  stepInertiaVelocity,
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

    // Pausing > 75ms before releasing mouse should NOT launch inertia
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
    expect(step1.vx).toBeGreaterThan(850);

    const tiny = stepInertiaVelocity(8, 4, 0.016);
    expect(tiny.stopped).toBe(true);
    expect(tiny.vx).toBe(0);
    expect(tiny.vy).toBe(0);
  });

  it('keeps the cursor anchor bar fixed while zooming in and out and respects bounds', () => {
    const cur = { from: 100, to: 200 };
    const anchor = 0.7;
    const pivotBefore = cur.from + (cur.to - cur.from) * anchor; // 170

    const zoomedIn = computeZoomTargetRange(cur, anchor, -120);
    expect(zoomedIn.to - zoomedIn.from).toBeLessThan(100);
    const pivotAfterIn = zoomedIn.from + (zoomedIn.to - zoomedIn.from) * anchor;
    expect(pivotAfterIn).toBeCloseTo(pivotBefore, 6);

    const zoomedOut = computeZoomTargetRange(cur, anchor, 120);
    expect(zoomedOut.to - zoomedOut.from).toBeGreaterThan(100);
    const pivotAfterOut = zoomedOut.from + (zoomedOut.to - zoomedOut.from) * anchor;
    expect(pivotAfterOut).toBeCloseTo(pivotBefore, 6);

    const clampedMin = computeZoomTargetRange({ from: 95, to: 105 }, 0.5, -480, 8, 500);
    expect(clampedMin.to - clampedMin.from).toBeCloseTo(8, 6);
  });

  it('damps ranges monotonically, shifts vertical free-pan price accurately, and interpolates glides', () => {
    const mid = dampRange({ from: 100, to: 200 }, { from: 120, to: 220 }, 0.016);
    expect(mid.settled).toBe(false);
    expect(mid.range.from).toBeGreaterThan(100);
    expect(mid.range.from).toBeLessThan(120);

    const snapped = dampRange({ from: 119.999, to: 219.999 }, { from: 120, to: 220 }, 0.016);
    expect(snapped.settled).toBe(true);
    expect(snapped.range).toEqual({ from: 120, to: 220 });

    const shiftedX = shiftLogicalRangeByPx({ from: 100, to: 200 }, 50, 500);
    expect(shiftedX).toEqual({ from: 110, to: 210 });

    // Dragging down (+40px on 400px pane across 100-pt span) moves window up by +10 pts
    const shiftedY = shiftPriceRangeByDeltaY({ from: 3600, to: 3700 }, 40, 400);
    expect(shiftedY).toEqual({ from: 3610, to: 3710 });

    const glideHalf = interpolateRange({ from: 0, to: 100 }, { from: 100, to: 200 }, 0.5);
    expect(glideHalf.from).toBeCloseTo(87.5, 4); // easeOutCubic(0.5) = 0.875
    expect(interpolateRange({ from: 0, to: 100 }, { from: 100, to: 200 }, 1)).toEqual({ from: 100, to: 200 });
  });

  it('classifies trackpad pinch-zoom, continuous pixel panning, axis-lock, and notched mouse wheels', () => {
    const pinch = classifyWheelGesture({ deltaX: 0, deltaY: -4, deltaMode: 0, ctrlKey: true, shiftKey: false });
    expect(pinch.kind).toBe('zoom');
    if (pinch.kind === 'zoom') {
      expect(pinch.direct).toBe(true);
      expect(pinch.deltaPx).toBeLessThan(-10);
    }

    const trackpadPan = classifyWheelGesture({ deltaX: 14, deltaY: 3, deltaMode: 0, ctrlKey: false, shiftKey: false });
    expect(trackpadPan).toEqual({ kind: 'pan', deltaPx: 14, direct: true });

    // Diagonal jitter where |dx| barely exceeds |dy| stays locked to zoom instead of flipping axes
    const diagZoom = classifyWheelGesture({ deltaX: 11, deltaY: 10, deltaMode: 0, ctrlKey: false, shiftKey: false });
    expect(diagZoom).toEqual({ kind: 'zoom', deltaPx: 10, direct: true });

    // Classic notched mouse wheel (deltaY=120, deltaX=0) uses damped inertia
    const mouseWheel = classifyWheelGesture({ deltaX: 0, deltaY: 120, deltaMode: 0, ctrlKey: false, shiftKey: false });
    expect(mouseWheel).toEqual({ kind: 'zoom', deltaPx: 120, direct: false });
  });
});
