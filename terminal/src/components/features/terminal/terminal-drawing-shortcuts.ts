import { getSymbolSpec } from '@/constants/symbols';
import { normalizeEmojiRotationDeg, resolveEmojiRotationDeg } from '@/lib/drawings/emoji-geometry-utils';
import { cloneFibConfig } from '@/lib/drawings/fib-presets';
import { timeframeSeconds } from '@/lib/market/market-series-utils';
import { useDrawingStore } from '@/stores/drawing-state';
import { useFibTemplatesStore } from '@/stores/fib-templates-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import type { DrawingItem } from '@/lib/drawings/drawing.types';

let drawingClipboard: DrawingItem | null = null;

function pasteDrawingFromClipboard(): boolean {
  if (!drawingClipboard) return false;
  const ws = useWorkspaceStore.getState();
  const spec = getSymbolSpec(ws.symbol);
  const dx = timeframeSeconds(ws.timeframe) * 2;
  const dy = spec.pipSize * 12;
  const src = drawingClipboard;
  const clone: DrawingItem = {
    ...src,
    id: `drw-${Date.now()}-${Math.floor(Math.random() * 999)}`,
    symbol: ws.symbol,
    timeframe: ws.timeframe,
    p1: { time: src.p1.time + dx, price: src.p1.price + dy },
    p2: src.p2 ? { time: src.p2.time + dx, price: src.p2.price + dy } : undefined,
    slPrice: src.slPrice !== undefined ? src.slPrice + dy : undefined,
    tpPrice: src.tpPrice !== undefined ? src.tpPrice + dy : undefined,
    path: src.path?.map((pt) => ({ time: pt.time + dx, price: pt.price + dy })),
    patternBars: src.patternBars?.map((b) => ({ ...b })),
    fibConfig: src.fibConfig ? cloneFibConfig(src.fibConfig) : undefined,
    vpConfig: src.vpConfig ? { ...src.vpConfig } : undefined,
    positionConfig: src.positionConfig ? { ...src.positionConfig } : undefined,
    visibleTimeframes: src.visibleTimeframes ? [...src.visibleTimeframes] : undefined,
    locked: false,
    createdAtMs: Date.now(),
  };
  useDrawingStore.getState().addDrawing(clone);
  drawingClipboard = clone;
  return true;
}

/** Handles chart & selected-drawing keyboard shortcuts (Ctrl+D/C/V/L/E/Z/Y, Ctrl+Shift+H/X/R/F, Alt+M, Del, [/]). */
export function handleTerminalDrawingShortcut(event: KeyboardEvent): boolean {
  const mod = event.metaKey || event.ctrlKey;
  const lower = event.key.toLowerCase();

  if (mod && event.shiftKey && !event.altKey) {
    if (lower === 'x') {
      event.preventDefault();
      useDrawingStore.getState().clearSymbol(useWorkspaceStore.getState().symbol);
      return true;
    }
    if (lower === 'r') {
      event.preventDefault();
      useWorkspaceStore.getState().requestChartViewReset();
      return true;
    }
    if (lower === 'f') {
      event.preventDefault();
      useWorkspaceStore.getState().toggleChartPanMode();
      return true;
    }
    if (lower === 'h') {
      event.preventDefault();
      useWorkspaceStore.getState().toggleDrawingsVisible();
      return true;
    }
  }

  if (mod && !event.altKey) {
    if (lower === 'z') {
      event.preventDefault();
      if (event.shiftKey) useDrawingStore.getState().redo();
      else useDrawingStore.getState().undo();
      return true;
    }
    if (lower === 'y') {
      event.preventDefault();
      useDrawingStore.getState().redo();
      return true;
    }
    if (!event.shiftKey && lower === 'd') {
      const ds = useDrawingStore.getState();
      if (ds.selectedId) {
        event.preventDefault();
        const ws = useWorkspaceStore.getState();
        ds.duplicateDrawing(ds.selectedId, timeframeSeconds(ws.timeframe), getSymbolSpec(ws.symbol).pipSize);
        return true;
      }
    }
    if (!event.shiftKey && lower === 'c') {
      const hasDomSelection = Boolean(window.getSelection?.()?.toString().trim());
      const ds = useDrawingStore.getState();
      if (!hasDomSelection && ds.selectedId) {
        const item = ds.drawings.find((d) => d.id === ds.selectedId);
        if (item) {
          event.preventDefault();
          drawingClipboard = item;
          return true;
        }
      }
    }
    if (!event.shiftKey && lower === 'v' && drawingClipboard) {
      event.preventDefault();
      return pasteDrawingFromClipboard();
    }
    if (!event.shiftKey && lower === 'l') {
      const ds = useDrawingStore.getState();
      if (ds.selectedId) {
        const item = ds.drawings.find((d) => d.id === ds.selectedId);
        if (item) {
          event.preventDefault();
          ds.updateDrawing(item.id, { locked: !item.locked }, true);
          return true;
        }
      }
    }
    if (!event.shiftKey && lower === 'e') {
      const ds = useDrawingStore.getState();
      if (ds.selectedId) {
        event.preventDefault();
        useFibTemplatesStore.getState().openSettings(ds.selectedId);
        return true;
      }
    }
  }

  if (event.altKey && !mod && event.code === 'KeyM') {
    event.preventDefault();
    useWorkspaceStore.getState().toggleMagnet();
    return true;
  }

  if (!mod && !event.altKey && (event.key === '[' || event.key === ']')) {
    const ds = useDrawingStore.getState();
    const item = ds.selectedId ? ds.drawings.find((d) => d.id === ds.selectedId) : null;
    if (item && item.kind === 'emoji' && !item.locked && !useWorkspaceStore.getState().drawingsLocked) {
      event.preventDefault();
      const delta = event.key === ']' ? 15 : -15;
      ds.updateDrawing(item.id, { emojiRotation: normalizeEmojiRotationDeg(resolveEmojiRotationDeg(item) + delta) }, true);
      return true;
    }
  }

  if (event.key === 'Delete' || event.key === 'Backspace') {
    const ds = useDrawingStore.getState();
    if (ds.selectedId) {
      const item = ds.drawings.find((d) => d.id === ds.selectedId);
      if (item && !item.locked && !useWorkspaceStore.getState().drawingsLocked) {
        event.preventDefault();
        ds.deleteDrawing(ds.selectedId);
        return true;
      }
    }
  }

  return false;
}
