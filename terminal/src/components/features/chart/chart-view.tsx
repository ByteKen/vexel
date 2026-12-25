import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import { ALL_TOOL_ITEMS } from '@/constants/drawing-tools';
import { getSymbolSpec } from '@/constants/symbols';
import { agentClient } from '@/lib/bridge/agent-client';
import { registerChartSnapshotter, renderChartPng } from '@/lib/bridge/chart-snapshot-utils';
import { isDrawingVisibleOnTimeframe } from '@/lib/drawings/fib-presets';
import { buildPositionBadgeInputs } from '@/lib/drawings/position-line-badge-utils';
import { tickBus } from '@/lib/market/tick-bus';
import { calculatePositionPnl, formatPrice, formatSignedMoney } from '@/lib/risk/risk-utils';
import { useAgentStore } from '@/stores/agent-state';
import { useBrokerSymbolsStore } from '@/stores/broker-symbols-state';
import { useChartAppearanceStore } from '@/stores/chart-appearance-state';
import { useDrawingPrefsStore } from '@/stores/drawing-prefs-state';
import { useDrawingStore } from '@/stores/drawing-state';
import { useReplayStore } from '@/stores/replay-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { ReplayControlBar } from '@/components/features/replay/replay-control-bar';
import { ReplayCutOverlay } from '@/components/features/replay/replay-cut-overlay';
import { ChartContextMenu } from './chart-context-menu';
import { ChartNewsMarkers } from './chart-news-markers';
import { ChartOhlcHeader } from './chart-ohlc-header';
import { ChartSubpaneOverlays } from './chart-subpane-overlays';
import { DrawingToolbarView } from './drawing-toolbar-view';
import { FibSettingsModal } from './fib-settings/fib-settings-modal';
import { IndicatorSettingsModal } from './indicator-settings/indicator-settings-modal';
import { InlineTextEditorOverlay } from './inline-text-editor-overlay';
import { armedToolHint } from './multi-point-draft-utils';
import { usePositionBarStore } from './position-bar-state';
import { PositionChartBarView } from './position-chart-bar-view';
import { QuickDrawBarView } from './quick-draw-bar-view';
import { RadialFavoritesMenu } from './radial-favorites-menu';
import { useChartAppearanceSync } from './use-chart-appearance-sync';
import { useChartEngine } from './use-chart-engine';
import { useChartPhysics } from './use-chart-physics';
import { useChartPriceLines } from './use-chart-price-lines';
import { useChartScripts } from './use-chart-scripts';
import { useChartSessionOverlay } from './use-chart-session-overlay';
import { useChartViewportSync } from './use-chart-viewport-sync';
import { useDrawingInteractions } from './use-drawing-interactions';
import { usePriceAxisUx } from './use-price-axis-ux';
import type { ChartContextMenuState } from './chart-context-menu';
import type { HoveredBarSnapshot } from './chart-ohlc-header';

