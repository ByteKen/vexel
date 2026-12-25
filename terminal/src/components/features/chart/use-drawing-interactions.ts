import { useEffect, useRef, useState } from 'react';
import { getMarketDataset } from '@/hooks/use-market-stream';
import { hitTestDrawing, snapPriceToOhlc } from '@/lib/drawings/drawing-geometry-utils';
import { isDrawingVisibleOnTimeframe } from '@/lib/drawings/fib-presets';
import { isMultiPointTool, isPolyClickTool } from '@/lib/drawings/shape-geometry-utils';
import { isInlineTextKind } from '@/lib/drawings/text-geometry-utils';
import { timeframeSeconds } from '@/lib/market/market-series-utils';
import { isSecondaryClick } from '@/lib/platform';
import { useAgentStore } from '@/stores/agent-state';
import { useDrawingPrefsStore } from '@/stores/drawing-prefs-state';
import { useDrawingStore } from '@/stores/drawing-state';
import { useFibTemplatesStore } from '@/stores/fib-templates-state';
import { useReplayStore } from '@/stores/replay-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { computeDrawingMovePatch, createDraftItem, cursorForHandle, isFreehandTool, isSingleClickTool } from './drawing-drag-utils';
import { advanceMultiPointDraft, finalizeCreatedDrawing, finalizePolyDraft, updateDraftWithPoint } from './multi-point-draft-utils';
import { resolvePositionPointerHit, shouldPositionHitPreemptDrawing, usePositionBarStore } from './position-bar-state';
import { nearestBarAtX, pointToScreen, projectDrawing, screenToPoint, shiftTimeByLogicalDelta } from './primitives/chart-coord-utils';
import { resolveDrawingRevealProgress } from './primitives/drawing-reveal-utils';
import type { IChartApi, ISeriesApi } from 'lightweight-charts';
import type { ChartPoint, DrawingItem, DrawingKind, HandleId } from '@/lib/drawings/drawing.types';
import type { SymbolSpec } from '@/lib/market/market.types';
import type { ActiveSlTpDrag } from './drawing-drag-utils';
import type { TaviDrawingsPrimitive } from './primitives/drawings-primitive';

interface Params {
  containerRef: React.RefObject<HTMLDivElement | null>; chart: IChartApi | null;
  series: ISeriesApi<'Candlestick'> | null; primitive: TaviDrawingsPrimitive | null; spec: SymbolSpec;
}

type DragSession =
  | { type: 'drawing'; id: string; handle: HandleId; origin: ChartPoint; originLogical: number | null; snapshot: DrawingItem }
  | { type: 'create'; draft: DrawingItem; downX: number; downY: number; clickMode: boolean }
  | { type: 'position'; drag: ActiveSlTpDrag };

function maybeResetTool(kind: DrawingKind): void {
  if (!isFreehandTool(kind) && (!useDrawingPrefsStore.getState().stayInDrawingMode || kind === 'measure')) useWorkspaceStore.getState().setActiveTool('crosshair');
}

