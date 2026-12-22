import { useCallback, useEffect, useRef } from 'react';
import { subscribeMarketDataset } from '@/hooks/use-market-stream';
import { isSecondaryClick } from '@/lib/platform';
import { useWorkspaceStore } from '@/stores/workspace-state';
import {
  classifyWheelGesture, computeReleaseVelocity, computeZoomTargetRange, dampRange, interpolateRange,
  shiftLogicalRangeByPx, shiftPriceRangeByDeltaY, shiftSpan, stepInertiaVelocity,
} from './chart-physics-utils';
import type { IChartApi, ISeriesApi } from 'lightweight-charts';
import type { SymbolCode, Timeframe } from '@/lib/market/market.types';
import type { LogicalSpan, VelocitySample } from './chart-physics-utils';
import type { VexelDrawingsPrimitive } from './primitives/drawings-primitive';

interface UseChartPhysicsParams {
  containerRef: React.RefObject<HTMLDivElement | null>;
  chart: IChartApi | null;
  series: ISeriesApi<'Candlestick'> | null;
  primitive: VexelDrawingsPrimitive | null;
  symbol: SymbolCode;
  timeframe: Timeframe;
  hasBars: boolean;
}

export interface GlideOptions { durationMs?: number; onComplete?: () => void; }
export type GlideToLogicalRangeFn = (target: LogicalSpan, opts?: GlideOptions) => void;

type ActiveAnimation =
  | { kind: 'inertia'; vx: number; vy: number; lastMs: number }
  | { kind: 'damp'; target: LogicalSpan; lastMs: number }
  | { kind: 'glide'; from: LogicalSpan; to: LogicalSpan; startMs: number; durationMs: number; onComplete?: () => void };

const TIME_AXIS_H = 26;
const MAX_SAMPLES = 12;

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

function isChartScrollEnabled(chart: IChartApi): boolean {
  const hs = chart.options().handleScroll;
  return typeof hs === 'boolean' ? hs : Boolean(hs.pressedMouseMove);
}

