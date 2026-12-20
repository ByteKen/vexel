import { describe, expect, it, vi } from 'vitest';
import {
  computeDataWindowBarMetrics,
  formatDataWindowDateTime,
  groupSymbolDrawingsForTree,
  resolveDrawingTreeLabel,
} from '@/components/features/object-tree/object-tree-utils';
import {
  clearDataWindowScripts,
  getDataWindowSnapshot,
  publishDataWindowBuiltins,
  publishDataWindowCrosshair,
  subscribeDataWindow,
} from '@/lib/market/chart-data-window-bus';
import type { ObjectTreeFolder } from '@/components/features/object-tree/object-tree-utils';
import type { DrawingItem } from '@/lib/drawings/drawing.types';

function makeDrawing(overrides: Partial<DrawingItem>): DrawingItem {
  return {
    id: 'd1',
    symbol: 'GOLD',
    timeframe: '5m',
    kind: 'frvp',
    p1: { time: 1_700_000_000, price: 3650 },
    p2: { time: 1_700_003_600, price: 3660 },
    color: '#ffffff',
    opacity: 0.9,
    lineWidth: 1.5,
    lineStyle: 'solid',
    extendRight: false,
    label: '',
    locked: false,
    pinnedToAgent: false,
    createdAtMs: 1_700_000_000_000,
    ...overrides,
  };
}

describe('object-tree-utils', () => {
  it('resolves clean TradingView-style labels for emojis, tools, labeled zones, and text notes', () => {
    expect(resolveDrawingTreeLabel(makeDrawing({ kind: 'emoji', label: '😄' }))).toBe('Emoji');
    expect(resolveDrawingTreeLabel(makeDrawing({ kind: 'frvp', label: '' }))).toBe('Fixed range volume profile');
    expect(resolveDrawingTreeLabel(makeDrawing({ kind: 'order-block', label: 'H4 OB' }))).toBe('Order block zone · H4 OB');
    expect(resolveDrawingTreeLabel(makeDrawing({ kind: 'text', label: 'PDH sweep' }))).toBe('PDH sweep');
  });

  it('groups drawings in top-to-bottom z-order by symbol and separates folders cleanly', () => {
    const folders: ObjectTreeFolder[] = [
      { id: 'f1', symbol: 'GOLD', name: 'HTF Levels', collapsed: false, hidden: false, locked: false },
      { id: 'f-other', symbol: 'EURUSD', name: 'FX', collapsed: false, hidden: false, locked: false },
    ];
    const items: DrawingItem[] = [
      makeDrawing({ id: 'd1', kind: 'frvp' }),
      makeDrawing({ id: 'd2', kind: 'horizontal', groupId: 'f1', label: 'PDH' }),
      makeDrawing({ id: 'd3', kind: 'emoji', label: '😄' }),
      makeDrawing({ id: 'd4', kind: 'measure' }),
      makeDrawing({ id: 'd5', symbol: 'EURUSD', kind: 'trendline' }),
      makeDrawing({ id: 'd6', kind: 'trendline', groupId: 'deleted-folder' }),
    ];

    const grouped = groupSymbolDrawingsForTree(items, folders, 'GOLD');
    expect(grouped.totalCount).toBe(4);
    expect(grouped.folders).toHaveLength(1);
    expect(grouped.folders[0].items.map((d) => d.id)).toEqual(['d2']);
    // Topmost (newest) rendered layer appears first
    expect(grouped.ungrouped.map((d) => d.id)).toEqual(['d6', 'd3', 'd1']);
  });

  it('formats Data Window timestamps in active timezone and computes candle metrics', () => {
    const utc = formatDataWindowDateTime(Date.UTC(2026, 11, 19, 6, 45) / 1000, 0);
    expect(utc).toEqual({ date: "Sat 19 Dec '26", time: '06:45' });

    const manila = formatDataWindowDateTime(Date.UTC(2026, 11, 19, 6, 45) / 1000, 480);
    expect(manila).toEqual({ date: "Sat 19 Dec '26", time: '14:45' });

    const metrics = computeDataWindowBarMetrics(
      { time: 1_700_000_000, open: 3650.0, high: 3656.5, low: 3648.5, close: 3654.0, volume: 1540 },
      2,
      0.1,
    );
    expect(metrics).toMatchObject({
      open: '3,650.00',
      high: '3,656.50',
      low: '3,648.50',
      close: '3,654.00',
      change: '+4.00',
      range: '8.00',
      rangePips: '80.0p',
      volume: '1.54K',
      isBull: true,
    });
  });

  it('publishes crosshair and built-in indicator snapshots to Data Window subscribers', () => {
    const spy = vi.fn();
    const unsub = subscribeDataWindow(spy);

    publishDataWindowCrosshair({ time: 1000, open: 10, high: 12, low: 9, close: 11, volume: 50 });
    publishDataWindowBuiltins([{ time: 1000, value: 10.5 }], [{ time: 1000, value: 10.75 }]);
    expect(spy).toHaveBeenCalledTimes(2);

    const snap = getDataWindowSnapshot();
    expect(snap.hoveredBar?.close).toBe(11);
    expect(snap.emaByTime.get(1000)).toBe(10.5);
    expect(snap.vwapByTime.get(1000)).toBe(10.75);

    publishDataWindowCrosshair(null);
    clearDataWindowScripts();
    unsub();
  });
});
