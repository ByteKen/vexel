import { useEffect, useState } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { GhostProposalModal } from '@/components/features/agent/ghost-proposal-modal';
import { AlertModal } from '@/components/features/alerts/alert-modal';
import { AlertToastStack } from '@/components/features/alerts/alert-toast-stack';
import { HistoryCalendarModal } from '@/components/features/blotter/history-calendar-modal';
import { NewsCalendarModal } from '@/components/features/blotter/news-calendar-modal';
import { JournalModal } from '@/components/features/journal/journal-modal';
import { ScriptEditorModal } from '@/components/features/script/script-editor-modal';
import { SettingsModal } from '@/components/features/settings/settings-modal';
import { BootSplashOverlay } from '@/components/features/terminal/boot-splash-overlay';
import { CommandPaletteModal } from '@/components/features/terminal/command-palette-modal';
import { ConnectMt5Modal } from '@/components/features/terminal/connect-mt5-modal';
import { IndicatorsModal } from '@/components/features/terminal/indicators-modal';
import { TerminalScreen } from '@/components/features/terminal/terminal-screen';
import { UpdateChangelogModal } from '@/components/features/terminal/update-changelog-modal';
import { EditableContextMenu } from '@/components/shared/editable-context-menu';
import { useAgentBridge } from '@/hooks/use-agent-bridge';
import { useAlertEngine } from '@/hooks/use-alert-engine';
import { useChatWatchEngine } from '@/hooks/use-chat-watch-engine';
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
import { useUpdateStore } from '@/stores/update-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import type { EditableContextMenuState, EditableElement } from '@/components/shared/editable-context-menu';

const NON_TEXT_INPUT_TYPES = new Set([
  'button', 'checkbox', 'color', 'file', 'hidden', 'image', 'radio', 'range', 'reset', 'submit',
]);

export function RootLayout() {
  const symbol = useWorkspaceStore((s) => s.symbol);
  const timeframe = useWorkspaceStore((s) => s.timeframe);
  const [scaleToast, setScaleToast] = useState<string | null>(null);
  const [editableMenu, setEditableMenu] = useState<EditableContextMenuState | null>(null);

  useMarketStream(symbol, timeframe);
  useAgentBridge(symbol, timeframe);
  useAlertEngine();
  useChatWatchEngine();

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
    const onContextMenu = (e: MouseEvent) => {
      if (e.defaultPrevented) return;
      e.preventDefault();
      const editable = resolveEditableContextTarget(e.target);
      setEditableMenu(editable ? { x: e.clientX, y: e.clientY, target: editable } : null);
    };
    window.addEventListener('keydown', onZoomKey);
    window.addEventListener('contextmenu', onContextMenu);
    return () => {
      if (toastTimer !== null) window.clearTimeout(toastTimer);
      unsubScale();
      window.removeEventListener('keydown', onZoomKey);
      window.removeEventListener('contextmenu', onContextMenu);
    };
  }, []);

  useEffect(() => {
    void mt5Client.setCloseToTray(loadCloseToTray()).catch(() => {});
    const updates = useUpdateStore.getState();
    void updates.initRuntimeVersions().then(() => {
      if (isTauriRuntime()) void useUpdateStore.getState().checkForUpdates('boot');
    });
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
        ghostSetupVisible: s.ghostSetupVisible,
        magnetSnap: s.magnetSnap, drawingsLocked: s.drawingsLocked, drawingsVisible: s.drawingsVisible,
        rightDockTab: s.rightDockTab, rightDockOpen: s.rightDockOpen, rightDockWidth: s.rightDockWidth,
        blotterTab: s.blotterTab, blotterOpen: s.blotterOpen, blotterHeight: s.blotterHeight,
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
        <TerminalScreen />

        <ConnectMt5Modal />
        <CommandPaletteModal />
        <IndicatorsModal />
        <SettingsModal />
        <HistoryCalendarModal />
        <NewsCalendarModal />
        <JournalModal />
        <ScriptEditorModal />
        <AlertModal />
        <GhostProposalModal />
        <AlertToastStack />
        <UpdateChangelogModal />
        <BootSplashOverlay />

        <AnimatePresence>
          {editableMenu && (
            <EditableContextMenu
              menu={editableMenu}
              onClose={() => setEditableMenu(null)}
            />
          )}
        </AnimatePresence>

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

function resolveEditableContextTarget(target: EventTarget | null): EditableElement | null {
  const el = target instanceof Element ? target : target instanceof Node ? target.parentElement : null;
  const editable = el?.closest('textarea, input');
  if (editable instanceof HTMLTextAreaElement && !editable.disabled) return editable;
  if (editable instanceof HTMLInputElement && !editable.disabled && !NON_TEXT_INPUT_TYPES.has(editable.type)) {
    return editable;
  }
  return null;
}