export function useChartPhysics({
  containerRef, chart, series, primitive, symbol, timeframe, hasBars,
}: UseChartPhysicsParams): { glideToLogicalRange: GlideToLogicalRangeFn } {
  const animRef = useRef<ActiveAnimation | null>(null);
  const rafRef = useRef<number | null>(null);
  const chartRef = useRef<IChartApi | null>(chart);
  const primitiveRef = useRef<VexelDrawingsPrimitive | null>(primitive);
  const scheduleTickRef = useRef<() => void>(() => {});
  chartRef.current = chart;
  primitiveRef.current = primitive;

  const stopAnimation = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    animRef.current = null;
  }, []);

  const glideToLogicalRange = useCallback<GlideToLogicalRangeFn>((target, opts) => {
    const activeChart = chartRef.current;
    if (!activeChart) return;
    stopAnimation();
    try {
      const cur = activeChart.timeScale().getVisibleLogicalRange();
      if (!cur || prefersReducedMotion()) {
        activeChart.timeScale().setVisibleLogicalRange(target);
        primitiveRef.current?.requestRedraw();
        opts?.onComplete?.();
        return;
      }
      animRef.current = {
        kind: 'glide', from: { from: cur.from, to: cur.to }, to: { from: target.from, to: target.to },
        startMs: performance.now(), durationMs: opts?.durationMs ?? 260, onComplete: opts?.onComplete,
      };
      scheduleTickRef.current();
    } catch { /* disposed */ }
  }, [stopAnimation]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !chart || !series || !hasBars) return;

    const ts = chart.timeScale();
    const ps = chart.priceScale('right');
    let dragging = false;
    let samples: VelocitySample[] = [];
    let downLogical: LogicalSpan | null = null;
    let downPrice: { from: number; to: number } | null = null;

    const measurePlot = () => {
      const rect = el.getBoundingClientRect();
      const axisW = Math.max(52, ps.width());
      const paneH = chart.panes()[0]?.getHeight() ?? Math.max(40, rect.height - TIME_AXIS_H);
      return { rect, plotWidth: Math.max(40, rect.width - axisW), paneHeight: Math.max(40, paneH) };
    };

    const tick = (nowMs: number) => {
      rafRef.current = null;
      const anim = animRef.current;
      if (!anim) return;

      try {
        if (anim.kind === 'inertia') {
          const dtSec = Math.min(0.05, Math.max(0.001, (nowMs - anim.lastMs) / 1000));
          anim.lastMs = nowMs;
          const { plotWidth, paneHeight } = measurePlot();
          const curLr = ts.getVisibleLogicalRange();
          if (curLr && anim.vx !== 0) ts.setVisibleLogicalRange(shiftLogicalRangeByPx(curLr, -anim.vx * dtSec, plotWidth));
          if (anim.vy !== 0 && ps.options().autoScale === false) {
            const curPr = ps.getVisibleRange();
            if (curPr) ps.setVisibleRange(shiftPriceRangeByDeltaY(curPr, anim.vy * dtSec, paneHeight));
          }
          primitive?.requestRedraw();
          const next = stepInertiaVelocity(anim.vx, anim.vy, dtSec);
          if (next.stopped) { animRef.current = null; return; }
          anim.vx = next.vx; anim.vy = next.vy;
        } else if (anim.kind === 'damp') {
          const dtSec = Math.min(0.05, Math.max(0.001, (nowMs - anim.lastMs) / 1000));
          anim.lastMs = nowMs;
          const curLr = ts.getVisibleLogicalRange();
          if (!curLr) { animRef.current = null; return; }
          const stepped = dampRange(curLr, anim.target, dtSec);
          ts.setVisibleLogicalRange(stepped.range);
          primitive?.requestRedraw();
          if (stepped.settled) { animRef.current = null; return; }
        } else {
          const t = anim.durationMs > 0 ? Math.min(1, (nowMs - anim.startMs) / anim.durationMs) : 1;
          ts.setVisibleLogicalRange(interpolateRange(anim.from, anim.to, t));
          primitive?.requestRedraw();
          if (t >= 1) { const done = anim.onComplete; animRef.current = null; done?.(); return; }
        }
        rafRef.current = requestAnimationFrame(tick);
      } catch {
        animRef.current = null;
      }
    };

    const scheduleTick = () => { if (rafRef.current === null) rafRef.current = requestAnimationFrame(tick); };
    scheduleTickRef.current = scheduleTick;

    const onPointerDownCapture = (e: PointerEvent) => {
      stopAnimation();
      if (e.button !== 0 || isSecondaryClick(e) || prefersReducedMotion() || useWorkspaceStore.getState().activeTool !== 'crosshair') return;
      const { rect, plotWidth, paneHeight } = measurePlot();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      if (x < 0 || x >= plotWidth || y < 0 || y >= paneHeight) return;

      dragging = true;
      samples = [{ x: e.clientX, y: e.clientY, tMs: performance.now() }];
      try {
        const lr = ts.getVisibleLogicalRange();
        const pr = ps.getVisibleRange();
        downLogical = lr ? { from: lr.from, to: lr.to } : null;
        downPrice = pr ? { from: pr.from, to: pr.to } : null;
      } catch { downLogical = null; downPrice = null; }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!dragging) return;
      if (!isChartScrollEnabled(chart) || useWorkspaceStore.getState().activeTool !== 'crosshair') {
        dragging = false; samples = []; return;
      }
      samples.push({ x: e.clientX, y: e.clientY, tMs: performance.now() });
      if (samples.length > MAX_SAMPLES) samples.shift();
    };

    const onPointerUp = () => {
      if (!dragging) return;
      dragging = false;
      const captured = samples;
      samples = [];
      if (!isChartScrollEnabled(chart) || prefersReducedMotion()) return;
      try {
        const curLr = ts.getVisibleLogicalRange();
        const curPr = ps.getVisibleRange();
        const movedX = Boolean(downLogical && curLr && Math.abs(curLr.from - downLogical.from) > 0.02);
        const movedY = Boolean(downPrice && curPr && Math.abs(curPr.from - downPrice.from) > 1e-6);
        if (!movedX && !movedY) return;
        const vel = computeReleaseVelocity(captured, performance.now());
        const vx = movedX ? vel.vx : 0;
        const vy = movedY && ps.options().autoScale === false ? vel.vy : 0;
        if (vx === 0 && vy === 0) return;
        animRef.current = { kind: 'inertia', vx, vy, lastMs: performance.now() };
        scheduleTick();
      } catch { /* disposed */ }
    };

    const onWheelCapture = (e: WheelEvent) => {
      if (e.defaultPrevented || !isChartScrollEnabled(chart)) return;
      const { rect, plotWidth } = measurePlot();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      if (x < 0 || x >= plotWidth || y < 0) return;
      e.preventDefault();
      e.stopPropagation();

      try {
        const gesture = classifyWheelGesture(e);
        if (gesture.kind === 'none') return;
        const base = animRef.current?.kind === 'damp' ? animRef.current.target : ts.getVisibleLogicalRange();
        if (!base) return;
        const target = gesture.kind === 'pan'
          ? shiftLogicalRangeByPx(base, gesture.deltaPx, plotWidth)
          : computeZoomTargetRange(base, x / plotWidth, gesture.deltaPx);
        if (gesture.direct || prefersReducedMotion()) {
          stopAnimation(); ts.setVisibleLogicalRange(target); primitive?.requestRedraw();
        } else {
          animRef.current = { kind: 'damp', target, lastMs: performance.now() }; scheduleTick();
        }
      } catch { /* disposed */ }
    };

    const blockSafariGesture = (e: Event) => { e.preventDefault(); };
    const unsubDs = subscribeMarketDataset(symbol, timeframe, (_ds, meta) => {
      if (meta?.reason !== 'prepend' || meta.addedCount <= 0) return;
      if (downLogical) downLogical = shiftSpan(downLogical, meta.addedCount);
      const anim = animRef.current;
      if (anim?.kind === 'damp') anim.target = shiftSpan(anim.target, meta.addedCount);
      else if (anim?.kind === 'glide') { anim.from = shiftSpan(anim.from, meta.addedCount); anim.to = shiftSpan(anim.to, meta.addedCount); }
    });

    el.addEventListener('pointerdown', onPointerDownCapture, { capture: true });
    window.addEventListener('pointermove', onPointerMove); window.addEventListener('pointerup', onPointerUp); window.addEventListener('pointercancel', onPointerUp);
    el.addEventListener('wheel', onWheelCapture, { passive: false, capture: true });
    el.addEventListener('gesturestart', blockSafariGesture, { passive: false }); el.addEventListener('gesturechange', blockSafariGesture, { passive: false });

    return () => {
      stopAnimation(); unsubDs();
      el.removeEventListener('pointerdown', onPointerDownCapture, { capture: true });
      window.removeEventListener('pointermove', onPointerMove); window.removeEventListener('pointerup', onPointerUp); window.removeEventListener('pointercancel', onPointerUp);
      el.removeEventListener('wheel', onWheelCapture, { capture: true });
      el.removeEventListener('gesturestart', blockSafariGesture); el.removeEventListener('gesturechange', blockSafariGesture);
    };
  }, [containerRef, chart, series, primitive, symbol, timeframe, hasBars, stopAnimation]);

  return { glideToLogicalRange };
}
