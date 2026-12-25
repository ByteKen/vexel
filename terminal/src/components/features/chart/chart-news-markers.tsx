import { useEffect, useMemo, useRef, useState } from 'react';
import { Zap } from 'lucide-react';
import { KNOWN_FLAG_CODES } from '@/components/shared/currency-flag-svgs';
import { CurrencyFlagBadge } from '@/components/shared/symbol-icon';
import { getMarketDataset, subscribeMarketDataset } from '@/hooks/use-market-stream';
import { getBrokerOffsetSec, subscribeBrokerOffset } from '@/lib/market/chart-time-utils';
import { timeframeSeconds } from '@/lib/market/market-series-utils';
import { cn } from '@/lib/utils';
import { useEconomicCalendarStore } from '@/stores/economic-calendar-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { ChartNewsPopover } from './chart-news-popover';
import { clusterVisibleNews, filterRelevantChartNews } from './chart-news-utils';
import { timeToX } from './primitives/chart-coord-utils';
import type { IChartApi, ISeriesApi } from 'lightweight-charts';
import type { SymbolCode, Timeframe } from '@/lib/market/market.types';
import type { ChartNewsCluster } from './chart-news-utils';

interface ChartNewsMarkersProps {
  containerRef: React.RefObject<HTMLDivElement | null>;
  chart: IChartApi | null;
  series: ISeriesApi<'Candlestick'> | null;
  symbol: SymbolCode;
  timeframe: Timeframe;
  hasBars: boolean;
}

