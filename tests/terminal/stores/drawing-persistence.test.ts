import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { workspaceStorage } from '@/lib/persistence/workspace-storage';
import { useDrawingPrefsStore } from '@/stores/drawing-prefs-state';
import { useDrawingStore } from '@/stores/drawing-state';
import type { DrawingItem } from '@/lib/drawings/drawing.types';

function makeLine(id: string, symbol = 'GOLD', locked = false): DrawingItem {
  return {
    id,
    symbol,
    timeframe: '5m',
    kind: 'trendline',
    label: id,
    p1: { time: 1700000000, price: 3720 },
    p2: { time: 1700003600, price: 3735 },
    color: '#ffffff',
    lineWidth: 2,
    lineStyle: 'solid',
    opacity: 1,
    extendRight: false,
    locked,
    pinnedToAgent: false,
    createdAtMs: 1700000000000,
  };
}

function installMemoryWindow(): Map<string, string> {
  const store = new Map<string, string>();
  const localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
    clear: () => { store.clear(); },
  };
  Object.defineProperty(globalThis, 'window', {
    value: { localStorage },
    configurable: true,
    writable: true,
  });
  return store;
}

describe('drawing & floating favorites bar persistence', () => {
  let mem: Map<string, string>;

  beforeEach(() => {
    mem = installMemoryWindow();
    useDrawingStore.setState({
      drawings: [],
      selectedId: null,
      undoStack: [],
      redoStack: [],
      hydrated: true,
    });
  });

  afterEach(() => {
    delete (globalThis as { window?: unknown }).window;
  });

  it('persists deleteDrawing, undo, redo, and clearSymbol without resurrecting removed drawings', async () => {
    const store = useDrawingStore.getState();
    const d1 = makeLine('drw-a', 'GOLD', false);
    const d2 = makeLine('drw-b', 'GOLD', true);
    const d3 = makeLine('drw-c', 'EURUSD', false);

    store.addDrawing(d1);
    store.addDrawing(d2);
    store.addDrawing(d3);
    expect((await workspaceStorage.load())?.drawings.map((d) => d.id)).toEqual(['drw-a', 'drw-b', 'drw-c']);

    // Undo removing drw-c MUST also delete it from persistence
    useDrawingStore.getState().undo();
    expect((await workspaceStorage.load())?.drawings.map((d) => d.id)).toEqual(['drw-a', 'drw-b']);

    // Redo MUST restore drw-c to persistence
    useDrawingStore.getState().redo();
    expect((await workspaceStorage.load())?.drawings.map((d) => d.id)).toEqual(['drw-a', 'drw-b', 'drw-c']);

    // Update then immediate delete MUST keep it deleted
    useDrawingStore.getState().updateDrawing('drw-a', { label: 'Moved' });
    useDrawingStore.getState().deleteDrawing('drw-a');
    expect((await workspaceStorage.load())?.drawings.map((d) => d.id)).toEqual(['drw-b', 'drw-c']);

    // clearSymbol keeps locked GOLD drawings and non-GOLD symbols
    useDrawingStore.getState().addDrawing(makeLine('drw-d', 'GOLD', false));
    useDrawingStore.getState().clearSymbol('GOLD');
    expect((await workspaceStorage.load())?.drawings.map((d) => d.id)).toEqual(['drw-b', 'drw-c']);
  });

  it('persists floating favorites bar position cleanly to localStorage', () => {
    useDrawingPrefsStore.getState().setBarPos({ x: 142, y: 88 });
    const raw = mem.get('vexel.drawing.prefs.v1');
    expect(raw).toBeTruthy();
    const parsed = JSON.parse(raw!) as { barPos: { x: number; y: number } | null };
    expect(parsed.barPos).toEqual({ x: 142, y: 88 });
  });
});
