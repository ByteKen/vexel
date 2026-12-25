import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { mt5Client } from '@/lib/bridge/mt5-client';
import { loadAutoBootMt5, loadCloseToTray } from '@/lib/persistence/mt5-accounts-storage';
import { loadUiScale, subscribeUiScale } from '@/lib/persistence/ui-scale-storage';
import { useAgentStore } from '@/stores/agent-state';
import { useChartAppearanceStore } from '@/stores/chart-appearance-state';
import { useChatStore } from '@/stores/chat-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import {
  captureSettingsSnapshot,
  diffSettingsSnapshot,
  pickEditableChatConfig,
  pickEditableMcpTriggers,
  restoreSettingsSnapshot,
} from './settings-snapshot-utils';
import type { SettingsSnapshot } from './settings-snapshot-utils';

/** Tracks Settings changes against the pre-open snapshot and coordinates Save / Discard confirmation. */
export function useSettingsSession(open: boolean, closeSettingsModal: () => void) {
  const appearance = useChartAppearanceStore((s) => s.appearance);
  const chartPanMode = useWorkspaceStore((s) => s.chartPanMode);
  const chatConfig = useChatStore((s) => s.config);
  const chatHydrated = useChatStore((s) => s.hydrated);
  const mcpConfig = useAgentStore((s) => s.telemetry.config);

  const [baseline, setBaseline] = useState<SettingsSnapshot | null>(null);
  const [uiScale, setUiScale] = useState(() => loadUiScale());
  const [autoBootMt5, setAutoBootMt5] = useState(() => loadAutoBootMt5());
  const [closeToTray, setCloseToTray] = useState(() => loadCloseToTray());
  const [autostart, setAutostart] = useState<boolean | null>(null);
  const [shellRevision, setShellRevision] = useState(0);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const autostartTouchedRef = useRef(false);
  const chatHydratedSyncedRef = useRef(false);
  const savedTimerRef = useRef<number | null>(null);

  const clearSavedTimer = useCallback(() => {
    if (savedTimerRef.current !== null) {
      window.clearTimeout(savedTimerRef.current);
      savedTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!open) {
      clearSavedTimer();
      setBaseline(null);
      setConfirmOpen(false);
      setSavedNotice(false);
      setAutostart(null);
      autostartTouchedRef.current = false;
      chatHydratedSyncedRef.current = false;
      return;
    }

    autostartTouchedRef.current = false;
    chatHydratedSyncedRef.current = useChatStore.getState().hydrated;
    const snap = captureSettingsSnapshot(null);
    setBaseline(snap);
    setUiScale(snap.uiScale);
    setAutoBootMt5(snap.autoBootMt5);
    setCloseToTray(snap.closeToTray);
    setAutostart(null);
    setConfirmOpen(false);
    setSavedNotice(false);

    let active = true;
    if (mt5Client.isNative()) {
      void mt5Client.getAutostart().then((val) => {
        if (!active || autostartTouchedRef.current) return;
        setAutostart(val);
        setBaseline((prev) => (prev ? { ...prev, autostart: val } : prev));
      }).catch(() => {});
    }

    const unsubScale = subscribeUiScale((next) => setUiScale(next));
    return () => {
      active = false;
      unsubScale();
      clearSavedTimer();
    };
  }, [open, clearSavedTimer]);

  // If AI chat config hydrates from SQLite after opening Settings, update baseline so hydration isn't marked dirty.
  useEffect(() => {
    if (!open || !chatHydrated || chatHydratedSyncedRef.current) return;
    chatHydratedSyncedRef.current = true;
    const hydratedChat = pickEditableChatConfig(useChatStore.getState().config);
    setBaseline((prev) => (prev ? { ...prev, chatConfig: hydratedChat } : prev));
  }, [open, chatHydrated]);

  const currentSnapshot = useMemo<SettingsSnapshot>(() => ({
    appearance,
    chartPanMode,
    uiScale,
    autoBootMt5,
    closeToTray,
    autostart,
    chatConfig: pickEditableChatConfig(chatConfig),
    mcpTriggers: pickEditableMcpTriggers(mcpConfig),
  }), [appearance, chartPanMode, uiScale, autoBootMt5, closeToTray, autostart, chatConfig, mcpConfig]);

  const changedSections = useMemo(
    () => (baseline ? diffSettingsSnapshot(baseline, currentSnapshot) : []),
    [baseline, currentSnapshot],
  );
  const isDirty = changedSections.length > 0;

  useEffect(() => {
    if (isDirty) {
      clearSavedTimer();
      setSavedNotice(false);
    }
  }, [isDirty, clearSavedTimer]);

  const handleShellPrefChange = useCallback((nextAutostart?: boolean) => {
    setAutoBootMt5(loadAutoBootMt5());
    setCloseToTray(loadCloseToTray());
    if (nextAutostart !== undefined) {
      autostartTouchedRef.current = true;
      setBaseline((prev) =>
        prev && prev.autostart === null ? { ...prev, autostart: !nextAutostart } : prev,
      );
      setAutostart(nextAutostart);
    }
  }, []);

  const handleSave = useCallback((closeAfter: boolean) => {
    setBaseline(currentSnapshot);
    setConfirmOpen(false);
    if (closeAfter) {
      closeSettingsModal();
      return;
    }
    clearSavedTimer();
    setSavedNotice(true);
    savedTimerRef.current = window.setTimeout(() => {
      savedTimerRef.current = null;
      setSavedNotice(false);
    }, 2000);
  }, [currentSnapshot, closeSettingsModal, clearSavedTimer]);

  const handleDiscard = useCallback(async (closeAfter: boolean) => {
    if (baseline) {
      await restoreSettingsSnapshot(baseline, currentSnapshot);
      setUiScale(baseline.uiScale);
      setAutoBootMt5(baseline.autoBootMt5);
      setCloseToTray(baseline.closeToTray);
      setAutostart(baseline.autostart);
      autostartTouchedRef.current = false;
      setShellRevision((v) => v + 1);
    }
    setConfirmOpen(false);
    if (closeAfter) closeSettingsModal();
  }, [baseline, currentSnapshot, closeSettingsModal]);

  const requestClose = useCallback((): boolean => {
    if (isDirty) {
      setConfirmOpen(true);
      return false;
    }
    closeSettingsModal();
    return true;
  }, [isDirty, closeSettingsModal]);

  return {
    changedSections,
    isDirty,
    confirmOpen,
    setConfirmOpen,
    savedNotice,
    shellRevision,
    handleShellPrefChange,
    handleSave,
    handleDiscard,
    requestClose,
  };
}