export function ChartView() {
  const symbol = useWorkspaceStore((s) => s.symbol);
  const timeframe = useWorkspaceStore((s) => s.timeframe);
  const positions = useWorkspaceStore((s) => s.positions);
  const replayActive = useReplayStore((s) => s.status === 'active');
  const paperPositions = useReplayStore((s) => s.paper.positions);
  const activePositions = replayActive ? paperPositions : positions;
  const ghostOrders = useWorkspaceStore((s) => s.ghostOrders);
  const showEma = useWorkspaceStore((s) => s.showEma);
  const showVwap = useWorkspaceStore((s) => s.showVwap);
  const showVolume = useWorkspaceStore((s) => s.showVolume);
  const activeTool = useWorkspaceStore((s) => s.activeTool);
  const drawingsVisible = useWorkspaceStore((s) => s.drawingsVisible);
  const ghostSetupVisible = useWorkspaceStore((s) => s.ghostSetupVisible);
  const chartPanMode = useWorkspaceStore((s) => s.chartPanMode);
  const resetChartViewSeq = useWorkspaceStore((s) => s.resetChartViewSeq);
  const bridge = useWorkspaceStore((s) => s.bridge);
  const setConnectModalOpen = useWorkspaceStore((s) => s.setConnectModalOpen);

  const allDrawings = useDrawingStore((s) => s.drawings);
  const selectedId = useDrawingStore((s) => s.selectedId);
  const editingTextId = useDrawingStore((s) => s.editingTextId);
  const selectedPosId = usePositionBarStore((s) => s.selectedId);
  const hoveredPosId = usePositionBarStore((s) => s.hoveredId);
  const draftSl = usePositionBarStore((s) => s.draftSl);
  const draftTp = usePositionBarStore((s) => s.draftTp);
  useBrokerSymbolsStore((s) => s.version);
  const proposedGhost = useAgentStore((s) => s.proposedGhost);
  const planReveal = useAgentStore((s) => s.planReveal);
  const appearance = useChartAppearanceStore((s) => s.appearance);
  const stayInDrawingMode = useDrawingPrefsStore((s) => s.stayInDrawingMode);
  const selectedEmoji = useDrawingPrefsStore((s) => s.selectedEmoji);

  const wrapperRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const hoveredRef = useRef<HoveredBarSnapshot | null>(null);
  const hoverCallbackRef = useRef<(snap: HoveredBarSnapshot | null) => void>(() => {});
  const [contextMenu, setContextMenu] = useState<ChartContextMenuState | null>(null);
  const spec = getSymbolSpec(symbol);

  const symbolDrawings = useMemo(() => allDrawings.filter((d) => d.symbol === symbol && !d.hidden && isDrawingVisibleOnTimeframe(d, timeframe)), [allDrawings, symbol, timeframe]);
  const selectedDrawing = useMemo(() => symbolDrawings.find((d) => d.id === selectedId) ?? null, [symbolDrawings, selectedId]);
  const selectedPosition = useMemo(() => activePositions.find((p) => p.symbol === symbol && p.id === selectedPosId) ?? null, [activePositions, symbol, selectedPosId]);
  const symbolGhosts = useMemo(() => ghostOrders.filter((g) => g.symbol === symbol), [ghostOrders, symbol]);
  const positionOverlays = useMemo(() => buildPositionBadgeInputs(activePositions, symbol, selectedPosId, hoveredPosId, draftSl, draftTp), [activePositions, symbol, selectedPosId, hoveredPosId, draftSl, draftTp]);
  const { chart, candleSeries, primitive, hasBars } = useChartEngine({ containerRef, symbol, timeframe, precision: spec.precision, showEma, showVwap, showVolume, onHover: hoverCallbackRef });
  useEffect(() => {
    primitive?.updateState({ drawings: symbolDrawings, visible: drawingsVisible, selectedId, editingTextId, ghostOrders: symbolGhosts, positionOverlays, isReplay: replayActive, reveal: planReveal });
  }, [primitive, symbolDrawings, drawingsVisible, selectedId, editingTextId, symbolGhosts, positionOverlays, replayActive, planReveal]);
  useEffect(() => (primitive && positionOverlays.length > 0 ? tickBus.subscribe(symbol, () => primitive.requestRedraw()) : undefined), [primitive, symbol, positionOverlays.length]);

  const { slTpDrag, consumeRightClickCancel } = useDrawingInteractions({
    containerRef, chart, series: candleSeries, primitive, spec,
  });

  const handleContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (consumeRightClickCancel()) { setContextMenu(null); return; }
    const rect = wrapperRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    let price: number | null = null;
    try {
      const raw = candleSeries?.coordinateToPrice(y);
      if (raw !== null && raw !== undefined && Number.isFinite(Number(raw))) price = Number(raw);
    } catch { /* disposed */ }
    setContextMenu({ x, y, price });
  };

  useEffect(() => {
    if (!chart) return;
    const unregister = registerChartSnapshotter(() => renderChartPng(chart, symbol, timeframe));
    return () => {
      if (hasBars) {
        const snap = renderChartPng(chart, symbol, timeframe);
        if (snap) void agentClient.submitSnapshot(snap).then((m) => { if (m) useAgentStore.getState().setLatestSnapshot(m); });
      }
      unregister();
    };
  }, [chart, symbol, timeframe, hasBars]);

  useChartAppearanceSync(chart, candleSeries, timeframe);
  usePriceAxisUx({ containerRef, chart, series: candleSeries, primitive, symbol, timeframe, pipSize: spec.pipSize, precision: spec.precision });
  const { glideToLogicalRange } = useChartPhysics({ containerRef, chart, series: candleSeries, primitive, symbol, timeframe, hasBars });
  useChartViewportSync({ containerRef, chart, series: candleSeries, primitive, symbol, timeframe, hasBars, panMode: chartPanMode, resetSeq: resetChartViewSeq, glideToLogicalRange });
  useChartPriceLines({ series: candleSeries, symbol, positions: activePositions, showGhostSetup: ghostSetupVisible, proposedGhost });
  useChartSessionOverlay(candleSeries, symbol, timeframe, spec.precision);
  useChartScripts({ chart, candleSeries, symbol, timeframe, precision: spec.precision, showVolume });

  const dragPnl = slTpDrag ? calculatePositionPnl({ side: slTpDrag.side, lots: slTpDrag.lots, entry: slTpDrag.entry }, slTpDrag.price, spec) : 0;
  const dragPips = slTpDrag ? Math.abs(slTpDrag.price - slTpDrag.entry) / spec.pipSize : 0;

  const canvasBg =
    appearance.bgType === 'solid'
      ? appearance.bgTop
      : `linear-gradient(180deg, ${appearance.bgTop} 0%, ${appearance.bgBottom} 100%)`;

  return (
    <div ref={wrapperRef} style={{ background: canvasBg }} className="chart-canvas-bg relative h-full w-full overflow-hidden">
      {appearance.showWatermark && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 flex items-center justify-center">
          <span style={{ color: appearance.watermarkColor }} className="font-sans text-[58px] font-semibold tracking-[0.03em]">
            {symbol}, {timeframe.replace('m', '')}
          </span>
        </div>
      )}
      <div ref={containerRef} onContextMenu={handleContextMenu} className="relative z-10 h-full w-full" />
      <ChartNewsMarkers containerRef={containerRef} chart={chart} series={candleSeries} symbol={symbol} timeframe={timeframe} hasBars={hasBars} />

      {/* Empty / Connecting state overlay when no live MT5 bars are loaded */}
      {!hasBars && (
        <div className="pointer-events-none absolute inset-0 z-15 flex flex-col items-center justify-center gap-2.5 pt-24">
          {bridge.connected ? (
            <span className="glass-pill rounded-[4px] border border-line px-3 py-1.5 font-num text-[11px] text-ink-secondary">
              Loading {symbol} {timeframe} history from MT5…
            </span>
          ) : bridge.supervisorState === 'WAITING_HANDSHAKE' || bridge.supervisorState === 'UPDATING' ? (
            <span className="glass-pill rounded-[4px] border border-line px-3 py-1.5 font-num text-[11px] text-ink-secondary">
              {bridge.supervisorState === 'UPDATING'
                ? 'MT5 is installing LiveUpdate and restarting…'
                : 'Booting MetaTrader 5 & waiting for TaviBridge EA…'}
            </span>
          ) : (
            <div className="pointer-events-auto flex flex-col items-center gap-2 rounded-[6px] border border-line bg-elevated/92 px-4 py-3 text-center backdrop-blur-sm">
              <span className="text-[11.5px] font-medium text-ink">
                {bridge.supervisorError ?? 'MetaTrader 5 is not connected'}
              </span>
              <button
                type="button"
                onClick={() => setConnectModalOpen(true)}
                className="h-[28px] rounded-[4px] bg-white px-3 text-[11px] font-semibold text-black transition-colors hover:bg-neutral-200 cursor-pointer"
              >
                Connect MT5
              </button>
            </div>
          )}
        </div>
      )}

      {/* Top HUD Overlay Layer */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-col gap-1.5">
        <ChartOhlcHeader hoveredRef={hoveredRef} onHoverBinder={(fn) => { hoverCallbackRef.current = fn; }} />
      </div>
      <ChartSubpaneOverlays wrapperRef={wrapperRef} containerRef={containerRef} chart={chart} />

      <QuickDrawBarView boundsRef={wrapperRef} />
      <RadialFavoritesMenu boundsRef={wrapperRef} />
      <InlineTextEditorOverlay chart={chart} series={candleSeries} boundsRef={wrapperRef} />
      <ReplayCutOverlay chart={chart} />
      <ReplayControlBar />

      {/* Live SL/TP Dragging Readout Pill */}
      {slTpDrag && (
        <div
          className="pointer-events-none absolute right-[76px] z-30 -translate-y-1/2 rounded-[4px] border bg-elevated/95 px-2 py-1 font-num text-[10px] font-medium shadow-lg whitespace-nowrap"
          style={{
            top: Math.max(24, slTpDrag.y),
            borderColor: slTpDrag.field === 'tp' ? '#089981' : '#f23645',
            color: slTpDrag.field === 'tp' ? '#0fb397' : '#f5505e',
          }}
        >
          {slTpDrag.field.toUpperCase()} {formatPrice(slTpDrag.price, spec.precision)} ·{' '}
          {dragPips.toFixed(0)}p · {formatSignedMoney(dragPnl)}
        </div>
      )}

      {/* Contextual Floating Drawing / Open Position Toolbar */}
      <AnimatePresence>
        {selectedDrawing ? (
          <DrawingToolbarView drawing={selectedDrawing} spec={spec} />
        ) : selectedPosition ? (
          <PositionChartBarView position={selectedPosition} spec={spec} chart={chart} />
        ) : null}
      </AnimatePresence>

      {/* Armed Tool Hint */}
      {activeTool !== 'crosshair' && (
        <div className="pointer-events-none glass-pill absolute bottom-9 left-3 z-20 flex items-center gap-1.5 rounded-[4px] border border-line-focus px-2.5 py-1 text-[10px] text-ink">
          <span className="h-1.5 w-1.5 rounded-full bg-white" />
          <span className="font-medium">
            {activeTool === 'emoji' ? (<>Emoji <span className="font-emoji">{selectedEmoji}</span></>) : (ALL_TOOL_ITEMS[activeTool]?.label ?? activeTool)}
          </span>
          <span className="text-ink-muted">· {armedToolHint(activeTool, stayInDrawingMode)}</span>
        </div>
      )}

      <AnimatePresence>
        {contextMenu && (
          <ChartContextMenu
            menu={contextMenu}
            boundsWidth={wrapperRef.current?.clientWidth ?? 800}
            boundsHeight={wrapperRef.current?.clientHeight ?? 600}
            spec={spec}
            onClose={() => setContextMenu(null)}
          />
        )}
      </AnimatePresence>
      <FibSettingsModal />
      <IndicatorSettingsModal />
    </div>
  );
}
