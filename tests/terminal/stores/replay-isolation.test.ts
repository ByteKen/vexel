import { afterEach, describe, expect, it, vi } from 'vitest';
import { mt5Client } from '@/lib/bridge/mt5-client';
import { getEffectiveChartBars, useReplayStore } from '@/stores/replay-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import type { Bar } from '@/lib/market/market.types';

function makeBars(count: number): Bar[] {
  const start = 1_735_689_600;
  return Array.from({ length: count }, (_, i) => ({
    time: start + i * 900,
    open: 2600 + i,
    high: 2602 + i,
    low: 2599 + i,
    close: 2601 + i,
    volume: 100,
  }));
}

describe('Bar Replay store & live MT5 hard-isolation', () => {
  afterEach(() => {
    useReplayStore.getState().exitReplay();
    vi.restoreAllMocks();
  });

  it('never leaks future candles in getEffectiveChartBars and steps forward/backward cleanly', () => {
    const bars = makeBars(20);
    useReplayStore.getState().startReplayAt(5, bars, 'XAUUSD', '15m', 'CSV');

    let visible = getEffectiveChartBars('XAUUSD', '15m', bars);
    expect(visible).toHaveLength(6); // indices 0..5 inclusive
    expect(visible[visible.length - 1].time).toBe(bars[5].time);

    useReplayStore.getState().stepForward();
    visible = getEffectiveChartBars('XAUUSD', '15m', bars);
    expect(visible).toHaveLength(7);
    expect(useReplayStore.getState().lastAction).toBe('step-forward');

    useReplayStore.getState().stepBackward();
    expect(useReplayStore.getState().cursorIndex).toBe(5);
    expect(useReplayStore.getState().lastAction).toBe('seek');

    useReplayStore.getState().seekToIndex(12);
    expect(getEffectiveChartBars('XAUUSD', '15m', bars)).toHaveLength(13);

    useReplayStore.getState().exitReplay();
    expect(getEffectiveChartBars('XAUUSD', '15m', bars)).toBe(bars);
  });

  it('hard-blocks all live MT5 order mutations in workspace-state while Replay is active', () => {
    const placeSpy = vi.spyOn(mt5Client, 'submitOrder');
    const modifySpy = vi.spyOn(mt5Client, 'modifyPosition');
    const closeSpy = vi.spyOn(mt5Client, 'closePosition');
    const cancelSpy = vi.spyOn(mt5Client, 'cancelOrder');
    vi.spyOn(mt5Client, 'isNative').mockReturnValue(true);

    // Simulate a connected live MT5 workspace with an active position & pending order
    useWorkspaceStore.setState((s) => ({
      bridge: { ...s.bridge, connected: true },
      positions: [{
        id: 'live-1', symbol: 'XAUUSD', side: 'LONG', lots: 0.1,
        entry: 2600, sl: 2590, tp: 2620, openedAtUtc: '2025-01-01T00:00:00Z', riskUsd: 100,
      }],
      pendingOrders: [{
        id: 'live-ord-1', symbol: 'XAUUSD', side: 'LONG', orderType: 'LIMIT', lots: 0.1,
        price: 2595, sl: 2585, tp: 2615, createdAtUtc: '2025-01-01T00:00:00Z',
      }],
    }));

    const bars = makeBars(15);
    useReplayStore.getState().startReplayAt(5, bars, 'XAUUSD', '15m', 'MT5');
    expect(useReplayStore.getState().status).toBe('active');

    // Attempt every live mutation path while Replay is active
    const ws = useWorkspaceStore.getState();
    ws.submitOptimisticOrder({
      symbol: 'XAUUSD', side: 'LONG', orderType: 'MARKET', lots: 0.1,
      entry: 2606, sl: 2596, tp: 2626,
    });
    ws.commitPositionProtection('live-1', 'sl', 2601);
    ws.closePosition('live-1', 2606, 1);
    ws.cancelPendingOrder('live-ord-1');

    expect(placeSpy).not.toHaveBeenCalled();
    expect(modifySpy).not.toHaveBeenCalled();
    expect(closeSpy).not.toHaveBeenCalled();
    expect(cancelSpy).not.toHaveBeenCalled();
    expect(useWorkspaceStore.getState().positions).toHaveLength(1);
    expect(useWorkspaceStore.getState().pendingOrders).toHaveLength(1);

    // Paper broker accepts orders & updates purely in memory without touching MT5
    useReplayStore.getState().placePaperOrder({
      symbol: 'XAUUSD', side: 'LONG', orderType: 'MARKET', lots: 0.2, entry: 0, sl: 2595, tp: 2620,
    });
    expect(useReplayStore.getState().paper.positions).toHaveLength(1);
    expect(placeSpy).not.toHaveBeenCalled();

    useReplayStore.getState().resetPaperAccount();
    expect(useReplayStore.getState().paper.positions).toHaveLength(0);
    expect(useReplayStore.getState().paper.balance).toBe(useReplayStore.getState().config.initialCapital);
  });
});
