import { useCallback, useEffect, useRef, useState } from 'react';
import { setNativeWindowMode } from '@/components/shared/window-controls';
import { extractErrorMessage, isTauriRuntime, mt5Client } from '@/lib/bridge/mt5-client';
import { acceptLegalConsent, hasAcceptedLegalConsent } from '@/lib/persistence/legal-consent-storage';
import {
  loadAutoBootMt5, loadSavedMt5Accounts, parseLoginFromLabel,
  pickBootAccount, recordSavedMt5Account, sanitizeMt5Transport,
} from '@/lib/persistence/mt5-accounts-storage';
import { defaultMt5Transport, mt5ScanNotice } from '@/lib/platform';
import { useUpdateStore } from '@/stores/update-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import type { Mt5AccountProfile, Mt5TerminalInfo } from '@/lib/market/market.types';
import type { BootSplashStage } from './boot-liquid-canvas';

export const PREVIEW_SPLASH_EVENT = 'vexel:preview-splash';

export function dispatchSplashPreview(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(PREVIEW_SPLASH_EVENT));
}

export function useBootSplash() {
  const bridge = useWorkspaceStore((s) => s.bridge);
  const setConnectModalOpen = useWorkspaceStore((s) => s.setConnectModalOpen);
  const saveMt5Profile = useWorkspaceStore((s) => s.saveMt5Profile);
  const appendLog = useWorkspaceStore((s) => s.appendBridgeLog);

  const [needsConsent, setNeedsConsent] = useState(() => !hasAcceptedLegalConsent());
  const [visible, setVisible] = useState(() => !hasAcceptedLegalConsent() || (isTauriRuntime() && loadAutoBootMt5()));
  const [previewMode, setPreviewMode] = useState(false);
  const [stage, setStage] = useState<BootSplashStage>(() => (hasAcceptedLegalConsent() ? 'detecting' : 'welcome'));
  const [targetLabel, setTargetLabel] = useState<string | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);
  const [slowBoot, setSlowBoot] = useState(false);
  const [manualPath, setManualPath] = useState('');
  const [scanningFolder, setScanningFolder] = useState(false);
  const [scanNotice, setScanNotice] = useState<string | null>(null);
  const [locatedTerminals, setLocatedTerminals] = useState<Mt5TerminalInfo[]>([]);
  const startedRef = useRef(false);
  const windowExpandedRef = useRef(false);
  const previewTimersRef = useRef<number[]>([]);
  const stageRef = useRef<BootSplashStage>(stage);
  stageRef.current = stage;

  const clearPreviewTimers = useCallback(() => {
    for (const id of previewTimersRef.current) window.clearTimeout(id);
    previewTimersRef.current = [];
  }, []);

  const expandWindow = useCallback(() => {
    if (isTauriRuntime() && !windowExpandedRef.current) {
      windowExpandedRef.current = true;
      void setNativeWindowMode('terminal');
    }
  }, []);

  const dismiss = useCallback(() => {
    clearPreviewTimers(); setPreviewMode(false); setVisible(false);
  }, [clearPreviewTimers]);

  const continueWithoutMt5 = useCallback(() => {
    clearPreviewTimers();
    setPreviewMode(false); setBootError(null); setSlowBoot(false);
    appendLog('INFO', 'Skipped MT5 auto-boot — workspace ready for offline charts or external MT5 (TCP 127.0.0.1:7410).');
    if (!previewMode) expandWindow();
    setVisible(false);
  }, [appendLog, clearPreviewTimers, expandWindow, previewMode]);

  const openLocateStage = useCallback(() => {
    setBootError(null); setSlowBoot(false); setStage('locate');
    setScanNotice((prev) => prev ?? mt5ScanNotice());
  }, []);

  const bootProfile = useCallback(async (target: Mt5AccountProfile) => {
    setBootError(null); setSlowBoot(false);
    saveMt5Profile(target);
    setTargetLabel(`#${target.login} · ${target.server}`);
    setStage('launching');
    appendLog('INFO', `Auto-booting MT5 #${target.login} (${target.server}) hidden in background…`);
    await mt5Client.connectAccount(target, undefined, { updateAutostart: false });
    setStage('handshake');
  }, [appendLog, saveMt5Profile]);

  const startAutoBoot = useCallback(async () => {
    setBootError(null); setSlowBoot(false); setScanNotice(null); setLocatedTerminals([]);
    setStage('detecting');
    try {
      const tel = await mt5Client.getTelemetry();
      const staleEa = Boolean(tel?.connected && tel.bundledEaVersion && tel.eaVersion !== tel.bundledEaVersion);
      if (tel?.connected && !staleEa) { setVisible(false); return; }
      const terminals = await mt5Client.detectTerminals();
      if (terminals.length === 0) {
        if (tel?.connected) { setVisible(false); return; }
        setStage('locate'); setScanNotice(mt5ScanNotice()); return;
      }
      const target = pickBootAccount(loadSavedMt5Accounts(), terminals);
      if (!target) {
        const first = terminals[0];
        if (!first.eaInstalled) await mt5Client.installEa(first.executablePath).catch(() => {});
        const cur = useWorkspaceStore.getState().mt5Profile;
        saveMt5Profile({ ...cur, terminalPath: first.executablePath, isolatedPortable: Boolean(first.isPortable), transport: defaultMt5Transport() });
        setVisible(false); setConnectModalOpen(true); return;
      }
      if (staleEa) appendLog('INFO', `Upgrading VexelBridge EA v${tel?.eaVersion ?? '?'} → v${tel?.bundledEaVersion}…`);
      await bootProfile(target);
    } catch (err) { setBootError(extractErrorMessage(err)); setStage('error'); }
  }, [appendLog, bootProfile, saveMt5Profile, setConnectModalOpen]);

  const acceptConsent = useCallback(() => {
    if (previewMode) { setStage('detecting'); return; }
    acceptLegalConsent();
    setNeedsConsent(false);
    if (isTauriRuntime() && loadAutoBootMt5()) {
      startedRef.current = true;
      void startAutoBoot();
    } else {
      expandWindow();
      setVisible(false);
    }
  }, [expandWindow, previewMode, startAutoBoot]);

  const runPreviewSequence = useCallback(() => {
    clearPreviewTimers();
    setPreviewMode(true); setBootError(null); setSlowBoot(false);
    setScanNotice(null); setLocatedTerminals([]); setManualPath('');
    setStage('detecting'); setVisible(true);
    previewTimersRef.current = [
      window.setTimeout(() => setStage('launching'), 1400),
      window.setTimeout(() => setStage('handshake'), 3200),
      window.setTimeout(() => setStage('ready'), 5200),
    ];
  }, [clearPreviewTimers]);

  useEffect(() => {
    window.addEventListener(PREVIEW_SPLASH_EVENT, runPreviewSequence);
    return () => { window.removeEventListener(PREVIEW_SPLASH_EVENT, runPreviewSequence); clearPreviewTimers(); };
  }, [runPreviewSequence, clearPreviewTimers]);

  useEffect(() => {
    if (!bridge.connected) return;
    const login = parseLoginFromLabel(bridge.accountLabel);
    const server = bridge.serverName;
    if (!login || !server || server === 'MT5 offline') return;
    const profile = useWorkspaceStore.getState().mt5Profile;
    recordSavedMt5Account({
      login, server, terminalPath: profile.terminalPath,
      transport: sanitizeMt5Transport(bridge.transport),
      isolatedPortable: profile.isolatedPortable,
    });
  }, [bridge.connected, bridge.accountLabel, bridge.serverName, bridge.transport]);

  const scanManualFolder = useCallback(async (rawPath: string) => {
    const trimmed = rawPath.trim();
    if (!trimmed) return;
    setManualPath(trimmed);
    if (!isTauriRuntime()) { setScanNotice('Folder scan runs in the desktop app.'); return; }
    setScanningFolder(true); setScanNotice(null);
    try {
      const found = await mt5Client.scanMt5Folder(trimmed, true);
      setLocatedTerminals(found);
      setScanNotice(found.length === 0
        ? `No terminal64.exe found inside "${trimmed}" (scanned 3 levels deep).`
        : `Found ${found.length} MetaTrader 5 installation${found.length === 1 ? '' : 's'} — folder saved for future launches.`);
    } catch (err) {
      setLocatedTerminals([]); setScanNotice(extractErrorMessage(err));
    } finally { setScanningFolder(false); }
  }, []);

  const browseMt5Folder = useCallback(async () => {
    if (!isTauriRuntime()) { setScanNotice('Native folder picker runs inside the desktop app.'); return; }
    setScanningFolder(true);
    try {
      const picked = await mt5Client.pickMt5Folder();
      if (picked) await scanManualFolder(picked);
    } catch (err) { setScanNotice(extractErrorMessage(err)); }
    finally { setScanningFolder(false); }
  }, [scanManualFolder]);

  const selectLocatedTerminal = useCallback(async (term: Mt5TerminalInfo) => {
    const cur = useWorkspaceStore.getState().mt5Profile;
    const base: Mt5AccountProfile = {
      ...cur, terminalPath: term.executablePath, transport: sanitizeMt5Transport(cur.transport),
      isolatedPortable: Boolean(term.isPortable),
      login: term.savedLogin ?? cur.login, server: term.savedServer ?? cur.server,
    };
    saveMt5Profile(base);
    if (previewMode) { setStage('launching'); return; }
    if (term.savedLogin && term.savedServer) {
      try { await bootProfile({ ...base, login: term.savedLogin, server: term.savedServer, autoStartOnBoot: false }); }
      catch (err) { setBootError(extractErrorMessage(err)); setStage('error'); }
    } else {
      if (!term.eaInstalled) await mt5Client.installEa(term.executablePath).catch(() => {});
      dismiss(); setConnectModalOpen(true);
    }
  }, [bootProfile, dismiss, previewMode, saveMt5Profile, setConnectModalOpen]);

  useEffect(() => {
    if (!visible || previewMode || needsConsent || startedRef.current) return;
    startedRef.current = true; void startAutoBoot();
  }, [visible, previewMode, needsConsent, startAutoBoot]);

  useEffect(() => { useUpdateStore.getState().setSplashActive(visible && !previewMode); }, [visible, previewMode]);

  useEffect(() => {
    if (!isTauriRuntime() || previewMode || windowExpandedRef.current) return;
    if (!visible) expandWindow();
    else if (stage === 'locate' || stage === 'welcome') void setNativeWindowMode('splash_locate');
  }, [visible, previewMode, stage, expandWindow]);

  useEffect(() => {
    if (!visible || previewMode || needsConsent) return;
    if (bridge.connected) {
      setStage('ready');
      const timer = window.setTimeout(() => { expandWindow(); setVisible(false); }, 520);
      return () => window.clearTimeout(timer);
    }
    if (stageRef.current !== 'locate' && bridge.supervisorState === 'ERROR' && bridge.supervisorError) {
      setBootError(bridge.supervisorError); setStage('error');
    }
  }, [visible, previewMode, needsConsent, bridge.connected, bridge.supervisorState, bridge.supervisorError, expandWindow]);

  const isPausedStage = stage === 'welcome' || stage === 'ready' || stage === 'error' || stage === 'locate';
  useEffect(() => {
    if (!visible || previewMode || isPausedStage) return;
    const timer = window.setTimeout(() => setSlowBoot(true), 18_000);
    return () => window.clearTimeout(timer);
  }, [visible, previewMode, isPausedStage]);

  useEffect(() => {
    if (!visible || !previewMode) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') dismiss(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visible, previewMode, dismiss]);

  const selectPreviewStage = useCallback((next: BootSplashStage) => {
    clearPreviewTimers(); setStage(next);
    if (next === 'locate' && locatedTerminals.length === 0) setScanNotice(mt5ScanNotice());
  }, [clearPreviewTimers, locatedTerminals.length]);

  return {
    visible, previewMode, stage, targetLabel, bootError, slowBoot,
    manualPath, setManualPath, scanningFolder, scanNotice, locatedTerminals,
    isUpdating: !previewMode && bridge.supervisorState === 'UPDATING',
    startAutoBoot, acceptConsent, runPreviewSequence, selectPreviewStage, dismiss,
    continueWithoutMt5, openLocateStage, browseMt5Folder, scanManualFolder, selectLocatedTerminal,
    showMt5Window: () => { void mt5Client.showMt5Window(); },
  };
}
