import { useEffect, useRef, useState } from 'react';
import { getMarketDataset } from '@/hooks/use-market-stream';
import { hitTestDrawing, snapPriceToOhlc } from '@/lib/drawings/drawing-geometry-utils';
import { timeframeSeconds } from '@/lib/market/market-series-utils';
import { useDrawingPrefsStore } from '@/stores/drawing-prefs-state';
import { useDrawingStore } from '@/stores/drawing-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { computeDrawingMovePatch, createDraftItem, cursorForHandle, hitOpenPositionLine, hitPositionEntryLine, isFreehandTool, isSingleClickTool } from './drawing-drag-utils';
import { usePositionBarStore } from './position-bar-state';
import { nearestBarAtX, pointToScreen, projectDrawing, screenToPoint } from './primitives/chart-coord-utils';
import type { IChartApi, ISeriesApi } from 'lightweight-charts';
import type { ChartPoint, DrawingItem, DrawingKind, HandleId } from '@/lib/drawings/drawing.types';
import type { SymbolSpec } from '@/lib/market/market.types';
import type { ActiveSlTpDrag } from './drawing-drag-utils';
import type { VexelDrawingsPrimitive } from './primitives/drawings-primitive';

interface Params {
  containerRef: React.RefObject<HTMLDivElement | null>; chart: IChartApi | null;
  series: ISeriesApi<'Candlestick'> | null; primitive: VexelDrawingsPrimitive | null; spec: SymbolSpec;
}

type DragSession =
  | { type: 'drawing'; id: string; handle: HandleId; origin: ChartPoint; snapshot: DrawingItem }
  | { type: 'create'; draft: DrawingItem; downX: number; downY: number; clickMode: boolean }
  | { type: 'position'; drag: ActiveSlTpDrag };

function maybeResetTool(kind: DrawingKind): void {
  if (isFreehandTool(kind)) return;
  if (!useDrawingPrefsStore.getState().stayInDrawingMode || kind === 'measure') useWorkspaceStore.getState().setActiveTool('crosshair');
}