export function useDrawingInteractions({ containerRef, chart, series, primitive, spec }: Params) {
  const [slTpDrag, setSlTpDrag] = useState<ActiveSlTpDrag | null>(null);
  const sessionRef = useRef<DragSession | null>(null);
  const rightClickCancelledRef = useRef(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !chart || !series || !primitive) return;
    const setCursorStyle = (next: string) => { if (el.style.cursor !== next) el.style.cursor = next; };
    const lockChart = (locked: boolean) => { try { chart.applyOptions({ handleScroll: !locked, handleScale: !locked }); } catch { /* disposed */ } };
    setCursorStyle('crosshair');
    const getLivePositions = () => { const rp = useReplayStore.getState(); return rp.status === 'active' ? rp.paper.positions : useWorkspaceStore.getState().positions; };
    const getCoordCtx = () => { const ws = useWorkspaceStore.getState(); return { chart, series, bars: getMarketDataset(ws.symbol, ws.timeframe).bars, stepSec: timeframeSeconds(ws.timeframe) }; };
    const localXY = (e: { clientX: number; clientY: number }) => {
      const r = el.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top, width: Math.max(0, r.width - Math.max(52, chart.priceScale('right').width())), height: chart.panes()[0]?.getHeight() ?? Math.max(0, r.height - 26) };
    };
    const clearDraft = () => { sessionRef.current = null; primitive.updateState({ draft: null, snapHint: null }); lockChart(false); };
    const cancelActiveDraft = () => { if (sessionRef.current?.type === 'create') clearDraft(); };
    const findTopHit = (ctx: ReturnType<typeof getCoordCtx>, x: number, y: number, w: number, h: number, sym: string) => {
      const items = useDrawingStore.getState().drawings; const tf = useWorkspaceStore.getState().timeframe;
      const rev = useAgentStore.getState().planReveal;
      const elapsed = rev ? Math.max(0, performance.now() - rev.startedAtMs) : Infinity;
      for (let i = items.length - 1; i >= 0; i--) {
        const item = items[i];
        if (item.symbol !== sym || item.hidden || !isDrawingVisibleOnTimeframe(item, tf)) continue;
        if (resolveDrawingRevealProgress(rev, item.id, elapsed) <= 0.005) continue;
        const hit = hitTestDrawing({ x, y }, item, projectDrawing(ctx, item, w, h));
        if (hit) return { item, hit };
      }
      return null;
    };
    const resolvePoint = (x: number, y: number, shiftKey: boolean, disableSnap = false): ChartPoint | null => {
      const ctx = getCoordCtx();
      const raw = screenToPoint(ctx, x, y);
      if (!raw) return null;
      if (!disableSnap && useWorkspaceStore.getState().magnetSnap !== shiftKey) {
        const priceToY = (p: number) => { const c = series.priceToCoordinate(p); return c !== null ? Number(c) : null; };
        const snap = snapPriceToOhlc(raw.price, y, nearestBarAtX(ctx, x), priceToY);
        if (snap.snapped && snap.anchorType) {
          const sp = pointToScreen(ctx, { time: raw.time, price: snap.price });
          primitive.updateState({ snapHint: sp ? { point: sp, label: snap.anchorType } : null });
          return { time: raw.time, price: Number(snap.price.toFixed(spec.precision)) };
        }
      }
      primitive.updateState({ snapHint: null });
      return { time: raw.time, price: Number(raw.price.toFixed(spec.precision)) };
    };
    const finishPolySession = () => {
      const sess = sessionRef.current;
      if (sess?.type !== 'create' || !isPolyClickTool(sess.draft.kind)) return false;
      const done = finalizePolyDraft(sess.draft);
      if (done) useDrawingStore.getState().addDrawing(done);
      clearDraft(); maybeResetTool(sess.draft.kind);
      return true;
    };

    const onDown = (e: PointerEvent) => {
      if (isSecondaryClick(e)) {
        const ws = useWorkspaceStore.getState();
        if (finishPolySession()) { rightClickCancelledRef.current = true; return; }
        if (sessionRef.current?.type === 'create' || ws.activeTool !== 'crosshair') {
          rightClickCancelledRef.current = true; cancelActiveDraft(); ws.setActiveTool('crosshair');
        } else rightClickCancelledRef.current = false;
        return;
      }
      if (e.button !== 0) return;
      const { x, y, width, height } = localXY(e);
      if (x > width || y > height) return;
      const ws = useWorkspaceStore.getState(); const ds = useDrawingStore.getState(); const ctx = getCoordCtx();

      if (sessionRef.current?.type === 'create' && sessionRef.current.clickMode) {
        useAgentStore.getState().finishReveal();
        const draft = sessionRef.current.draft;
        if (e.detail >= 2 && isPolyClickTool(draft.kind)) { finishPolySession(); return; }
        const pt = resolvePoint(x, y, e.shiftKey);
        if (pt && isMultiPointTool(draft.kind)) {
          const step = advanceMultiPointDraft(draft, pt, { x, y }, pointToScreen(ctx, draft.p1));
          if (!step.done) { sessionRef.current.draft = step.draft; primitive.updateState({ draft: step.draft }); return; }
          ds.addDrawing(step.item);
        } else if (pt && draft.kind !== 'measure') { const done = finalizeCreatedDrawing({ ...draft, p2: pt }, ctx.bars, ctx.stepSec); if (done) { ds.addDrawing(done); if (done.kind === 'callout') ds.startEditingText(done.id); } }
        clearDraft(); maybeResetTool(draft.kind);
        return;
      }

      const activeKind: DrawingKind | null = e.shiftKey && ws.activeTool === 'crosshair' ? 'measure' : ws.activeTool === 'crosshair' ? null : ws.activeTool;

      if (activeKind) {
        useAgentStore.getState().finishReveal();
        const pt = resolvePoint(x, y, e.shiftKey && ws.activeTool !== 'crosshair');
        if (!pt) return;
        const pRange = chart.priceScale('right').getVisibleRange(); const lRange = chart.timeScale().getVisibleLogicalRange();
        const draft = createDraftItem(activeKind, ws.symbol, ws.timeframe, pt, spec, ctx.stepSec, { priceSpan: pRange ? Math.abs(pRange.to - pRange.from) : undefined, visibleBars: lRange ? Math.abs(lRange.to - lRange.from) : undefined });
        if (isSingleClickTool(activeKind)) { ds.addDrawing(draft); if (activeKind === 'text') ds.startEditingText(draft.id); primitive.updateState({ snapHint: null }); maybeResetTool(activeKind); return; }
        const clickMode = isMultiPointTool(activeKind);
        sessionRef.current = { type: 'create', draft, downX: x, downY: y, clickMode };
        primitive.updateState({ draft }); if (!clickMode) lockChart(true);
        return;
      }

      const posBar = usePositionBarStore.getState(); const badgeHit = primitive.hitTestPositionBadge(x, y);
      const posHit = resolvePositionPointerHit(getLivePositions(), ws.symbol, series, y, badgeHit, posBar);
      const found = ws.drawingsVisible ? findTopHit(ctx, x, y, width, height, ws.symbol) : null;
      if (posHit && shouldPositionHitPreemptDrawing(badgeHit, posHit, found?.hit ?? null, ds.selectedId)) {
        if (posHit.kind === 'drag') { sessionRef.current = { type: 'position', drag: posHit.drag }; setSlTpDrag(posHit.drag); setCursorStyle('ns-resize'); lockChart(true); return; }
        ds.selectDrawing(null); posBar.select(posHit.positionId); return;
      }
      if (found) {
        useAgentStore.getState().finishReveal(); posBar.clear(); ds.selectDrawing(found.item.id);
        if (!ws.drawingsLocked && !found.item.locked) {
          const origin = screenToPoint(ctx, x, y);
          if (origin) {
            const rawLog = chart.timeScale().coordinateToLogical(x); ds.snapshotForUndo();
            sessionRef.current = { type: 'drawing', id: found.item.id, handle: found.hit.handle, origin, originLogical: rawLog !== null ? Number(rawLog) : null, snapshot: found.item };
            setCursorStyle(cursorForHandle(found.hit.handle, true, found.item.kind)); lockChart(true);
          }
        }
        return;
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
        if (pt) { sess.draft = updateDraftWithPoint(sess.draft, pt); primitive.updateState({ draft: sess.draft }); }
        return;
      }
      if (sess?.type === 'drawing') {
        const emojiResize = sess.snapshot.kind === 'emoji' && sess.handle !== 'body';
        const pt = emojiResize ? sess.origin : resolvePoint(x, y, e.shiftKey, sess.handle === 'left' || sess.handle === 'right');
        if (pt) {
          const ctx = getCoordCtx(); const curLog = chart.timeScale().coordinateToLogical(x);
          const shiftT = sess.originLogical !== null && curLog !== null ? (t: number) => shiftTimeByLogicalDelta(ctx.bars, ctx.stepSec, t, Number(curLog) - sess.originLogical!) : undefined;
          useDrawingStore.getState().updateDrawing(sess.snapshot.id, computeDrawingMovePatch(sess.snapshot, sess.handle, sess.origin, pt, spec.precision, emojiResize ? { center: pointToScreen(ctx, sess.snapshot.p1), cursor: { x, y }, snapDeg: e.shiftKey ? 15 : 0 } : undefined, shiftT));
        }
        return;
      }

      const inPane = x >= 0 && y >= 0 && x <= width && y <= height;
      const onAxis = x > width && y >= 0 && y <= height;
      const ws = useWorkspaceStore.getState(); const posBar = usePositionBarStore.getState();
      if (ws.activeTool !== 'crosshair') { posBar.setHovered(null); if (inPane) resolvePoint(x, y, e.shiftKey); else primitive.updateState({ snapHint: null }); setCursorStyle(onAxis ? 'ns-resize' : 'crosshair'); return; }
      const hoverBadge = inPane ? primitive.hitTestPositionBadge(x, y) : null;
      const posHover = inPane ? resolvePositionPointerHit(getLivePositions(), ws.symbol, series, y, hoverBadge, posBar) : null;
      const found = inPane && ws.drawingsVisible ? findTopHit(getCoordCtx(), x, y, width, height, ws.symbol) : null;
      if (posHover && shouldPositionHitPreemptDrawing(hoverBadge, posHover, found?.hit ?? null, useDrawingStore.getState().selectedId)) {
        posBar.setHovered(posHover.kind === 'drag' ? posHover.drag.positionId : posHover.positionId); setCursorStyle(posHover.kind === 'drag' ? 'ns-resize' : 'pointer'); primitive.updateState({ hoveredId: null, snapHint: null }); return;
      }
      posBar.setHovered(null);
      if (found) {
        primitive.updateState({ hoveredId: found.hit.drawingId, snapHint: null });
        setCursorStyle(ws.drawingsLocked || found.item.locked ? 'default' : cursorForHandle(found.hit.handle, false, found.item.kind));
      } else { primitive.updateState({ hoveredId: null, snapHint: null }); setCursorStyle(onAxis ? 'ns-resize' : 'crosshair'); }
    };

    const onUp = (e: PointerEvent) => {
      const sess = sessionRef.current;
      if (!sess) return;
      const { x, y } = localXY(e);
      if (sess.type === 'position') { if (!sess.drag.isDraft) useWorkspaceStore.getState().commitPositionProtection(sess.drag.positionId, sess.drag.field, sess.drag.price); setSlTpDrag(null); setCursorStyle('crosshair'); }
      else if (sess.type === 'create') {
        if (sess.clickMode) return;
        if (Math.hypot(x - sess.downX, y - sess.downY) < 6 && !isFreehandTool(sess.draft.kind)) { sess.clickMode = true; lockChart(false); return; }
        const kind = sess.draft.kind;
        if (kind !== 'measure') { const c = getCoordCtx(); const done = finalizeCreatedDrawing(sess.draft, c.bars, c.stepSec); if (done) { const ds = useDrawingStore.getState(); ds.addDrawing(done); if (done.kind === 'callout') ds.startEditingText(done.id); } }
        primitive.updateState({ draft: null, snapHint: null }); maybeResetTool(kind);
      } else { primitive.updateState({ snapHint: null }); setCursorStyle('crosshair'); }
      sessionRef.current = null; lockChart(false);
    };

    const onDblClick = (e: MouseEvent) => {
      if (finishPolySession()) return;
      const ws = useWorkspaceStore.getState();
      if (ws.activeTool !== 'crosshair' || !ws.drawingsVisible) return;
      const { x, y, width, height } = localXY(e);
      const found = findTopHit(getCoordCtx(), x, y, width, height, ws.symbol);
      if (!found) return;
      if (isInlineTextKind(found.item.kind) && !ws.drawingsLocked && !found.item.locked) useDrawingStore.getState().startEditingText(found.item.id);
      else useFibTemplatesStore.getState().openSettings(found.item.id);
    };
    const onContext = (e: MouseEvent) => { if (useWorkspaceStore.getState().activeTool !== 'crosshair' || sessionRef.current?.type === 'create') e.preventDefault(); };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && finishPolySession()) e.preventDefault();
      else if (e.key === 'Escape') { if (!finishPolySession()) cancelActiveDraft(); usePositionBarStore.getState().clear(); }
    };
    const onLeave = () => { if (!sessionRef.current) { usePositionBarStore.getState().setHovered(null); primitive.updateState({ hoveredId: null, snapHint: null }); setCursorStyle('crosshair'); } };
    const unsubTool = useWorkspaceStore.subscribe((s, p) => { if (s.activeTool !== p.activeTool && s.activeTool !== 'crosshair') { primitive.updateState({ hoveredId: null }); setCursorStyle('crosshair'); } });
    el.addEventListener('pointerdown', onDown); el.addEventListener('pointerleave', onLeave); el.addEventListener('dblclick', onDblClick); el.addEventListener('contextmenu', onContext);
    window.addEventListener('pointermove', onMove); window.addEventListener('pointerup', onUp); window.addEventListener('keydown', onKey);
    return () => { unsubTool(); lockChart(false); el.removeEventListener('pointerdown', onDown); el.removeEventListener('pointerleave', onLeave); el.removeEventListener('dblclick', onDblClick); el.removeEventListener('contextmenu', onContext); window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); window.removeEventListener('keydown', onKey); };
  }, [containerRef, chart, series, primitive, spec]);
  const consumeRightClickCancel = () => { const c = rightClickCancelledRef.current; rightClickCancelledRef.current = false; return c; };
  return { slTpDrag, consumeRightClickCancel };
}
