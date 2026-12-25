import { useEffect } from 'react';
import { BlotterView } from '@/components/features/blotter/blotter-view';
import { ChartView } from '@/components/features/chart/chart-view';
import { DrawingRailView } from '@/components/features/drawing-rail/drawing-rail-view';
import { TradeDockView } from '@/components/features/trade-dock/trade-dock-view';
import { WindowResizeHandles } from '@/components/shared/window-resize-handles';
import { PanelResizer } from '@/components/ui/panel-resizer';
import { getSymbolSpec } from '@/constants/symbols';
import { tickBus } from '@/lib/market/tick-bus';
import { loadTicketLots } from '@/lib/risk/ticket-storage';
import { useAgentStore } from '@/stores/agent-state';
import { useAlertStore } from '@/stores/alert-state';
import { useChartTabsStore } from '@/stores/chart-tabs-state';
import { useDrawingStore } from '@/stores/drawing-state';
import { getReplaySimulatedQuote, useReplayStore } from '@/stores/replay-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { ChartTabsBar } from './chart-tabs-bar';
import { RightSidebarRail } from './right-sidebar-rail';
import { TerminalHeader } from './terminal-header';
import {
  isEditableKeyboardTarget,
  resolveAltShortcut,
  resolveInstantOrderSide,
} from './terminal-shortcuts-utils';

