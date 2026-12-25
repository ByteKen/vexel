import { useCallback, useEffect, useRef } from 'react';
import { subscribeMarketDataset } from '@/hooks/use-market-stream';
import { isSecondaryClick } from '@/lib/platform';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { attachAutoscaleGlide } from './chart-autoscale-glide';
import {
  classifyWheelGesture, computeReleaseVelocity, computeZoomTargetRange, easeLogicalRange,
  interpolateRange, shiftLogicalRangeByPx, shiftPriceRangeByDeltaY, shiftSpan, stepInertiaVelocity,
} from './chart-physics-utils';
import type { IChartApi, ISeriesApi } from 'lightweight-charts';
import type { SymbolCode, Timeframe } from '@/lib/market/market.types';
import type { LogicalSpan, VelocitySample } from './chart-physics-utils';
import type { TaviDrawingsPrimitive } from './primitives/drawings-primitive';

interface UseChartPhysicsParams {
  containerRef: React.RefObject<HTMLDivElement | null>;
  chart: IChartApi | null;
  series: ISeriesApi<'Candlestick'> | null;
  primitive: TaviDrawingsPrimitive | null;
  symbol: SymbolCode;
  timeframe: Timeframe;
  hasBars: boolean;
}

export interface GlideOptions { durationMs?: number; onComplete?: () => void; }
export type GlideToLogicalRangeFn = (target: LogicalSpan, opts?: GlideOptions) => void;

