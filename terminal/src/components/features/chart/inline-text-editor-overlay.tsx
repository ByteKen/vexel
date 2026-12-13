import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { getMarketDataset } from '@/hooks/use-market-stream';
import {
  TEXT_BOX_PAD_X,
  TEXT_BOX_PAD_Y,
  TEXT_FONT_FAMILY,
  buildTextCanvasFont,
  isInlineTextKind,
  resolveTextFontSize,
  resolveTextLineHeight,
} from '@/lib/drawings/text-geometry-utils';
import { timeframeSeconds } from '@/lib/market/market-series-utils';
import { cn } from '@/lib/utils';
import { useDrawingStore } from '@/stores/drawing-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { pointToScreen } from './primitives/chart-coord-utils';
import type { IChartApi, ISeriesApi } from 'lightweight-charts';
import type { DrawingItem } from '@/lib/drawings/drawing.types';

interface InlineTextEditorOverlayProps {
  chart: IChartApi | null;
  series: ISeriesApi<'Candlestick'> | null;
  boundsRef: React.RefObject<HTMLDivElement | null>;
}

let measureCanvasCtx: CanvasRenderingContext2D | null = null;

function measureLinePx(line: string, font: string): number {
  if (typeof document === 'undefined') return line.length * 8;
  if (!measureCanvasCtx) {
    measureCanvasCtx = document.createElement('canvas').getContext('2d');
  }
  if (!measureCanvasCtx) return line.length * 8;
  measureCanvasCtx.font = font;
  return measureCanvasCtx.measureText(line).width;
}

export function InlineTextEditorOverlay({
  chart,
  series,
  boundsRef,
}: InlineTextEditorOverlayProps) {
  const symbol = useWorkspaceStore((s) => s.symbol);
  const timeframe = useWorkspaceStore((s) => s.timeframe);
  const drawings = useDrawingStore((s) => s.drawings);
  const editingTextId = useDrawingStore((s) => s.editingTextId);
  const updateDrawing = useDrawingStore((s) => s.updateDrawing);
  const deleteDrawing = useDrawingStore((s) => s.deleteDrawing);
  const snapshotForUndo = useDrawingStore((s) => s.snapshotForUndo);
  const startEditingText = useDrawingStore((s) => s.startEditingText);

  const drawing: DrawingItem | null = useMemo(
    () => drawings.find((d) => d.id === editingTextId && d.symbol === symbol && isInlineTextKind(d.kind)) ?? null,
    [drawings, editingTextId, symbol],
  );

  const [draft, setDraft] = useState('');
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const draftRef = useRef('');
  const undoCapturedRef = useRef(false);
  const activeIdRef = useRef<string | null>(null);

  const computeAnchorPos = useCallback(() => {
    if (!drawing || !chart || !series) return null;
    const bars = getMarketDataset(symbol, timeframe).bars;
    const stepSec = timeframeSeconds(timeframe);
    const anchor = drawing.kind === 'callout' && drawing.p2 ? drawing.p2 : drawing.p1;
    return pointToScreen({ chart, series, bars, stepSec }, anchor);
  }, [drawing, chart, series, symbol, timeframe]);

  useEffect(() => {
    if (!drawing) {
      activeIdRef.current = null;
      return;
    }
    if (activeIdRef.current !== drawing.id) {
      activeIdRef.current = drawing.id;
      undoCapturedRef.current = false;
      setDraft(drawing.label);
      draftRef.current = drawing.label;
    }
    setPos(computeAnchorPos());
  }, [drawing, computeAnchorPos]);

  useLayoutEffect(() => {
    if (!drawing || !pos) return;
    const ta = textareaRef.current;
    if (!ta) return;
    ta.focus({ preventScroll: true });
    const end = ta.value.length;
    ta.setSelectionRange(end, end);
  }, [drawing?.id, Boolean(pos)]);

  useEffect(() => {
    if (!drawing || !chart) return;
    const sync = () => setPos(computeAnchorPos());
    chart.timeScale().subscribeVisibleLogicalRangeChange(sync);
    window.addEventListener('resize', sync);
    return () => {
      try { chart.timeScale().unsubscribeVisibleLogicalRangeChange(sync); } catch { /* disposed */ }
      window.removeEventListener('resize', sync);
    };
  }, [drawing, chart, computeAnchorPos]);

  const commit = useCallback(() => {
    const id = activeIdRef.current;
    if (!id) return;
    activeIdRef.current = null;
    const value = draftRef.current;
    if (value.trim().length === 0) {
      deleteDrawing(id);
    } else {
      updateDrawing(id, { label: value }, false);
    }
    startEditingText(null);
  }, [deleteDrawing, updateDrawing, startEditingText]);

  useEffect(() => {
    if (!drawing) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (textareaRef.current?.contains(target)) return;
      if (target?.closest('[data-text-editor-keep="true"]')) return;
      commit();
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    return () => window.removeEventListener('pointerdown', onPointerDown, true);
  }, [drawing, commit]);

  if (!drawing || !pos) return null;

  const fontSize = resolveTextFontSize(drawing);
  const lineHeight = resolveTextLineHeight(fontSize);
  const canvasFont = buildTextCanvasFont(drawing);
  const lines = draft.replace(/\r\n/g, '\n').split('\n');
  const maxLineW = lines.reduce(
    (max, line) => Math.max(max, measureLinePx(line, canvasFont)),
    measureLinePx(draft ? '' : 'Add text…', canvasFont),
  );
  const boxW = Math.ceil(Math.max(76, maxLineW + 10) + TEXT_BOX_PAD_X * 2);
  const boxH = Math.ceil(Math.max(1, lines.length) * lineHeight + TEXT_BOX_PAD_Y * 2);

  const boundsW = boundsRef.current?.clientWidth ?? 1200;
  const boundsH = boundsRef.current?.clientHeight ?? 800;
  const clampedX = Math.max(4, Math.min(pos.x, Math.max(4, boundsW - boxW - 64)));
  const clampedY = Math.max(4, Math.min(pos.y, Math.max(4, boundsH - boxH - 36)));

  return (
    <div
      data-allow-copy="true"
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      style={{ left: clampedX, top: clampedY }}
      className="pointer-events-auto absolute z-30"
    >
      <textarea
        ref={textareaRef}
        value={draft}
        placeholder="Add text…"
        aria-label="Chart text annotation"
        spellCheck={false}
        onChange={(e) => {
          if (!undoCapturedRef.current) {
            undoCapturedRef.current = true;
            snapshotForUndo();
          }
          const next = e.target.value;
          setDraft(next);
          draftRef.current = next;
          updateDrawing(drawing.id, { label: next }, false);
        }}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
            e.preventDefault();
            commit();
          }
        }}
        style={{
          width: boxW,
          height: boxH,
          fontSize,
          lineHeight: `${lineHeight}px`,
          fontFamily: TEXT_FONT_FAMILY,
          fontWeight: drawing.fontBold ? 700 : 500,
          fontStyle: drawing.fontItalic ? 'italic' : 'normal',
          color: drawing.color || '#ffffff',
          padding: `${TEXT_BOX_PAD_Y}px ${TEXT_BOX_PAD_X}px`,
        }}
        className={cn(
          'block resize-none overflow-hidden whitespace-pre border-[1.5px] border-white outline-none placeholder:text-white/35 select-text',
          drawing.kind === 'callout' ? 'rounded-[4px] bg-[#0a0a0a]/92' : 'rounded-[1px] bg-transparent',
        )}
      />
    </div>
  );
}
