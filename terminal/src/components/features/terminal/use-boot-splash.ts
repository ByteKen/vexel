import { useCallback, useEffect, useRef, useState } from 'react';
import { extractErrorMessage, isTauriRuntime, mt5Client } from '@/lib/bridge/mt5-client';
import {
  loadAutoBootMt5,
  loadSavedMt5Accounts,
  parseLoginFromLabel,
  pickBootAccount,
  recordSavedMt5Account,
} from '@/lib/persistence/mt5-accounts-storage';
import { useWorkspaceStore } from '@/stores/workspace-state';
import type { Mt5AccountProfile, Mt5TerminalInfo } from '@/lib/market/market.types';
import type { BootPhysicsStage } from './boot-physics-engine';

export const PREVIEW_SPLASH_EVENT = 'vexel:preview-splash';

export function dispatchSplashPreview(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(PREVIEW_SPLASH_EVENT));
}

export function useBootSplash() {
  const bridge = useWorkspaceStore((s) => s.bridge);
  const setConnectModalOpen = useWorkspaceStore((s) => s.setConnectModalOpen);
  const saveMt5Profile = useWorkspaceStore((s) => s.saveMt5Profile);
  const appendLog = useWorkspaceStore((s) => s.appendBridgeLog);

  const [visible, setVisible] = useState(() => isTauriRuntime() && loadAutoBootMt5());
  const [previewMode, setPreviewMode] = useState(false);
  const [stage, setStage] = useState<BootPhysicsStage>('detecting');
  const [targetLabel, setTargetLabel] = useState<string | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);
  const [slowBoot, setSlowBoot] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [canvasKey, setCanvasKey] = useState(0);
  const [manualPath, setManualPath] = useState('');
  const [scanningFolder, setScanningFolder] = useState(false);
  const [scanNotice, setScanNotice] = useState<string | null>(null);
  const [locatedTerminals, setLocatedTerminals] = useState<Mt5TerminalInfo[]>([]);
  const startedRef = useRef(false);
  const previewTimersRef = useRef<number[]>([]);

  const clearPreviewTimers = useCallback(() => {
    for (const id of previewTimersRef.current) window.clearTimeout(id);
    previewTimersRef.current = [];
  }, []);

  const dismiss = useCallback(() => {
    clearPreviewTimers();
    setPreviewMode(false);
    setVisible(false);
  }, [clearPreviewTimers]);

  const bootProfile = useCallback(async (target: Mt5AccountProfile) => {
    setBootError(null);
    setSlowBoot(false);
    setTargetLabel(`#${target.login} · ${target.server}`);
    setStage('launching');
    appendLog('INFO', `Auto-booting MT5 #${target.login} (${target.server}) hidden in background…`);
    await mt5Client.connectAccount(target, undefined, { updateAutostart: false });
    setStage('handshake');
  }, [appendLog]);

  const runPreviewSequence = useCallback(() => {
    clearPreviewTimers();
    setPreviewMode(true); setBootError(null); setSlowBoot(false);
    setScanNotice(null); setLocatedTerminals([]); setManualPath('');
    setElapsedSec(0); setStage('detecting'); setCanvasKey((k) => k + 1); setVisible(true);
    previewTimersRef.current = [
      window.setTimeout(() => setStage('launching'), 1400),
      window.setTimeout(() => setStage('handshake'), 3200),
      window.setTimeout(() => setStage('ready'), 5500),
    ];
  }, [clearPreviewTimers]);

  useEffect(() => {
    window.addEventListener(PREVIEW_SPLASH_EVENT, runPreviewSequence);
    return () => { window.removeEventListener(PREVIEW_SPLASH_EVENT, runPreviewSequence); clearPreviewTimers(); };
  }, [runPreviewSequence, clearPreviewTimers]);

  // Persist every live connected MT5 session for 1-click multi-account switching
  useEffect(() => {
    if (!bridge.connected) return;
    const login = parseLoginFromLabel(bridge.accountLabel);
    const server = bridge.serverName;
    if (!login || !server || server === 'MT5 offline') return;
    const profile = useWorkspaceStore.getState().mt5Profile;
    recordSavedMt5Account({
      login, server, terminalPath: profile.terminalPath,
      transport: bridge.transport === 'LOCAL_TCP' ? 'LOCAL_TCP' : 'NAMED_PIPE',
      isolatedPortable: profile.isolatedPortable,
    });
  }, [bridge.connected, bridge.accountLabel, bridge.serverName, bridge.transport]);

  const startAutoBoot = useCallback(async () => {
    setBootError(null); setSlowBoot(false); setScanNotice(null); setLocatedTerminals([]);
    setElapsedSec(0); setStage('detecting');
    try {
      const tel = await mt5Client.getTelemetry();
      if (tel?.connected) { setVisible(false); return; }
      const terminals = await mt5Client.detectTerminals();
      if (terminals.length === 0) {
        setStage('locate');
        setScanNotice('Checked Program Files, MetaQuotes AppData, and Windows Registry — point VEXEL to your MT5 folder below.');
        return;
      }
      const target = pickBootAccount(loadSavedMt5Accounts(), terminals);
      if (!target) {
        const first = terminals[0];
        const cur = useWorkspaceStore.getState().mt5Profile;
        saveMt5Profile({ ...cur, terminalPath: first.executablePath, isolatedPortable: Boolean(first.isPortable) });
        setVisible(false);
        setConnectModalOpen(true);
        return;
      }
      await bootProfile(target);
    } catch (err) {
      setBootError(extractErrorMessage(err));
      setStage('error');
    }
  }, [bootProfile, saveMt5Profile, setConnectModalOpen]);

  const scanManualFolder = useCallback(async (rawPath: string) => {
    const trimmed = rawPath.trim();
    if (!trimmed) return;
    setManualPath(trimmed);
    if (!isTauriRuntime()) {
      setScanNotice('Folder scan runs in the Windows desktop app.');
      return;
    }
    setScanningFolder(true); setScanNotice(null);
    try {
      const found = await mt5Client.scanMt5Folder(trimmed, true);
      setLocatedTerminals(found);
      if (found.length === 0) {
        setScanNotice(`No terminal64.exe found inside "${trimmed}" (scanned 3 levels deep).`);
      } else {
        setScanNotice(`Found ${found.length} MetaTrader 5 installation${found.length === 1 ? '' : 's'} — folder saved for future launches.`);
      }
    } catch (err) {
      setLocatedTerminals([]);
      setScanNotice(extractErrorMessage(err));
    } finally {
      setScanningFolder(false);
    }
  }, []);

  const browseMt5Folder = useCallback(async () => {
    if (!isTauriRuntime()) { setScanNotice('Native Windows folder picker runs inside the desktop app.'); return; }
    setScanningFolder(true);
    try {
      const picked = await mt5Client.pickMt5Folder();
      if (picked) await scanManualFolder(picked);
    } catch (err) {
      setScanNotice(extractErrorMessage(err));
    } finally {
      setScanningFolder(false);
    }
  }, [scanManualFolder]);

  const selectLocatedTerminal = useCallback(async (term: Mt5TerminalInfo) => {
    const cur = useWorkspaceStore.getState().mt5Profile;
    const base: Mt5AccountProfile = {
      ...cur, terminalPath: term.executablePath, isolatedPortable: Boolean(term.isPortable),
      login: term.savedLogin ?? cur.login, server: term.savedServer ?? cur.server,
    };
    saveMt5Profile(base);
    if (previewMode) { setStage('launching'); return; }
    if (term.savedLogin && term.savedServer) {
      try {
        await bootProfile({ ...base, login: term.savedLogin, server: term.savedServer, autoStartOnBoot: false });
      } catch (err) {
        setBootError(extractErrorMessage(err));
        setStage('error');
      }
    } else {
      dismiss();
      setConnectModalOpen(true);
    }
  }, [bootProfile, dismiss, previewMode, saveMt5Profile, setConnectModalOpen]);

  useEffect(() => {
    if (!visible || previewMode || startedRef.current) return;
    startedRef.current = true;
    void startAutoBoot();
  }, [visible, previewMode, startAutoBoot]);

  useEffect(() => {
    if (!visible || previewMode) return;
    if (bridge.connected) {
      setStage('ready');
      const timer = window.setTimeout(() => setVisible(false), 520);
      return () => window.clearTimeout(timer);
    }
    if (bridge.supervisorState === 'ERROR' && bridge.supervisorError) {
      setBootError(bridge.supervisorError);
      setStage('error');
    }
  }, [visible, previewMode, bridge.connected, bridge.supervisorState, bridge.supervisorError]);

  const isPausedClock = stage === 'ready' || stage === 'error' || stage === 'locate';
  useEffect(() => {
    if (!visible || isPausedClock) return;
    const t0 = performance.now();
    const tick = window.setInterval(() => setElapsedSec((performance.now() - t0) / 1000), 100);
    return () => window.clearInterval(tick);
  }, [visible, canvasKey, isPausedClock]);

  useEffect(() => {
    if (!visible || previewMode || isPausedClock) return;
    const timer = window.setTimeout(() => setSlowBoot(true), 18_000);
    return () => window.clearTimeout(timer);
  }, [visible, previewMode, isPausedClock]);

  useEffect(() => {
    if (!visible || !previewMode) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') dismiss(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visible, previewMode, dismiss]);

  const selectPreviewStage = useCallback((next: BootPhysicsStage) => {
    clearPreviewTimers();
    setStage(next);
    if (next === 'locate' && locatedTerminals.length === 0) {
      setScanNotice('Checked Program Files, MetaQuotes AppData, and Windows Registry — pick any MT5 folder to scan.');
    }
  }, [clearPreviewTimers, locatedTerminals.length]);

  return {
    visible, previewMode, stage, targetLabel, bootError, slowBoot, elapsedSec, canvasKey,
    manualPath, setManualPath, scanningFolder, scanNotice, locatedTerminals,
    isUpdating: !previewMode && bridge.supervisorState === 'UPDATING',
    startAutoBoot, runPreviewSequence, selectPreviewStage, dismiss,
    browseMt5Folder, scanManualFolder, selectLocatedTerminal,
    openSwitchAccount: () => { dismiss(); setConnectModalOpen(true); },
    showMt5Window: () => { void mt5Client.showMt5Window(); },
  };
}
