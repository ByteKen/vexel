import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { getMarketDataset } from '@/hooks/use-market-stream';
import { isEditableLabelKind, resolveInlineEditorPlacement } from '@/lib/drawings/drawing-label-utils';
import {
  TEXT_BOX_PAD_X,
  TEXT_BOX_PAD_Y,
  TEXT_FONT_FAMILY,
  isInlineTextKind,
  resolveTextLineHeight,
} from '@/lib/drawings/text-geometry-utils';
import { timeframeSeconds } from '@/lib/market/market-series-utils';
import { cn } from '@/lib/utils';
import { useDrawingStore } from '@/stores/drawing-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { projectDrawing } from './primitives/chart-coord-utils';
import type { IChartApi, ISeriesApi } from 'lightweight-charts';
import type { InlineEditorPlacement } from '@/lib/drawings/drawing-label-utils';
import type { DrawingItem } from '@/lib/drawings/drawing.types';

interface InlineTextEditorOverlayProps {
  chart: IChartApi | null;
  series: ISeriesApi<'Candlestick'> | null;
  boundsRef: React.RefObject<HTMLDivElement | null>;
}

let measureCanvasCtx: CanvasRenderingContext2D | null = null;

function measureLinePx(line: string, font: string): number {
  if (typeof document === 'undefined') return line.length * 8;
  if (!measureCanvasCtx) measureCanvasCtx = document.createElement('canvas').getContext('2d');
  if (!measureCanvasCtx) return line.length * 8;
  measureCanvasCtx.font = font;
  return measureCanvasCtx.measureText(line).width;
}

