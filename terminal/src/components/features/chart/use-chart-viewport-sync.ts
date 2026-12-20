import { useEffect, useRef } from 'react';
import { getMarketDataset } from '@/hooks/use-market-stream';
import { DEFAULT_RIGHT_GAP_BARS, futureBarCount } from '@/lib/market/chart-time-utils';
import { canLoadMoreHistory, loadMoreMarketHistory } from '@/lib/market/market-history-cache';
import { clearSavedPriceRange, isPriceRangePlausible, saveChartViewport } from '@/lib/persistence/chart-state-storage';
import { useBacktestStore } from '@/stores/backtest-state';
import { getEffectiveChartBars, useReplayStore } from '@/stores/replay-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { captureChartViewport, computeVisibleBarsPriceRange, readVisiblePriceRange } from './chart-viewport-utils';
import type { IChartApi, ISeriesApi } from 'lightweight-charts';
import type { ChartPanMode, SymbolCode, Timeframe } from '@/lib/market/market.types';
import type { VexelDrawingsPrimitive } from './primitives/drawings-primitive';
import type { GlideToLogicalRangeFn } from './use-chart-physics';

interface UseChartViewportSyncParams {
  containerRef: React.RefObject<HTMLDivElement | null>;
  chart: IChartApi | null;
  series: ISeriesApi<'Candlestick'> | null;
  primitive: VexelDrawingsPrimitive | null;
  symbol: SymbolCode;
  timeframe: Timeframe;
  hasBars: boolean;
  panMode: ChartPanMode;
  resetSeq: number;
  glideToLogicalRange?: GlideToLogicalRangeFn;
}

const TIME_AXIS_H = 26;