export function TerminalScreen() {
  const rightDockTab = useWorkspaceStore((s) => s.rightDockTab);
  const rightDockOpen = useWorkspaceStore((s) => s.rightDockOpen);
  const rightDockWidth = useWorkspaceStore((s) => s.rightDockWidth);
  const setRightDockWidth = useWorkspaceStore((s) => s.setRightDockWidth);
  const blotterOpen = useWorkspaceStore((s) => s.blotterOpen);
  const setBlotterHeight = useWorkspaceStore((s) => s.setBlotterHeight);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isInput = isEditableKeyboardTarget(target);

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        const store = useWorkspaceStore.getState();
        store.setCommandPaletteOpen(!store.commandPaletteOpen);
        return;
      }

      if ((event.metaKey || event.ctrlKey) && event.key === ',') {
        event.preventDefault();
        const store = useWorkspaceStore.getState();
        if (store.settingsModalOpen) store.closeSettingsModal();
        else store.openSettingsModal();
        return;
      }

      if ((event.metaKey || event.ctrlKey) && !event.shiftKey && event.key.toLowerCase() === 'b') {
        event.preventDefault();
        useWorkspaceStore.getState().toggleRightDock();
        return;
      }

      if (event.ctrlKey && event.key === 'Tab') {
        event.preventDefault();
        useChartTabsStore.getState().cycleTab(event.shiftKey ? -1 : 1);
        return;
      }

      if (event.key === 'Escape') {
        const store = useWorkspaceStore.getState();
        const alerts = useAlertStore.getState();
        const replay = useReplayStore.getState();
        if (replay.status === 'picking') replay.cancelPickMode();
        else if (useAgentStore.getState().ghostModalOpen) useAgentStore.getState().closeGhostModal();
        else if (alerts.modal) alerts.closeModal();
        else if (alerts.panelOpen) alerts.setPanelOpen(false);
        else if (store.commandPaletteOpen) store.setCommandPaletteOpen(false);
        else if (store.settingsModalOpen) store.closeSettingsModal();
        else if (store.scriptModalOpen) store.setScriptModalOpen(false);
        else if (store.newsModalOpen) store.setNewsModalOpen(false);
        else if (store.historyModalOpen) store.setHistoryModalOpen(false);
        else if (store.connectModalOpen) store.setConnectModalOpen(false);
        else if (store.activeTool !== 'crosshair') store.setActiveTool('crosshair');
        else useDrawingStore.getState().selectDrawing(null);
        return;
      }

      if (isInput) return;

      if ((event.metaKey || event.ctrlKey) && event.shiftKey) {
        const lower = event.key.toLowerCase();
        if (lower === 'x') {
          event.preventDefault();
          useDrawingStore.getState().clearSymbol(useWorkspaceStore.getState().symbol);
          return;
        }
        if (lower === 'r') {
          event.preventDefault();
          useWorkspaceStore.getState().requestChartViewReset();
          return;
        }
        if (lower === 'f') {
          event.preventDefault();
          useWorkspaceStore.getState().toggleChartPanMode();
          return;
        }
      }

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) useDrawingStore.getState().redo();
        else useDrawingStore.getState().undo();
        return;
      }

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        useDrawingStore.getState().redo();
        return;
      }

      if (event.key === 'Delete' || event.key === 'Backspace') {
        const ds = useDrawingStore.getState();
        if (ds.selectedId) {
          const item = ds.drawings.find((d) => d.id === ds.selectedId);
          if (item && !item.locked && !useWorkspaceStore.getState().drawingsLocked) {
            event.preventDefault();
            ds.deleteDrawing(ds.selectedId);
          }
        }
        return;
      }

      const orderSide = resolveInstantOrderSide(event);
      if (orderSide) {
        event.preventDefault();
        const store = useWorkspaceStore.getState();
        const isBuy = orderSide === 'LONG';
        const replay = useReplayStore.getState();
        if (replay.status === 'active') {
          const rq = getReplaySimulatedQuote();
          if (!rq) return;
          replay.placePaperOrder({
            symbol: replay.symbol,
            side: orderSide,
            orderType: 'MARKET',
            lots: loadTicketLots(),
            entry: isBuy ? rq.ask : rq.bid,
            sl: 0,
            tp: 0,
          });
          return;
        }
        const latest = tickBus.getLatest(store.symbol);
        if (!latest) return;
        store.submitOptimisticOrder({
          symbol: store.symbol,
          side: orderSide,
          lots: loadTicketLots(),
          entry: isBuy ? latest.ask : latest.bid,
          sl: 0,
          tp: 0,
        });
        return;
      }

      const altAction = resolveAltShortcut(event);
      if (altAction) {
        event.preventDefault();
        if (altAction.kind === 'alert') {
          const sym = useWorkspaceStore.getState().symbol;
          const spec = getSymbolSpec(sym);
          const live = tickBus.getLatest(sym)?.bid ?? 0;
          useAlertStore.getState().openCreateAlert(sym, live, spec.precision, live > 0 ? live : null);
        } else {
          useWorkspaceStore.getState().setActiveTool(altAction.tool);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const defaultDockWidth = rightDockTab === 'agent' ? 368 : 304;

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-void">
      <WindowResizeHandles />
      <TerminalHeader />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <ChartTabsBar />

          <div className="flex min-h-0 flex-1 overflow-hidden">
            <DrawingRailView />

            <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
              <div className="relative min-h-0 flex-1 overflow-hidden">
                <ChartView />
              </div>

              {blotterOpen && (
                <PanelResizer
                  onResize={(deltaY) => {
                    const cur = useWorkspaceStore.getState().blotterHeight;
                    setBlotterHeight(cur + deltaY);
                  }}
                  onDoubleClick={() => setBlotterHeight(176)}
                />
              )}

              <BlotterView />
            </main>
          </div>
        </div>

        {rightDockOpen && (
          <PanelResizer
            orientation="vertical"
            onResize={(deltaX) => {
              const maxAllowed = Math.max(300, Math.min(680, window.innerWidth - 360));
              const cur = useWorkspaceStore.getState().rightDockWidth;
              setRightDockWidth(Math.min(maxAllowed, cur + deltaX));
            }}
            onDoubleClick={() => setRightDockWidth(defaultDockWidth)}
          />
        )}

        <aside
          aria-hidden={!rightDockOpen}
          style={{ width: rightDockOpen ? rightDockWidth : 0 }}
          className={
            rightDockOpen
              ? 'flex h-full shrink-0 flex-col overflow-hidden bg-surface opacity-100 transition-opacity duration-150'
              : 'pointer-events-none flex h-full shrink-0 flex-col overflow-hidden bg-surface opacity-0'
          }
        >
          <div style={{ width: rightDockWidth }} className="flex h-full shrink-0 flex-col overflow-hidden">
            <TradeDockView />
          </div>
        </aside>

        <RightSidebarRail />
      </div>
    </div>
  );
}
