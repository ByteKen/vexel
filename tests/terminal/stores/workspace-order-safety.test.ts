import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mt5Client } from '@/lib/bridge/mt5-client';
import { useWorkspaceStore } from '@/stores/workspace-state';
import type { Position } from '@/lib/market/market.types';

const SAMPLE_POS: Position = {
  id: '7001', symbol: 'XAUUSD', side: 'LONG', lots: 0.5,
  entry: 3750.0, sl: 3740.0, tp: 3770.0, riskUsd: 500, profit: 120, openedAtUtc: '2026-12-10T10:00:00Z',
};

function resetStore() {
  useWorkspaceStore.setState({
    bridge: { ...useWorkspaceStore.getState().bridge, connected: true, rttMs: 1.2 },
    positions: [SAMPLE_POS],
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

describe('Workspace order & close safety', () => {
  beforeEach(() => resetStore());
  afterEach(() => vi.restoreAllMocks());

  it('preserves position and trade history when native MT5 close rejects', async () => {
    vi.spyOn(mt5Client, 'isNative').mockReturnValue(true);
    vi.spyOn(mt5Client, 'closePosition').mockRejectedValue(new Error('Market closed'));

    useWorkspaceStore.getState().closePosition('7001', 3760, 1);
    expect(useWorkspaceStore.getState().closingPositionIds).toContain('7001');
    expect(useWorkspaceStore.getState().positions).toHaveLength(1);
    expect(useWorkspaceStore.getState().history).toHaveLength(0);

    await vi.waitFor(() => expect(useWorkspaceStore.getState().closingPositionIds).toEqual([]));
    expect(useWorkspaceStore.getState().positions).toHaveLength(1);
    expect(useWorkspaceStore.getState().history).toHaveLength(0);
    expect(useWorkspaceStore.getState().guardError).toContain('Market closed');
  });

  it('removes position on native MT5 close ACK without creating synthetic trd- duplicates', async () => {
    vi.spyOn(mt5Client, 'isNative').mockReturnValue(true);
    vi.spyOn(mt5Client, 'closePosition').mockResolvedValue();

    useWorkspaceStore.getState().closePosition('7001', 3760, 1);
    await vi.waitFor(() => expect(useWorkspaceStore.getState().closingPositionIds).toEqual([]));
    expect(useWorkspaceStore.getState().positions).toHaveLength(0);
    expect(useWorkspaceStore.getState().history).toHaveLength(0);
  });

  it('rolls back SL/TP modification if MT5 rejects', async () => {
    vi.spyOn(mt5Client, 'modifyPosition').mockRejectedValue(new Error('Invalid stops'));

    useWorkspaceStore.getState().commitPositionProtection('7001', 'sl', 3748.0);
    expect(useWorkspaceStore.getState().positions[0].sl).toBe(3748.0);

    await vi.waitFor(() => expect(useWorkspaceStore.getState().positions[0].sl).toBe(3740.0));
    expect(useWorkspaceStore.getState().guardError).toContain('Invalid stops');
  });

  it('prevents duplicate rapid order submissions for the same symbol while in flight', async () => {
    vi.spyOn(mt5Client, 'isNative').mockReturnValue(true);
    let resolveOrder!: (p: Position) => void;
    const submitSpy = vi.spyOn(mt5Client, 'submitOrder').mockImplementation(
      () => new Promise<Position>((r) => { resolveOrder = r; }),
    );

    const params = { symbol: 'XAUUSD' as const, side: 'LONG' as const, lots: 0.1, entry: 3750 };
    useWorkspaceStore.getState().submitOptimisticOrder(params);
    useWorkspaceStore.getState().submitOptimisticOrder(params);
    expect(submitSpy).toHaveBeenCalledTimes(1);

    resolveOrder({ ...SAMPLE_POS, id: '7002', lots: 0.1 });
    await vi.waitFor(() => expect(useWorkspaceStore.getState().ghostOrders).toHaveLength(0));
  });

  it('does not auto-open or switch the blotter drawer when filling a position or pending order', async () => {
    vi.spyOn(mt5Client, 'isNative').mockReturnValue(true);
    vi.spyOn(mt5Client, 'submitOrder').mockResolvedValue({ ...SAMPLE_POS, id: '7003', lots: 0.2 });

    useWorkspaceStore.setState({ blotterOpen: false, blotterTab: 'backtest' });
    useWorkspaceStore.getState().submitOptimisticOrder({
      symbol: 'XAUUSD', side: 'LONG', lots: 0.2, entry: 3750,
    });
    await vi.waitFor(() => expect(useWorkspaceStore.getState().positions.some((p) => p.id === '7003')).toBe(true));

    expect(useWorkspaceStore.getState().blotterOpen).toBe(false);
    expect(useWorkspaceStore.getState().blotterTab).toBe('backtest');
  });
});
