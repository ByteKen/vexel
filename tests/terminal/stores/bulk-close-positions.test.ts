import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mt5Client } from '@/lib/bridge/mt5-client';
import {
  computeBulkCloseCounts,
  selectPositionsForCloseScope,
} from '@/lib/risk/bulk-close-utils';
import { useReplayStore } from '@/stores/replay-state';
import { executeBulkClosePositions } from '@/stores/workspace-bulk-close';
import { useWorkspaceStore } from '@/stores/workspace-state';
import type { Position } from '@/lib/market/market.types';

const LAYERS: Position[] = [
  { id: '9001', symbol: 'XAUUSD', side: 'LONG', lots: 0.2, entry: 3720, sl: 3710, tp: 3750, riskUsd: 200, profit: 140, openedAtUtc: '2026-12-13T10:00:00Z' },
  { id: '9002', symbol: 'XAUUSD', side: 'LONG', lots: 0.3, entry: 3740, sl: 3710, tp: 3760, riskUsd: 300, profit: -85, openedAtUtc: '2026-12-13T10:05:00Z' },
  { id: '9003', symbol: 'EURUSD', side: 'SHORT', lots: 0.5, entry: 1.085, sl: 1.09, tp: 1.075, riskUsd: 250, profit: 60, openedAtUtc: '2026-12-13T10:10:00Z' },
];

function resetLiveStore(positions: Position[] = LAYERS) {
  useReplayStore.getState().exitReplay();
  useWorkspaceStore.setState({
    bridge: { ...useWorkspaceStore.getState().bridge, connected: true, rttMs: 1.1 },
    positions: [...positions],
    pendingOrders: [],
    ghostOrders: [],
    closingPositionIds: [],
    history: [],
    realizedDayPnl: 0,
    guardError: null,
    orderNotice: null,
    balance: 10_000,
    equity: 10_000,
  });
}

describe('bulk close positions (scope filtering & safe sequential execution)', () => {
  beforeEach(() => resetLiveStore());
  afterEach(() => vi.restoreAllMocks());

  it('filters and counts positions by all, active symbol, winning, and losing scopes', () => {
    const counts = computeBulkCloseCounts(LAYERS, 'XAUUSD', () => null);
    expect(counts).toEqual({ all: 3, symbol: 2, profit: 2, loss: 1 });

    expect(selectPositionsForCloseScope(LAYERS, 'all', 'XAUUSD', () => null).map((p) => p.id)).toEqual(['9001', '9002', '9003']);
    expect(selectPositionsForCloseScope(LAYERS, 'symbol', 'XAUUSD', () => null).map((p) => p.id)).toEqual(['9001', '9002']);
    expect(selectPositionsForCloseScope(LAYERS, 'profit', 'XAUUSD', () => null).map((p) => p.id)).toEqual(['9001', '9003']);
    expect(selectPositionsForCloseScope(LAYERS, 'loss', 'XAUUSD', () => null).map((p) => p.id)).toEqual(['9002']);
  });

  it('closes layered MT5 positions sequentially and clears closing state on completion', async () => {
    vi.spyOn(mt5Client, 'isNative').mockReturnValue(true);
    let inFlight = 0;
    let maxInFlight = 0;
    const closedOrder: string[] = [];

    vi.spyOn(mt5Client, 'closePosition').mockImplementation(async (ticket) => {
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      closedOrder.push(ticket);
      await Promise.resolve();
      inFlight--;
    });

    const summary = await executeBulkClosePositions('all', 'XAUUSD');
    expect(maxInFlight).toBe(1);
    expect(closedOrder).toEqual(['9001', '9002', '9003']);
    expect(summary).toEqual({ attempted: 3, closed: 3, failed: 0, firstError: null });
    expect(useWorkspaceStore.getState().positions).toHaveLength(0);
    expect(useWorkspaceStore.getState().closingPositionIds).toEqual([]);
    expect(useWorkspaceStore.getState().orderNotice).toBe('Closed all 3 positions');
  });

  it('continues closing remaining layers when one broker close rejects', async () => {
    vi.spyOn(mt5Client, 'isNative').mockReturnValue(true);
    vi.spyOn(mt5Client, 'closePosition').mockImplementation(async (ticket) => {
      if (ticket === '9002') throw new Error('Market closed');
    });

    const summary = await executeBulkClosePositions('all', 'XAUUSD');
    expect(summary).toEqual({ attempted: 3, closed: 2, failed: 1, firstError: 'Market closed' });
    expect(useWorkspaceStore.getState().positions.map((p) => p.id)).toEqual(['9002']);
    expect(useWorkspaceStore.getState().closingPositionIds).toEqual([]);
    expect(useWorkspaceStore.getState().orderNotice).toBe('Closed 2/3 positions (1 failed)');
    expect(useWorkspaceStore.getState().guardError).toBe('Market closed');
  });

  it('closes layered Replay paper positions cleanly when replay mode is active', async () => {
    const bars = [
      { time: 1000, open: 3720, high: 3725, low: 3718, close: 3722, volume: 100 },
      { time: 1300, open: 3722, high: 3730, low: 3720, close: 3728, volume: 120 },
      { time: 1600, open: 3728, high: 3735, low: 3726, close: 3732, volume: 140 },
    ];
    useReplayStore.getState().startReplayAt(1, bars, 'XAUUSD', '5m');
    useReplayStore.getState().placePaperOrder({ symbol: 'XAUUSD', side: 'LONG', orderType: 'MARKET', lots: 0.2, entry: 3728, sl: 0, tp: 0 });
    useReplayStore.getState().placePaperOrder({ symbol: 'XAUUSD', side: 'LONG', orderType: 'MARKET', lots: 0.3, entry: 3728, sl: 0, tp: 0 });
    expect(useReplayStore.getState().paper.positions).toHaveLength(2);

    const summary = await executeBulkClosePositions('all', 'XAUUSD');
    expect(summary).toEqual({ attempted: 2, closed: 2, failed: 0, firstError: null });
    expect(useReplayStore.getState().paper.positions).toHaveLength(0);
    expect(useReplayStore.getState().paper.closedTrades).toHaveLength(2);
    useReplayStore.getState().exitReplay();
  });
});