export function useChartViewportSync({
  containerRef,
  chart,
  series,
  primitive,
  symbol,
  timeframe,
  hasBars,
  panMode,
  resetSeq,
  glideToLogicalRange,
}: UseChartViewportSyncParams): void {
  const prevResetRef = useRef(resetSeq);
  const prevModeRef = useRef<ChartPanMode>(panMode);
  const modeRef = useRef<ChartPanMode>(panMode);
  modeRef.current = panMode;

  const getPaneHeight = () => {
    const el = containerRef.current;
    try {
      return chart?.panes()[0]?.getHeight() ?? Math.max(40, (el?.clientHeight ?? 400) - TIME_AXIS_H);
    } catch {
      return Math.max(40, (el?.clientHeight ?? 400) - TIME_AXIS_H);
    }
  };

  // Persist viewport on horizontal pan/zoom, vertical free-pan, unload, and symbol/TF exit
  useEffect(() => {
    const el = containerRef.current;
    if (!el || !chart || !series || !hasBars) return;

    const ps = chart.priceScale('right');
    const ts = chart.timeScale();
    let timerId: number | null = null;
    let pointerInChart = false;

    const persistNow = (forceIncludePrice?: boolean) => {
      if (useReplayStore.getState().status !== 'idle') return;
      try {
        const isFree = forceIncludePrice ?? (modeRef.current === 'free' || ps.options().autoScale === false);
        const snap = captureChartViewport(chart, series, getPaneHeight(), isFree, futureBarCount(timeframe));
        if (!snap) return;
        const bars = getMarketDataset(symbol, timeframe).bars;
        if (snap.priceRange && !isPriceRangePlausible(snap.priceRange, bars)) {
          snap.priceRange = null;
        }
        saveChartViewport(symbol, timeframe, snap);
      } catch {
        // Chart instance may already be disposed when switching precision across symbols
      }
    };

    const schedulePersist = () => {
      if (timerId !== null) window.clearTimeout(timerId);
      timerId = window.setTimeout(() => {
        timerId = null;
        persistNow();
      }, 160);
    };

    const onRangeChange = (range: { from: number; to: number } | null) => {
      schedulePersist();
      if (useReplayStore.getState().status !== 'idle') return;
      if (range && range.from < 60 && useWorkspaceStore.getState().bridge.connected && canLoadMoreHistory(symbol, timeframe)) {
        void loadMoreMarketHistory(symbol, timeframe);
      }
    };
    ts.subscribeVisibleLogicalRangeChange(onRangeChange);

    const onPointerDown = () => { pointerInChart = true; };
    const onPointerUp = () => {
      if (!pointerInChart) return;
      pointerInChart = false;
      requestAnimationFrame(() => {
        try {
          const autoOn = ps.options().autoScale !== false;
          if (!autoOn && modeRef.current === 'fixed') {
            useWorkspaceStore.getState().setChartPanMode('free');
          }
          persistNow(!autoOn);
          primitive?.requestRedraw();
        } catch {
          // Disposed chart
        }
      });
    };

    const onWheel = () => schedulePersist();
    const onBeforeUnload = () => persistNow();

    el.addEventListener('pointerdown', onPointerDown, { capture: true });
    window.addEventListener('pointerup', onPointerUp);
    el.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('beforeunload', onBeforeUnload);

    return () => {
      if (timerId !== null) window.clearTimeout(timerId);
      persistNow();
      try { ts.unsubscribeVisibleLogicalRangeChange(onRangeChange); } catch { /* disposed */ }
      el.removeEventListener('pointerdown', onPointerDown, { capture: true });
      window.removeEventListener('pointerup', onPointerUp);
      el.removeEventListener('wheel', onWheel);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [containerRef, chart, series, primitive, symbol, timeframe, hasBars]);

  // Apply Fixed (autoScale: true) vs Free Pan (autoScale: false) on explicit mode toggles
  useEffect(() => {
    if (prevModeRef.current === panMode) return;
    prevModeRef.current = panMode;
    if (!chart || !series || !hasBars) return;
    const ps = chart.priceScale('right');
    const fCount = futureBarCount(timeframe);
    if (panMode === 'fixed') {
      ps.setAutoScale(true);
      clearSavedPriceRange(symbol, timeframe);
      const snap = captureChartViewport(chart, series, getPaneHeight(), false, fCount);
      if (snap) saveChartViewport(symbol, timeframe, snap);
    } else if (ps.options().autoScale !== false) {
      const bars = getMarketDataset(symbol, timeframe).bars;
      const native = readVisiblePriceRange(chart, series, getPaneHeight());
      const current = isPriceRangePlausible(native, bars)
        ? native
        : computeVisibleBarsPriceRange(bars, chart.timeScale().getVisibleLogicalRange());
      ps.setAutoScale(false);
      if (current) ps.setVisibleRange(current);
      const snap = captureChartViewport(chart, series, getPaneHeight(), true, fCount);
      if (snap) saveChartViewport(symbol, timeframe, snap);
    }
    requestAnimationFrame(() => primitive?.requestRedraw());
  }, [chart, series, primitive, panMode, symbol, timeframe, hasBars]);

  // One-click Fit / Reset View (re-centers latest candles while preserving active Fixed/Free mode)
  useEffect(() => {
    if (resetSeq === prevResetRef.current) return;
    prevResetRef.current = resetSeq;
    if (!chart || !series || !hasBars) return;

    const ps = chart.priceScale('right');
    const ts = chart.timeScale();
    const fCount = futureBarCount(timeframe);
    ps.setAutoScale(true);
    clearSavedPriceRange(symbol, timeframe);

    const finalizeReset = () => {
      try {
        const bars = getMarketDataset(symbol, timeframe).bars;
        if (modeRef.current === 'free') {
          const native = readVisiblePriceRange(chart, series, getPaneHeight());
          const fitted = isPriceRangePlausible(native, bars)
            ? native
            : computeVisibleBarsPriceRange(bars, ts.getVisibleLogicalRange());
          ps.setAutoScale(false);
          if (fitted) ps.setVisibleRange(fitted);
        }
        const snap = captureChartViewport(chart, series, getPaneHeight(), modeRef.current === 'free', fCount);
        if (snap) {
          if (snap.priceRange && !isPriceRangePlausible(snap.priceRange, bars)) snap.priceRange = null;
          saveChartViewport(symbol, timeframe, snap);
        }
        primitive?.requestRedraw();
      } catch {
        // Disposed chart
      }
    };

    const bars = getEffectiveChartBars(symbol, timeframe, getMarketDataset(symbol, timeframe).bars);
    const curLr = ts.getVisibleLogicalRange();
    if (glideToLogicalRange && curLr && bars.length > 0) {
      const span = Math.max(12, curLr.to - curLr.from);
      const targetTo = bars.length - 1 + DEFAULT_RIGHT_GAP_BARS;
      glideToLogicalRange({ from: targetTo - span, to: targetTo }, { durationMs: 260, onComplete: finalizeReset });
    } else {
      ts.scrollToPosition(DEFAULT_RIGHT_GAP_BARS - fCount, false);
      requestAnimationFrame(finalizeReset);
    }
  }, [chart, series, primitive, symbol, timeframe, hasBars, resetSeq, glideToLogicalRange]);

  // Jump chart viewport smoothly when clicking a trade in Strategy Tester
  const jumpTarget = useBacktestStore((s) => s.jumpTarget);
  useEffect(() => {
    if (!jumpTarget || !chart || !hasBars) return;
    const bars = getEffectiveChartBars(symbol, timeframe, getMarketDataset(symbol, timeframe).bars);
    if (bars.length === 0) return;
    let idx = bars.findIndex((b) => b.time >= jumpTarget.time);
    if (idx < 0) idx = bars.length - 1;
    try {
      const target = { from: Math.max(-5, idx - 35), to: idx + 35 };
      if (glideToLogicalRange) {
        glideToLogicalRange(target, { durationMs: 280 });
      } else {
        chart.timeScale().setVisibleLogicalRange(target);
        requestAnimationFrame(() => primitive?.requestRedraw());
      }
    } catch {
      // Disposed chart
    }
  }, [jumpTarget, chart, primitive, symbol, timeframe, hasBars, glideToLogicalRange]);
}