type ActiveXAnimation =
  | { kind: 'inertia'; vx: number; vy: number }
  | { kind: 'ease'; current: LogicalSpan; target: LogicalSpan; tauMs: number }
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
  const xAnimRef = useRef<ActiveXAnimation | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastFrameRef = useRef(0);
  const chartRef = useRef<IChartApi | null>(chart);
  const primitiveRef = useRef<TaviDrawingsPrimitive | null>(primitive);
  const startLoopRef = useRef<() => void>(() => {});
  chartRef.current = chart;
  primitiveRef.current = primitive;

  const stopXAnimation = useCallback(() => { xAnimRef.current = null; }, []);

  const stopLoop = useCallback(() => {
    if (rafRef.current !== null) { cancelAnimationFrame(rafRef.current); rafRef.current = null; }
    xAnimRef.current = null;
  }, []);

  const glideToLogicalRange = useCallback<GlideToLogicalRangeFn>((target, opts) => {
    const activeChart = chartRef.current;
    if (!activeChart) return;
    stopXAnimation();
    try {
      const cur = activeChart.timeScale().getVisibleLogicalRange();
      if (!cur || prefersReducedMotion()) {
        activeChart.timeScale().setVisibleLogicalRange(target);
        primitiveRef.current?.requestRedraw();
        opts?.onComplete?.();
        return;
      }
      xAnimRef.current = {
        kind: 'glide', from: { from: cur.from, to: cur.to }, to: { from: target.from, to: target.to },
        startMs: performance.now(), durationMs: opts?.durationMs ?? 260, onComplete: opts?.onComplete,
      };
      startLoopRef.current();
    } catch { /* disposed */ }
  }, [stopXAnimation]);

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

    const startLoop = () => {
      if (rafRef.current !== null) return;
      lastFrameRef.current = performance.now();
      rafRef.current = requestAnimationFrame(tick);
    };
    const yGlide = attachAutoscaleGlide(series, ps, prefersReducedMotion, startLoop);

    function tick(nowMs: number) {
      rafRef.current = null;
      const dtMs = Math.min(64, Math.max(1, nowMs - lastFrameRef.current));
      const dtSec = dtMs / 1000;
      lastFrameRef.current = nowMs;
      let xMoved = false;

      try {
        const anim = xAnimRef.current;
        if (anim) {
          xMoved = true;
          if (anim.kind === 'inertia') {
            const { plotWidth, paneHeight } = measurePlot();
            const curLr = ts.getVisibleLogicalRange();
            if (curLr && anim.vx !== 0) ts.setVisibleLogicalRange(shiftLogicalRangeByPx(curLr, -anim.vx * dtSec, plotWidth));
            if (anim.vy !== 0 && ps.options().autoScale === false) {
              const curPr = ps.getVisibleRange();
              if (curPr) ps.setVisibleRange(shiftPriceRangeByDeltaY(curPr, anim.vy * dtSec, paneHeight));
            }
            const next = stepInertiaVelocity(anim.vx, anim.vy, dtSec);
            if (next.stopped) xAnimRef.current = null;
            else { anim.vx = next.vx; anim.vy = next.vy; }
          } else if (anim.kind === 'ease') {
            const stepped = easeLogicalRange(anim.current, anim.target, dtMs, anim.tauMs);
            anim.current = stepped.range;
            ts.setVisibleLogicalRange(stepped.range);
            if (stepped.settled) xAnimRef.current = null;
          } else {
            const t = anim.durationMs > 0 ? Math.min(1, (nowMs - anim.startMs) / anim.durationMs) : 1;
            ts.setVisibleLogicalRange(interpolateRange(anim.from, anim.to, t));
            if (t >= 1) { const done = anim.onComplete; xAnimRef.current = null; done?.(); }
          }
        }

        const yMoved = yGlide.step(dtMs, xMoved);
        if (xMoved || yMoved) primitive?.requestRedraw();
        if (xAnimRef.current !== null || yGlide.active) rafRef.current = requestAnimationFrame(tick);
      } catch {
        xAnimRef.current = null;
      }
    }

    startLoopRef.current = startLoop;

    const onPointerDownCapture = (e: PointerEvent) => {
      stopXAnimation();
      if (e.button !== 0 || isSecondaryClick(e) || prefersReducedMotion() || useWorkspaceStore.getState().activeTool !== 'crosshair') return;
      const { rect, plotWidth, paneHeight } = measurePlot();
      const x = e.clientX - rect.left; const y = e.clientY - rect.top;
      if (x < 0 || x >= plotWidth || y < 0 || y >= paneHeight) return;

      dragging = true;
      samples = [{ x: e.clientX, y: e.clientY, tMs: performance.now() }];
      try {
        const lr = ts.getVisibleLogicalRange(); const pr = ps.getVisibleRange();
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
      const captured = samples; samples = [];
      if (!isChartScrollEnabled(chart) || prefersReducedMotion()) return;
      try {
        const curLr = ts.getVisibleLogicalRange(); const curPr = ps.getVisibleRange();
        const movedX = Boolean(downLogical && curLr && Math.abs(curLr.from - downLogical.from) > 0.02);
        const movedY = Boolean(downPrice && curPr && Math.abs(curPr.from - downPrice.from) > 1e-6);
        if (!movedX && !movedY) return;
        const vel = computeReleaseVelocity(captured, performance.now());
        const vx = movedX ? vel.vx : 0;
        const vy = movedY && ps.options().autoScale === false ? vel.vy : 0;
        if (vx === 0 && vy === 0) return;
        xAnimRef.current = { kind: 'inertia', vx, vy };
        startLoop();
      } catch { /* disposed */ }
    };

    const onWheelCapture = (e: WheelEvent) => {
      if (e.defaultPrevented || !isChartScrollEnabled(chart)) return;
      const { rect, plotWidth } = measurePlot();
      const x = e.clientX - rect.left; const y = e.clientY - rect.top;
      if (x < 0 || x >= plotWidth || y < 0) return;
      e.preventDefault(); e.stopPropagation();

      try {
        const gesture = classifyWheelGesture(e);
        if (gesture.kind === 'none') return;
        const prev = xAnimRef.current?.kind === 'ease' ? xAnimRef.current : null;
        const base = prev ? prev.target : ts.getVisibleLogicalRange();
        if (!base) return;
        const target = gesture.kind === 'pan'
          ? shiftLogicalRangeByPx(base, gesture.deltaPx, plotWidth)
          : computeZoomTargetRange(base, x / plotWidth, gesture.deltaPx);
        if (gesture.direct || prefersReducedMotion()) {
          stopXAnimation(); ts.setVisibleLogicalRange(target); primitive?.requestRedraw();
        } else {
          xAnimRef.current = { kind: 'ease', current: prev ? prev.current : { from: base.from, to: base.to }, target, tauMs: gesture.tauMs };
          startLoop();
        }
      } catch { /* disposed */ }
    };

    const blockSafariGesture = (e: Event) => { e.preventDefault(); };
    const unsubDs = subscribeMarketDataset(symbol, timeframe, (_ds, meta) => {
      if (meta?.reason !== 'prepend' || meta.addedCount <= 0) return;
      if (downLogical) downLogical = shiftSpan(downLogical, meta.addedCount);
      const anim = xAnimRef.current;
      if (anim?.kind === 'ease') { anim.current = shiftSpan(anim.current, meta.addedCount); anim.target = shiftSpan(anim.target, meta.addedCount); }
      else if (anim?.kind === 'glide') { anim.from = shiftSpan(anim.from, meta.addedCount); anim.to = shiftSpan(anim.to, meta.addedCount); }
    });

    el.addEventListener('pointerdown', onPointerDownCapture, { capture: true });
    window.addEventListener('pointermove', onPointerMove); window.addEventListener('pointerup', onPointerUp); window.addEventListener('pointercancel', onPointerUp);
    el.addEventListener('wheel', onWheelCapture, { passive: false, capture: true });
    el.addEventListener('gesturestart', blockSafariGesture, { passive: false }); el.addEventListener('gesturechange', blockSafariGesture, { passive: false });

    return () => {
      stopLoop(); unsubDs(); yGlide.dispose();
      el.removeEventListener('pointerdown', onPointerDownCapture, { capture: true });
      window.removeEventListener('pointermove', onPointerMove); window.removeEventListener('pointerup', onPointerUp); window.removeEventListener('pointercancel', onPointerUp);
      el.removeEventListener('wheel', onWheelCapture, { capture: true });
      el.removeEventListener('gesturestart', blockSafariGesture); el.removeEventListener('gesturechange', blockSafariGesture);
    };
  }, [containerRef, chart, series, primitive, symbol, timeframe, hasBars, stopLoop, stopXAnimation]);

  return { glideToLogicalRange };
}