export function ChartNewsMarkers({
  containerRef, chart, series, symbol, timeframe, hasBars,
}: ChartNewsMarkersProps) {
  const showOnChart = useEconomicCalendarStore((s) => s.showOnChart);
  const pinImpact = useEconomicCalendarStore((s) => s.pinImpact);
  const thisEvents = useEconomicCalendarStore((s) => s.weeks.this.events);
  const nextEvents = useEconomicCalendarStore((s) => s.weeks.next.events);
  const ensureWeek = useEconomicCalendarStore((s) => s.ensureWeek);
  const setNewsModalOpen = useWorkspaceStore((s) => s.setNewsModalOpen);

  const [brokerOffset, setBrokerOffset] = useState<number | null>(() => getBrokerOffsetSec());
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [layout, setLayout] = useState<{ plotWidth: number; clusters: ChartNewsCluster[] }>({
    plotWidth: 0,
    clusters: [],
  });
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [pinnedId, setPinnedId] = useState<string | null>(null);
  const hoverCloseTimer = useRef<number | null>(null);

  useEffect(() => {
    if (showOnChart) void ensureWeek('this', false);
  }, [showOnChart, ensureWeek]);

  useEffect(() => subscribeBrokerOffset(() => setBrokerOffset(getBrokerOffsetSec())), []);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => {
      window.clearInterval(id);
      if (hoverCloseTimer.current !== null) window.clearTimeout(hoverCloseTimer.current);
    };
  }, []);

  const stepSec = timeframeSeconds(timeframe);
  const relevantItems = useMemo(() => {
    if (!showOnChart) return [];
    const combined = nextEvents.length > 0 ? [...thisEvents, ...nextEvents] : thisEvents;
    return filterRelevantChartNews(combined, symbol, brokerOffset, stepSec, pinImpact);
  }, [showOnChart, thisEvents, nextEvents, symbol, brokerOffset, stepSec, pinImpact]);

  useEffect(() => {
    setPinnedId(null);
    setHoveredId(null);
  }, [symbol, timeframe]);

  useEffect(() => {
    const el = containerRef.current;
    if (!showOnChart || !el || !chart || !series || !hasBars || relevantItems.length === 0) {
      setLayout({ plotWidth: 0, clusters: [] });
      return;
    }

    let rafId: number | null = null;
    const recompute = () => {
      rafId = null;
      try {
        const bars = getMarketDataset(symbol, timeframe).bars;
        if (bars.length === 0) { setLayout({ plotWidth: 0, clusters: [] }); return; }
        const axisW = Math.max(52, chart.priceScale('right').width());
        const plotWidth = Math.max(0, el.clientWidth - axisW);
        const ctx = { chart, series, bars, stepSec };
        const clusters = clusterVisibleNews(relevantItems, (slot) => timeToX(ctx, slot), plotWidth, Date.now(), 18);
        setLayout({ plotWidth, clusters });
      } catch {
        // Chart instance disposed during precision switch
      }
    };
    const schedule = () => {
      if (rafId === null) rafId = requestAnimationFrame(recompute);
    };

    recompute();
    const ts = chart.timeScale();
    ts.subscribeVisibleLogicalRangeChange(schedule);
    const unsubDs = subscribeMarketDataset(symbol, timeframe, schedule);
    const ro = new ResizeObserver(schedule);
    ro.observe(el);

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      try { ts.unsubscribeVisibleLogicalRangeChange(schedule); } catch { /* disposed */ }
      unsubDs();
      ro.disconnect();
    };
  }, [showOnChart, containerRef, chart, series, hasBars, symbol, timeframe, stepSec, relevantItems, nowMs]);

  useEffect(() => {
    if (!pinnedId) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setPinnedId(null); };
    const onDocDown = () => setPinnedId(null);
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onDocDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onDocDown);
    };
  }, [pinnedId]);

  if (!showOnChart || layout.plotWidth <= 0 || layout.clusters.length === 0) return null;

  const activeId = pinnedId ?? hoveredId;
  const activeCluster = activeId ? layout.clusters.find((c) => c.id === activeId) ?? null : null;
  const cancelHoverClose = () => {
    if (hoverCloseTimer.current !== null) {
      window.clearTimeout(hoverCloseTimer.current);
      hoverCloseTimer.current = null;
    }
  };
  const scheduleHoverClose = (id: string) => {
    cancelHoverClose();
    hoverCloseTimer.current = window.setTimeout(() => {
      setHoveredId((cur) => (cur === id ? null : cur));
    }, 110);
  };

  return (
    <div
      className="pointer-events-none absolute inset-y-0 left-0 z-15 overflow-hidden"
      style={{ width: layout.plotWidth }}
    >
      {/* Subtle upcoming High-impact vertical hairlines + highlighted active marker guide line */}
      {layout.clusters.map((c) => {
        const isActive = c.id === activeId;
        const showGuide = isActive || (c.maxImpact === 'high' && !c.allPast);
        if (!showGuide) return null;
        return (
          <div
            key={`line-${c.id}`}
            aria-hidden="true"
            className={cn(
              'absolute top-0 bottom-[28px] border-l border-dashed transition-opacity duration-100',
              c.maxImpact === 'high'
                ? isActive ? 'border-[#f23645]/65' : 'border-[#f23645]/18'
                : 'border-amber-400/50',
            )}
            style={{ left: c.x }}
          />
        );
      })}

      {/* TradingView-style circular country/event badges resting directly above the bottom time axis */}
      {layout.clusters.map((c) => {
        const isActive = c.id === activeId;
        const singleCcy = c.currencies.length === 1 ? c.currencies[0] : null;
        const isHigh = c.highCount > 0;
        const impactAria = c.highCount > 0 && c.mediumCount > 0
          ? `${c.highCount} high, ${c.mediumCount} medium-impact`
          : `${c.items.length} ${isHigh ? 'high' : 'medium'}-impact`;
        return (
          <div
            key={c.id}
            className="pointer-events-auto absolute bottom-[30px] -translate-x-1/2"
            style={{ left: c.x }}
            onPointerDown={(e) => e.stopPropagation()}
            onMouseEnter={() => { cancelHoverClose(); setHoveredId(c.id); }}
            onMouseLeave={() => scheduleHoverClose(c.id)}
          >
            <button
              type="button"
              aria-label={`${impactAria} economic event${c.items.length > 1 ? 's' : ''}`}
              onClick={(e) => {
                e.stopPropagation();
                setPinnedId((cur) => (cur === c.id ? null : c.id));
              }}
              className={cn(
                'relative flex h-[21px] w-[21px] items-center justify-center rounded-full border bg-elevated/95 shadow-md transition-transform duration-100 cursor-pointer',
                isHigh
                  ? 'border-[#f23645]/85 ring-1 ring-[#f23645]/30'
                  : 'border-amber-400/80 ring-1 ring-amber-400/25',
                c.allPast && !isActive && 'opacity-60 hover:opacity-100',
                isActive && 'scale-110 opacity-100',
              )}
            >
              {singleCcy && KNOWN_FLAG_CODES.has(singleCcy) ? (
                <CurrencyFlagBadge ccy={singleCcy} px={14} />
              ) : (
                <Zap className={cn('h-2.5 w-2.5', isHigh ? 'text-bear-bright' : 'text-amber-300')} />
              )}
              {c.items.length > 1 && (
                <span
                  className={cn(
                    'absolute -top-1 -right-1 flex h-[12px] min-w-[12px] items-center justify-center rounded-full px-0.5 font-num text-[7.5px] font-bold leading-none',
                    isHigh ? 'bg-[#f23645] text-white' : 'bg-amber-400 text-black',
                  )}
                >
                  {c.items.length}
                </span>
              )}
            </button>
            <div
              aria-hidden="true"
              className={cn('mx-auto h-[4px] w-[1px]', isHigh ? 'bg-[#f23645]/80' : 'bg-amber-400/75')}
            />
          </div>
        );
      })}

      {activeCluster && (
        <ChartNewsPopover
          cluster={activeCluster}
          plotWidth={layout.plotWidth}
          nowMs={nowMs}
          onMouseEnter={cancelHoverClose}
          onMouseLeave={() => scheduleHoverClose(activeCluster.id)}
          onOpenCalendar={() => { setPinnedId(null); setNewsModalOpen(true); }}
        />
      )}
    </div>
  );
}
