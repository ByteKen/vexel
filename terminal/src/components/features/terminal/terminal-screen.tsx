import { useEffect } from 'react';
import { motion } from 'motion/react';
import { BlotterView } from '@/components/features/blotter/blotter-view';
import { ChartView } from '@/components/features/chart/chart-view';
import { DrawingRailView } from '@/components/features/drawing-rail/drawing-rail-view';
import { TradeDockView } from '@/components/features/trade-dock/trade-dock-view';
import { PanelResizer } from '@/components/ui/panel-resizer';
import { getSymbolSpec } from '@/constants/symbols';
import { tickBus } from '@/lib/market/tick-bus';
import { loadTicketLots } from '@/lib/risk/ticket-storage';
import { useAlertStore } from '@/stores/alert-state';
import { useDrawingStore } from '@/stores/drawing-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { TerminalHeader } from './terminal-header';
import type { DrawingToolId } from '@/lib/market/market.types';

const DOCK_SPRING = { type: 'spring' as const, stiffness: 420, damping: 38, mass: 0.7 };

export function TerminalScreen() {
  const rightDockTab = useWorkspaceStore((s) => s.rightDockTab);
  const blotterOpen = useWorkspaceStore((s) => s.blotterOpen);
  const setBlotterHeight = useWorkspaceStore((s) => s.setBlotterHeight);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT';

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

      if (event.key === 'Escape') {
        const store = useWorkspaceStore.getState();
        const alerts = useAlertStore.getState();
        if (alerts.modal) alerts.closeModal();
        else if (alerts.panelOpen) alerts.setPanelOpen(false);
        else if (store.commandPaletteOpen) store.setCommandPaletteOpen(false);
        else if (store.settingsModalOpen) store.closeSettingsModal();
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

      if (event.shiftKey && (event.key === 'B' || event.key === 'S')) {
        event.preventDefault();
        const store = useWorkspaceStore.getState();
        const latest = tickBus.getLatest(store.symbol);
        if (!latest) return;
        const isBuy = event.key === 'B';
        store.submitOptimisticOrder({
          symbol: store.symbol,
          side: isBuy ? 'LONG' : 'SHORT',
          lots: loadTicketLots(),
          entry: isBuy ? latest.ask : latest.bid,
          sl: 0,
          tp: 0,
        });
        return;
      }

      if (event.altKey) {
        const lower = event.key.toLowerCase();
        if (lower === 'a') {
          event.preventDefault();
          const sym = useWorkspaceStore.getState().symbol;
          const spec = getSymbolSpec(sym);
          const live = tickBus.getLatest(sym)?.bid ?? 0;
          useAlertStore.getState().openCreateAlert(sym, live, spec.precision, live > 0 ? live : null);
          return;
        }
        const keyMap: Record<string, DrawingToolId> = {
          t: 'trendline',
          h: 'horizontal',
          j: 'horizontal-ray',
          v: 'vertical',
          c: 'cross-line',
          f: 'fib',
          r: 'rectangle',
          g: 'fvg',
          l: 'long-position',
          s: 'short-position',
          p: 'long-position',
          b: 'brush',
          n: 'text',
        };
        const tool = keyMap[event.key.toLowerCase()];
        if (tool) {
          event.preventDefault();
          useWorkspaceStore.getState().setActiveTool(tool);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const dockWidth = rightDockTab === 'agent' ? 368 : 304;

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-void">
      <TerminalHeader />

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

        <motion.aside
          animate={{ width: dockWidth }}
          transition={DOCK_SPRING}
          className="flex h-full shrink-0 flex-col overflow-hidden border-l border-line bg-surface"
        >
          <TradeDockView />
        </motion.aside>
      </div>
    </div>
  );
}