export function useDrawingInteractions({ containerRef, chart, series, primitive, spec }: Params) {
  const [cursorStyle, setCursorStyle] = useState('crosshair');
  const [slTpDrag, setSlTpDrag] = useState<ActiveSlTpDrag | null>(null);
  const sessionRef = useRef<DragSession | null>(null);
  const rightClickCancelledRef = useRef(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !chart || !series || !primitive) return;

    const lockChart = (locked: boolean) => { try { chart.applyOptions({ handleScroll: !locked, handleScale: !locked }); } catch { /* disposed */ } };
    const getCoordCtx = () => {
      const ws = useWorkspaceStore.getState();
      return { chart, series, bars: getMarketDataset(ws.symbol, ws.timeframe).bars, stepSec: timeframeSeconds(ws.timeframe) };
    };
    const localXY = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      const axisW = Math.max(52, chart.priceScale('right').width());
      const paneH = chart.panes()[0]?.getHeight() ?? Math.max(0, r.height - 26);
      return { x: e.clientX - r.left, y: e.clientY - r.top, width: Math.max(0, r.width - axisW), height: paneH };
    };
    const cancelActiveDraft = () => {
      if (sessionRef.current?.type !== 'create') return;
      sessionRef.current = null;
      primitive.updateState({ draft: null, snapHint: null });
      lockChart(false);
    };

    const resolvePoint = (x: number, y: number, shiftKey: boolean, disableSnap = false): ChartPoint | null => {
      const ctx = getCoordCtx();
      const raw = screenToPoint(ctx, x, y);
      if (!raw) return null;
      if (!disableSnap && useWorkspaceStore.getState().magnetSnap !== shiftKey) {
        const snap = snapPriceToOhlc(raw.price, y, nearestBarAtX(ctx, x), (p) => {
          const c = series.priceToCoordinate(p);
          return c !== null ? Number(c) : null;
        });
        if (snap.snapped && snap.anchorType) {
          const sp = pointToScreen(ctx, { time: raw.time, price: snap.price });
          primitive.updateState({ snapHint: sp ? { point: sp, label: snap.anchorType } : null });
          return { time: raw.time, price: Number(snap.price.toFixed(spec.precision)) };
        }
      }
      primitive.updateState({ snapHint: null });
      return { time: raw.time, price: Number(raw.price.toFixed(spec.precision)) };
    };

    const onDown = (e: PointerEvent) => {
      if (e.button === 2) {
        const ws = useWorkspaceStore.getState();
        if (sessionRef.current?.type === 'create' || ws.activeTool !== 'crosshair') {
          rightClickCancelledRef.current = true; cancelActiveDraft(); ws.setActiveTool('crosshair');
        } else rightClickCancelledRef.current = false;
        return;
      }
      if (e.button !== 0) return;
      const { x, y, width, height } = localXY(e);
      if (x > width || y > height) return;

      const ws = useWorkspaceStore.getState();
      const ds = useDrawingStore.getState();
      const ctx = getCoordCtx();

      if (sessionRef.current?.type === 'create' && sessionRef.current.clickMode) {
        const pt = resolvePoint(x, y, e.shiftKey);
        const kind = sessionRef.current.draft.kind;
        if (pt && kind !== 'measure') ds.addDrawing({ ...sessionRef.current.draft, p2: pt });
        sessionRef.current = null;
        primitive.updateState({ draft: null, snapHint: null });
        maybeResetTool(kind);
        return;
      }

      const activeKind: DrawingKind | null = e.shiftKey && ws.activeTool === 'crosshair'
        ? 'measure' : ws.activeTool === 'crosshair' ? null : ws.activeTool;

      if (activeKind) {
        const pt = resolvePoint(x, y, e.shiftKey && ws.activeTool !== 'crosshair');
        if (!pt) return;
        const draft = createDraftItem(activeKind, ws.symbol, ws.timeframe, pt, spec, ctx.stepSec);
        if (isSingleClickTool(activeKind)) {
          ds.addDrawing(draft); primitive.updateState({ snapHint: null }); maybeResetTool(activeKind);
          return;
        }
        sessionRef.current = { type: 'create', draft, downX: x, downY: y, clickMode: false };
        primitive.updateState({ draft }); lockChart(true);
        return;
      }

      const posBar = usePositionBarStore.getState();
      const posHit = hitOpenPositionLine(ws.positions, ws.symbol, series, y, posBar);
      if (posHit) {
        sessionRef.current = { type: 'position', drag: posHit };
        setSlTpDrag(posHit); setCursorStyle('ns-resize'); lockChart(true);
        return;
      }
      const entryHit = hitPositionEntryLine(ws.positions, ws.symbol, series, y);
      if (entryHit) {
        ds.selectDrawing(null); posBar.select(entryHit.id);
        return;
      }

      if (ws.drawingsVisible) {
        for (const item of ds.drawings.filter((d) => d.symbol === ws.symbol).reverse()) {
          const hit = hitTestDrawing({ x, y }, item, projectDrawing(ctx, item, width, height));
          if (!hit) continue;
          posBar.clear(); ds.selectDrawing(item.id);
          if (!ws.drawingsLocked && !item.locked) {
            const origin = screenToPoint(ctx, x, y);
            if (origin) {
              ds.snapshotForUndo();
              sessionRef.current = { type: 'drawing', id: item.id, handle: hit.handle, origin, snapshot: item };
              setCursorStyle(cursorForHandle(hit.handle, true)); lockChart(true);
            }
          }
          return;
        }
      }
      ds.selectDrawing(null); posBar.clear();
    };

    const onMove = (e: PointerEvent) => {
      const { x, y, width, height } = localXY(e);
      const sess = sessionRef.current;

      if (sess?.type === 'position') {
        const raw = series.coordinateToPrice(y);
        if (raw === null) return;
        const nextPrice = Number(Number(raw).toFixed(spec.precision));
        sess.drag = { ...sess.drag, price: nextPrice, y };
        setSlTpDrag(sess.drag);
        if (sess.drag.isDraft) usePositionBarStore.getState().setDraftField(sess.drag.field, nextPrice);
        else useWorkspaceStore.getState().previewPositionProtection(sess.drag.positionId, sess.drag.field, nextPrice);
        return;
      }
      if (sess?.type === 'create') {
        const pt = resolvePoint(x, y, e.shiftKey);
        if (!pt) return;
        sess.draft = isFreehandTool(sess.draft.kind)
          ? { ...sess.draft, path: [...(sess.draft.path ?? []), pt] }
          : { ...sess.draft, p2: pt };
        primitive.updateState({ draft: sess.draft });
        return;
      }
      if (sess?.type === 'drawing') {
        const pt = resolvePoint(x, y, e.shiftKey, sess.handle === 'left' || sess.handle === 'right');
        if (!pt) return;
        const patch = computeDrawingMovePatch(sess.snapshot, sess.handle, sess.origin, pt, spec.precision);
        useDrawingStore.getState().updateDrawing(sess.snapshot.id, patch);
        return;
      }

      const ws = useWorkspaceStore.getState();
      if (ws.activeTool !== 'crosshair') {
        if (x <= width && y <= height) resolvePoint(x, y, e.shiftKey);
        else primitive.updateState({ snapHint: null });
        setCursorStyle(x > width && y <= height ? 'ns-resize' : 'crosshair');
        return;
      }
      const posBarHover = usePositionBarStore.getState();
      if (x <= width && y <= height && hitOpenPositionLine(ws.positions, ws.symbol, series, y, posBarHover)) {
        setCursorStyle('ns-resize'); primitive.updateState({ hoveredId: null, snapHint: null }); return;
      }
      if (x <= width && y <= height && hitPositionEntryLine(ws.positions, ws.symbol, series, y)) {
        setCursorStyle('pointer'); primitive.updateState({ hoveredId: null, snapHint: null }); return;
      }
      if (x <= width && y <= height && ws.drawingsVisible) {
        const ctx = getCoordCtx();
        const items = useDrawingStore.getState().drawings.filter((d) => d.symbol === ws.symbol).reverse();
        let hit: ReturnType<typeof hitTestDrawing> = null;
        let locked = false;
        for (const d of items) {
          hit = hitTestDrawing({ x, y }, d, projectDrawing(ctx, d, width, height));
          if (hit) { locked = ws.drawingsLocked || d.locked; break; }
        }
        primitive.updateState({ hoveredId: hit?.drawingId ?? null, snapHint: null });
        setCursorStyle(hit ? (locked ? 'pointer' : cursorForHandle(hit.handle, false)) : 'crosshair');
      } else {
        primitive.updateState({ hoveredId: null, snapHint: null });
        setCursorStyle(x > width && y <= height ? 'ns-resize' : 'crosshair');
      }
    };

    const onUp = (e: PointerEvent) => {
      const sess = sessionRef.current;
      if (!sess) return;
      const { x, y } = localXY(e);
      if (sess.type === 'position') {
        if (!sess.drag.isDraft) useWorkspaceStore.getState().commitPositionProtection(sess.drag.positionId, sess.drag.field, sess.drag.price);
        setSlTpDrag(null); setCursorStyle('crosshair');
      } else if (sess.type === 'create') {
        if (Math.hypot(x - sess.downX, y - sess.downY) < 6 && !isFreehandTool(sess.draft.kind) && !sess.clickMode) { sess.clickMode = true; lockChart(false); return; }
        const kind = sess.draft.kind;
        if (kind !== 'measure') useDrawingStore.getState().addDrawing(sess.draft);
        primitive.updateState({ draft: null, snapHint: null }); maybeResetTool(kind);
      } else { primitive.updateState({ snapHint: null }); setCursorStyle('crosshair'); }
      sessionRef.current = null; lockChart(false);
    };

    const onContext = (e: MouseEvent) => { if (useWorkspaceStore.getState().activeTool !== 'crosshair' || sessionRef.current?.type === 'create') e.preventDefault(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { cancelActiveDraft(); usePositionBarStore.getState().clear(); } };
    el.addEventListener('pointerdown', onDown); el.addEventListener('contextmenu', onContext);
    window.addEventListener('pointermove', onMove); window.addEventListener('pointerup', onUp); window.addEventListener('keydown', onKey);
    return () => {
      el.removeEventListener('pointerdown', onDown); el.removeEventListener('contextmenu', onContext);
      window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); window.removeEventListener('keydown', onKey);
      lockChart(false);
    };
  }, [containerRef, chart, series, primitive, spec]);

  const consumeRightClickCancel = () => { const c = rightClickCancelledRef.current; rightClickCancelledRef.current = false; return c; };
  return { cursorStyle, slTpDrag, consumeRightClickCancel };
}
