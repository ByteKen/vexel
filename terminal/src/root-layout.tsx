import { useEffect, useState } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { HistoryCalendarModal } from '@/components/features/blotter/history-calendar-modal';
import { BridgeStudioScreen } from '@/components/features/bridge-studio/bridge-studio-screen';
import { BootSplashOverlay } from '@/components/features/terminal/boot-splash-overlay';
import { CommandPaletteModal } from '@/components/features/terminal/command-palette-modal';
import { ConnectMt5Modal } from '@/components/features/terminal/connect-mt5-modal';
import { TerminalScreen } from '@/components/features/terminal/terminal-screen';
import { useAgentBridge } from '@/hooks/use-agent-bridge';
import { useMarketStream } from '@/hooks/use-market-stream';
import { isTauriRuntime, mt5Client } from '@/lib/bridge/mt5-client';
import { saveWorkspacePrefs } from '@/lib/persistence/chart-state-storage';
import { loadCloseToTray } from '@/lib/persistence/mt5-accounts-storage';
import {
  applyUiScale,
  formatUiScalePct,
  loadUiScale,
  stepUiScale,
  subscribeUiScale,
  UI_SCALE_DEFAULT,
} from '@/lib/persistence/ui-scale-storage';
import { workspaceStorage } from '@/lib/persistence/workspace-storage';
import { useDrawingStore } from '@/stores/drawing-state';
import { useWorkspaceStore } from '@/stores/workspace-state';

const VIEW_TRANSITION = { duration: 0.16, ease: [0.22, 1, 0.36, 1] as const };

export function RootLayout() {
  const view = useWorkspaceStore((s) => s.view);
  const symbol = useWorkspaceStore((s) => s.symbol);
  const timeframe = useWorkspaceStore((s) => s.timeframe);
  const [scaleToast, setScaleToast] = useState<string | null>(null);

  useMarketStream(symbol, timeframe);
  useAgentBridge(symbol, timeframe);

  useEffect(() => {
    let toastTimer: number | null = null;
    const saved = loadUiScale();
    if (saved !== UI_SCALE_DEFAULT) applyUiScale(saved, 'boot');
    const unsubScale = subscribeUiScale((next, source) => {
      if (source !== 'user') return;
      setScaleToast(formatUiScalePct(next));
      if (toastTimer !== null) window.clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => { setScaleToast(null); toastTimer = null; }, 1200);
    });
    const onZoomKey = (e: KeyboardEvent) => {
      if (!isTauriRuntime() || !(e.ctrlKey || e.metaKey) || e.altKey) return;
      if (e.key === '=' || e.key === '+' || e.code === 'NumpadAdd') {
        e.preventDefault(); applyUiScale(stepUiScale(loadUiScale(), 1));
      } else if (e.key === '-' || e.key === '_' || e.code === 'NumpadSubtract') {
        e.preventDefault(); applyUiScale(stepUiScale(loadUiScale(), -1));
      } else if (e.key === '0' || e.code === 'Numpad0') {
        e.preventDefault(); applyUiScale(UI_SCALE_DEFAULT);
      }
    };
    window.addEventListener('keydown', onZoomKey);
    return () => {
      if (toastTimer !== null) window.clearTimeout(toastTimer);
      unsubScale();
      window.removeEventListener('keydown', onZoomKey);
    };
  }, []);

  useEffect(() => {
    void mt5Client.setCloseToTray(loadCloseToTray()).catch(() => {});
    void workspaceStorage.load().then((snap) => {
      useDrawingStore.getState().hydrate(snap?.drawings);
      if (snap) {
        useWorkspaceStore.getState().hydrateRecords(snap.history, snap.journal);
      }
    });
    let prevKey = '';
    let saveTimer: number | null = null;
    const unsub = useWorkspaceStore.subscribe((s) => {
      const prefs = {
        symbol: s.symbol, timeframe: s.timeframe, chartPanMode: s.chartPanMode,
        showEma: s.showEma, showVwap: s.showVwap, showVolume: s.showVolume,
        agentOverlayOn: s.agentOverlayOn, ghostSetupVisible: s.ghostSetupVisible,
        magnetSnap: s.magnetSnap, drawingsLocked: s.drawingsLocked, drawingsVisible: s.drawingsVisible,
        rightDockTab: s.rightDockTab, blotterTab: s.blotterTab, blotterOpen: s.blotterOpen, blotterHeight: s.blotterHeight,
      };
      const key = JSON.stringify(prefs);
      if (key !== prevKey) {
        prevKey = key;
        if (saveTimer !== null) window.clearTimeout(saveTimer);
        saveTimer = window.setTimeout(() => {
          saveTimer = null;
          saveWorkspacePrefs(prefs);
        }, 250);
      }
    });
    return () => {
      if (saveTimer !== null) window.clearTimeout(saveTimer);
      unsub();
    };
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <div className="h-screen w-screen overflow-hidden bg-surface text-ink">
        <AnimatePresence mode="wait" initial={false}>
          {view === 'terminal' ? (
            <motion.div
              key="terminal"
              initial={{ opacity: 0.94 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0.94 }}
              transition={VIEW_TRANSITION}
              className="h-full w-full"
            >
              <TerminalScreen />
            </motion.div>
          ) : (
            <motion.div
              key="bridge-studio"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 4 }}
              transition={VIEW_TRANSITION}
              className="h-full w-full"
            >
              <BridgeStudioScreen />
            </motion.div>
          )}
        </AnimatePresence>

        <ConnectMt5Modal />
        <CommandPaletteModal />
        <HistoryCalendarModal />
        <BootSplashOverlay />

        <AnimatePresence>
          {scaleToast && (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
              transition={{ duration: 0.14 }}
              className="pointer-events-none fixed bottom-10 right-4 z-[70] rounded-[5px] border border-line-focus bg-black/95 px-3 py-1.5 font-num text-[11px] font-medium text-ink shadow-xl"
            >
              UI Scale · {scaleToast}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
