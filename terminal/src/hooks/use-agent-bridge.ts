import { useEffect } from 'react';
import { agentClient } from '@/lib/bridge/agent-client';
import { captureActiveChartPng } from '@/lib/bridge/chart-snapshot-utils';
import { useAgentStore } from '@/stores/agent-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import type { SymbolCode, Timeframe } from '@/lib/market/market.types';

export function useAgentBridge(activeSymbol: SymbolCode, activeTimeframe: Timeframe): void {
  const connected = useWorkspaceStore((s) => s.bridge.connected);
  const schemaVersion = useAgentStore((s) => s.telemetry.config.schemaVersion ?? 'v2');

  useEffect(() => {
    if (!agentClient.isNative()) return;
    let disposed = false;
    let unsub = () => {};

    const syncTelemetry = () => {
      void agentClient.getTelemetry().then((t) => {
        if (t && !disposed) useAgentStore.getState().setTelemetry(t);
      });
    };

    syncTelemetry();

    void agentClient
      .subscribeEvents({
        onGhost: (ghost) => {
          useAgentStore.getState().setProposedGhost(ghost);
          if (ghost) {
            const ws = useWorkspaceStore.getState();
            if (!ws.ghostSetupVisible) ws.toggleGhostSetup();
            ws.appendBridgeLog(
              'INFO',
              `Ghost setup (${ghost.source}): ${ghost.side} ${ghost.symbol} @ ${ghost.entry} (manual confirm required)`,
            );
          }
        },
        onTrigger: (ev) => {
          useAgentStore.getState().pushTrigger(ev);
          useWorkspaceStore.getState().appendBridgeLog('INFO', `[${ev.trigger}] ${ev.summary}`);
        },
        onSnapshotReq: (req) => {
          const captured = captureActiveChartPng();
          if (!captured) return;
          void agentClient
            .submitSnapshot({
              reqId: req.reqId,
              symbol: captured.symbol,
              timeframe: captured.timeframe,
              dataUrl: captured.dataUrl,
              width: captured.width,
              height: captured.height,
            })
            .then((meta) => {
              if (meta && !disposed) useAgentStore.getState().setLatestSnapshot(meta);
            });
        },
      })
      .then((fn) => {
        if (disposed) fn();
        else unsub = fn;
      });

    const timer = window.setInterval(syncTelemetry, 2500);
    return () => {
      disposed = true;
      window.clearInterval(timer);
      unsub();
    };
  }, []);

  useEffect(() => {
    if (!agentClient.isNative()) return;
    let disposed = false;

    const refresh = () => {
      void agentClient.getContext(activeSymbol, activeTimeframe, undefined, schemaVersion).then((ctx) => {
        if (ctx && !disposed) useAgentStore.getState().setContext(ctx);
      });
    };

    refresh();
    void agentClient.getLatestSnapshot(activeSymbol).then((meta) => {
      if (meta && !disposed) useAgentStore.getState().setLatestSnapshot(meta);
    });
    const timer = window.setInterval(refresh, 2000);
    return () => {
      disposed = true;
      window.clearInterval(timer);
    };
  }, [activeSymbol, activeTimeframe, connected, schemaVersion]);
}
