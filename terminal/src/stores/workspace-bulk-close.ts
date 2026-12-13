import { getSymbolSpec } from '@/constants/symbols';
import { extractErrorMessage, mt5Client } from '@/lib/bridge/mt5-client';
import { tickBus } from '@/lib/market/tick-bus';
import { workspaceStorage } from '@/lib/persistence/workspace-storage';
import { selectPositionsForCloseScope } from '@/lib/risk/bulk-close-utils';
import { getReplaySimulatedQuote, useReplayStore } from './replay-state';
import {
  applyClosePosition,
  applyConfirmedClosePositions,
  computeTodayRealizedPnl,
} from './workspace-actions-utils';
import { useWorkspaceStore } from './workspace-state';
import type { BulkCloseScope } from '@/lib/risk/bulk-close-utils';
import type { Position, SymbolCode } from '@/lib/market/market.types';

export interface BulkCloseSummary {
  attempted: number;
  closed: number;
  failed: number;
  firstError: string | null;
}

function liveMarkFor(symbol: SymbolCode): number | null {
  return tickBus.getLatest(symbol)?.mid ?? null;
}

export async function executeBulkClosePositions(
  scope: BulkCloseScope,
  activeSymbol: SymbolCode,
): Promise<BulkCloseSummary> {
  const replay = useReplayStore.getState();
  if (replay.status === 'active') {
    const simMid = getReplaySimulatedQuote()?.mid ?? null;
    const targets = selectPositionsForCloseScope(
      replay.paper.positions,
      scope,
      activeSymbol,
      () => simMid,
    );
    for (const pos of targets) {
      useReplayStore.getState().closePaperPosition(pos.id, 1);
    }
    if (targets.length > 1) {
      useReplayStore.setState({
        paperNotice: `SIM Closed ${targets.length} positions`,
        paperError: null,
      });
    }
    return { attempted: targets.length, closed: targets.length, failed: 0, firstError: null };
  }

  const ws = useWorkspaceStore.getState();
  if (!ws.bridge.connected) {
    return { attempted: 0, closed: 0, failed: 0, firstError: null };
  }

  const eligible = selectPositionsForCloseScope(ws.positions, scope, activeSymbol, liveMarkFor).filter(
    (p) => !ws.closingPositionIds.includes(p.id),
  );
  if (eligible.length === 0) {
    return { attempted: 0, closed: 0, failed: 0, firstError: null };
  }

  if (!mt5Client.isNative()) {
    return closeAllSimulatedFallback(eligible);
  }

  const ids = eligible.map((p) => p.id);
  useWorkspaceStore.setState((cur) => ({
    guardError: null,
    closingPositionIds: Array.from(new Set([...cur.closingPositionIds, ...ids])),
  }));

  let closed = 0;
  let failed = 0;
  let firstError: string | null = null;

  // Close sequentially so MT5's single-threaded EA queue never times out behind earlier layers.
  for (const target of eligible) {
    const mark = liveMarkFor(target.symbol) ?? target.entry;
    const spec = getSymbolSpec(target.symbol);
    try {
      await mt5Client.closePosition(target.id, 0);
      closed++;
      useWorkspaceStore.setState((cur) => ({
        closingPositionIds: cur.closingPositionIds.filter((x) => x !== target.id),
        positions: applyConfirmedClosePositions(cur.positions, target.id, target.lots),
      }));
      useWorkspaceStore.getState().appendBridgeLog(
        'FILL',
        `MT5 closed ${target.lots.toFixed(2)} ${target.symbol} #${target.id} @ ~${mark.toFixed(spec.precision)}`,
        useWorkspaceStore.getState().bridge.rttMs,
      );
    } catch (err) {
      failed++;
      const msg = extractErrorMessage(err);
      if (!firstError) firstError = msg;
      useWorkspaceStore.setState((cur) => ({
        closingPositionIds: cur.closingPositionIds.filter((x) => x !== target.id),
      }));
      useWorkspaceStore.getState().appendBridgeLog('WARN', `Close #${target.id} failed: ${msg}`);
    }
  }

  const notice =
    closed > 0
      ? failed > 0
        ? `Closed ${closed}/${eligible.length} positions (${failed} failed)`
        : `Closed all ${closed} position${closed === 1 ? '' : 's'}`
      : null;

  useWorkspaceStore.setState({
    orderNotice: notice,
    guardError: failed > 0 ? (firstError ?? `Failed to close ${failed} position(s).`) : null,
  });
  return { attempted: eligible.length, closed, failed, firstError };
}

function closeAllSimulatedFallback(targets: readonly Position[]): BulkCloseSummary {
  let closed = 0;
  for (const target of targets) {
    const cur = useWorkspaceStore.getState();
    const mark = liveMarkFor(target.symbol) ?? target.entry;
    const res = applyClosePosition(cur.positions, target.id, mark, 1, cur.bridge.rttMs);
    if (!res) continue;
    closed++;
    const nextHistory = [res.historyRecord, ...cur.history];
    useWorkspaceStore.setState((s) => ({
      realizedDayPnl: computeTodayRealizedPnl(nextHistory),
      positions: res.nextPositions,
      history: nextHistory,
      logs: [res.log, ...s.logs],
    }));
    void workspaceStorage.appendTradeHistory(res.historyRecord, nextHistory);
  }
  return { attempted: targets.length, closed, failed: 0, firstError: null };
}
