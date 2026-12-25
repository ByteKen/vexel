import { useEffect } from 'react';
import { buildRevealEntries } from '@/components/features/chart/primitives/drawing-reveal-utils';
import { getSymbolSpec } from '@/constants/symbols';
import { getMarketDataset } from '@/hooks/use-market-stream';
import { agentClient } from '@/lib/bridge/agent-client';
import { aiChartPlanToDrawings, resolveReplacedAiDrawingIds } from '@/lib/bridge/ai-chart-plan.types';
import { captureActiveChartPng } from '@/lib/bridge/chart-snapshot-utils';
import { getBrokerOffsetSec } from '@/lib/market/chart-time-utils';
import { timeframeSeconds } from '@/lib/market/market-series-utils';
import { validatePineScriptLocally } from '@/lib/script/script-validate-utils';
import { useAgentStore } from '@/stores/agent-state';
import { useChatStore } from '@/stores/chat-state';
import { useDrawingStore } from '@/stores/drawing-state';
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
          useAgentStore.getState().receiveGhostProposal(ghost);
          if (ghost) {
            const ws = useWorkspaceStore.getState();
            if (!ws.ghostSetupVisible) ws.toggleGhostSetup();
            ws.appendBridgeLog(
              'INFO',
              `Ghost setup (${ghost.source}): ${ghost.side} ${ghost.symbol} @ ${ghost.entry} (manual confirm required)`,
            );
          }
        },
        onChartPlan: (plan) => {
          const ag = useAgentStore.getState();
          if (!plan) {
            ag.setActiveChartPlan(null);
            return;
          }
          const ws = useWorkspaceStore.getState();
          const sym = (plan.symbol || ws.symbol) as SymbolCode;
          const tf = (plan.timeframe || ws.timeframe) as Timeframe;
          const bars = getMarketDataset(sym, tf).bars;
          const recent = bars.slice(-60);
          const anchorTime = bars[bars.length - 1]?.time ?? Math.floor(Date.now() / 1000);
          const fallbackHigh = recent.length > 0 ? Math.max(...recent.map((b) => b.high)) : undefined;
          const fallbackLow = recent.length > 0 ? Math.min(...recent.map((b) => b.low)) : undefined;
          const created = aiChartPlanToDrawings(plan, sym, tf, {
            anchorTime,
            stepSec: timeframeSeconds(tf),
            fallbackHigh,
            fallbackLow,
          });
          const drawStore = useDrawingStore.getState();
          const shouldReplace = plan.replaceExisting !== false;
          const removePrevIds = resolveReplacedAiDrawingIds(drawStore.drawings, sym, shouldReplace);
          if (!ws.drawingsVisible) ws.toggleDrawingsVisible();
          if (shouldReplace) useChatStore.getState().supersedePendingChartPlans(sym, plan.id);
          // Start procedural reveal BEFORE inserting drawings so frame 0 begins at 0% with zero flash.
          ag.setActiveChartPlan(plan, created.map((d) => d.id), buildRevealEntries(created));
          drawStore.replaceDrawingsBatch(removePrevIds, created);
          ws.appendBridgeLog('INFO', `AI Chart Plan drawn: ${plan.title} (${created.length} editable drawings)`);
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
        onScriptValidateReq: (req) => {
          const ws = useWorkspaceStore.getState();
          const sym = (req.symbol || ws.symbol) as SymbolCode;
          const tf = (req.timeframe || ws.timeframe) as Timeframe;
          const ds = getMarketDataset(sym, tf);
          const report = validatePineScriptLocally({
            code: req.code,
            bars: ds.bars,
            symbol: sym,
            timeframe: tf,
            spec: getSymbolSpec(sym),
            runBacktest: req.runBacktest,
          });
          void agentClient.submitScriptValidation(req.reqId, report);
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
      void agentClient.getContext(activeSymbol, activeTimeframe, undefined, schemaVersion, getBrokerOffsetSec()).then((ctx) => {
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