export function InlineTextEditorOverlay({ chart, series, boundsRef }: InlineTextEditorOverlayProps) {
  const symbol = useWorkspaceStore((s) => s.symbol);
  const timeframe = useWorkspaceStore((s) => s.timeframe);
  const drawings = useDrawingStore((s) => s.drawings);
  const editingTextId = useDrawingStore((s) => s.editingTextId);
  const updateDrawing = useDrawingStore((s) => s.updateDrawing);
  const deleteDrawing = useDrawingStore((s) => s.deleteDrawing);
  const snapshotForUndo = useDrawingStore((s) => s.snapshotForUndo);
  const startEditingText = useDrawingStore((s) => s.startEditingText);

  const drawing: DrawingItem | null = useMemo(
    () => drawings.find((d) => d.id === editingTextId && d.symbol === symbol && isEditableLabelKind(d.kind)) ?? null,
    [drawings, editingTextId, symbol],
  );

  const [draft, setDraft] = useState('');
  const [placement, setPlacement] = useState<InlineEditorPlacement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const draftRef = useRef('');
  const undoCapturedRef = useRef(false);
  const activeIdRef = useRef<string | null>(null);
  const activeKindRef = useRef<DrawingItem['kind'] | null>(null);

  const computePlacement = useCallback((): InlineEditorPlacement | null => {
    if (!drawing || !chart || !series) return null;
    const bars = getMarketDataset(symbol, timeframe).bars;
    const stepSec = timeframeSeconds(timeframe);
    const boundsW = boundsRef.current?.clientWidth ?? 1200;
    const boundsH = boundsRef.current?.clientHeight ?? 800;
    const priceAxisW = Math.max(52, chart.priceScale('right').width());
    const coords = projectDrawing(
      { chart, series, bars, stepSec },
      drawing,
      Math.max(120, boundsW - priceAxisW),
      Math.max(120, boundsH - 26),
    );
    return resolveInlineEditorPlacement(drawing, coords);
  }, [drawing, chart, series, symbol, timeframe, boundsRef]);

  useEffect(() => {
    if (!drawing) {
      activeIdRef.current = null;
      activeKindRef.current = null;
      return;
    }
    if (activeIdRef.current !== drawing.id) {
      activeIdRef.current = drawing.id;
      activeKindRef.current = drawing.kind;
      undoCapturedRef.current = false;
      setDraft(drawing.label);
      draftRef.current = drawing.label;
    }
    setPlacement(computePlacement());
  }, [drawing, computePlacement]);

  useLayoutEffect(() => {
    if (!drawing || !placement) return;
    const ta = textareaRef.current;
    if (!ta) return;
    ta.focus({ preventScroll: true });
    ta.select();
  }, [drawing?.id, Boolean(placement)]);

  useEffect(() => {
    if (!drawing || !chart) return;
    const sync = () => setPlacement(computePlacement());
    chart.timeScale().subscribeVisibleLogicalRangeChange(sync);
    window.addEventListener('resize', sync);
    return () => {
      try { chart.timeScale().unsubscribeVisibleLogicalRangeChange(sync); } catch { /* disposed */ }
      window.removeEventListener('resize', sync);
    };
  }, [drawing, chart, computePlacement]);

  const commit = useCallback(() => {
    const id = activeIdRef.current;
    const kind = activeKindRef.current;
    if (!id) return;
    activeIdRef.current = null;
    activeKindRef.current = null;
    const value = draftRef.current;
    if (value.trim().length === 0 && kind && isInlineTextKind(kind)) {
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

  if (!drawing || !placement) return null;

  const isMono = placement.mode === 'box' || placement.mode === 'badge';
  const fontFamily = isMono ? '"JetBrains Mono", monospace' : TEXT_FONT_FAMILY;
  const fontSize = placement.fontSize;
  const lineHeight = resolveTextLineHeight(fontSize);
  const weight = drawing.fontBold ? 700 : 500;
  const styleStr = drawing.fontItalic ? 'italic ' : '';
  const canvasFont = `${styleStr}${weight} ${fontSize}px ${fontFamily}`;
  const lines = draft.replace(/\r\n/g, '\n').split('\n');
  const maxLineW = lines.reduce(
    (max, line) => Math.max(max, measureLinePx(line, canvasFont)),
    measureLinePx(draft ? '' : 'Add text…', canvasFont),
  );
  const padX = placement.mode === 'badge' ? 6 : TEXT_BOX_PAD_X;
  const padY = placement.mode === 'badge' ? 2 : TEXT_BOX_PAD_Y;
  const rawW = Math.ceil(Math.max(placement.minWidth, maxLineW + 14) + padX * 2);
  const boxW = placement.maxWidth ? Math.min(rawW, placement.maxWidth) : rawW;
  const boxH = Math.ceil(Math.max(1, lines.length) * lineHeight + padY * 2);

  const boundsW = boundsRef.current?.clientWidth ?? 1200;
  const boundsH = boundsRef.current?.clientHeight ?? 800;
  const clampedX = Math.max(4, Math.min(placement.x, Math.max(4, boundsW - boxW - 64)));
  const clampedY = Math.max(4, Math.min(placement.y, Math.max(4, boundsH - boxH - 36)));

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
          const raw = e.target.value;
          const next = placement.multiline ? raw : raw.replace(/[\r\n]+/g, ' ');
          setDraft(next);
          draftRef.current = next;
          updateDrawing(drawing.id, { label: next }, false);
        }}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (
            e.key === 'Escape' ||
            (e.key === 'Enter' && (!placement.multiline || e.ctrlKey || e.metaKey))
          ) {
            e.preventDefault();
            commit();
          }
        }}
        style={{
          width: boxW,
          height: boxH,
          fontSize,
          lineHeight: `${lineHeight}px`,
          fontFamily,
          fontWeight: weight,
          fontStyle: drawing.fontItalic ? 'italic' : 'normal',
          color: drawing.color || '#ffffff',
          padding: `${padY}px ${padX}px`,
        }}
        className={cn(
          'block resize-none overflow-hidden whitespace-pre border-[1.5px] border-white outline-none placeholder:text-white/35 select-text',
          placement.mode === 'callout' || placement.mode === 'badge'
            ? 'rounded-[4px] bg-[#0a0a0a]/95 shadow-lg'
            : placement.mode === 'box'
              ? 'rounded-[3px] bg-black/55'
              : 'rounded-[1px] bg-transparent',
        )}
      />
    </div>
  );
}
