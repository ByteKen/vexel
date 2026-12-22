import { useCallback, useEffect, useRef, useState } from 'react';
import { ExternalLink, Plus } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { clearMarketDatasets } from '@/hooks/use-market-stream';
import { extractErrorMessage, mt5Client } from '@/lib/bridge/mt5-client';
import {
  deleteSavedMt5Account, loadSavedMt5Accounts, mergeDetectedAccounts,
  parseLoginFromLabel, reconcileDetectedTerminalForm, recordSavedMt5Account,
  sanitizeMt5TerminalPath, sanitizeMt5Transport,
} from '@/lib/persistence/mt5-accounts-storage';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { ConnectMt5Header } from './connect-mt5-header';
import { Mt5AccountFormView } from './mt5-account-form-view';
import { SavedAccountsList } from './saved-accounts-list';
import type { Mt5AccountProfile, Mt5TerminalInfo } from '@/lib/market/market.types';
import type { SavedMt5Account } from '@/lib/persistence/mt5-accounts-storage';
import type { ConnectModalViewMode } from './connect-mt5-header';

export function ConnectMt5Modal() {
  const open = useWorkspaceStore((s) => s.connectModalOpen);
  const saved = useWorkspaceStore((s) => s.mt5Profile);
  const bridge = useWorkspaceStore((s) => s.bridge);
  const balance = useWorkspaceStore((s) => s.balance);
  const setOpen = useWorkspaceStore((s) => s.setConnectModalOpen);
  const saveProfile = useWorkspaceStore((s) => s.saveMt5Profile);
  const appendLog = useWorkspaceStore((s) => s.appendBridgeLog);

  const [form, setForm] = useState<Mt5AccountProfile>(saved);
  const [password, setPassword] = useState('');
  const [accounts, setAccounts] = useState<SavedMt5Account[]>(() => loadSavedMt5Accounts());
  const [viewMode, setViewMode] = useState<ConnectModalViewMode>(() => (bridge.connected || loadSavedMt5Accounts().length > 0 ? 'picker' : 'add'));
  const [terminals, setTerminals] = useState<Mt5TerminalInfo[]>([]);
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [switchingKey, setSwitchingKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const userChoseFormRef = useRef(false);
  const loginInputRef = useRef<HTMLInputElement>(null);
  const serverInputRef = useRef<HTMLInputElement>(null);
  const activeLogin = bridge.connected ? parseLoginFromLabel(bridge.accountLabel) : '';

  const scanTerminals = useCallback(async (hydrateEmpty: boolean) => {
    setScanning(true);
    try {
      const list = await mt5Client.detectTerminals();
      setTerminals(list);
      const merged = mergeDetectedAccounts(
        list, { connected: bridge.connected, login: activeLogin, server: bridge.serverName, transport: bridge.transport },
        { terminalPath: saved.terminalPath, isolatedPortable: saved.isolatedPortable },
      );
      setAccounts(merged);
      if (hydrateEmpty && merged.length > 0 && !userChoseFormRef.current) setViewMode('picker');
      setForm((f) => reconcileDetectedTerminalForm(f, list, hydrateEmpty));
    } finally {
      setScanning(false);
    }
  }, [bridge.connected, activeLogin, bridge.serverName, bridge.transport, saved.terminalPath, saved.isolatedPortable]);

  useEffect(() => {
    if (!open) return;
    const loaded = loadSavedMt5Accounts();
    userChoseFormRef.current = false;
    setFeedback(null); setSwitchingKey(null); setPassword('');
    setAccounts(loaded);
    setViewMode(bridge.connected || loaded.length > 0 ? 'picker' : 'add');
    setForm((f) => ({
      ...f,
      terminalPath: sanitizeMt5TerminalPath(saved.terminalPath) || sanitizeMt5TerminalPath(f.terminalPath),
      transport: sanitizeMt5Transport(saved.transport || f.transport),
      isolatedPortable: saved.isolatedPortable,
      wineRunnerPath: saved.wineRunnerPath ?? f.wineRunnerPath,
    }));
    void scanTerminals(true);
  }, [open, bridge.connected, saved.terminalPath, saved.transport, saved.isolatedPortable, scanTerminals]);

  const activeTerminal = terminals.find((t) => t.executablePath === form.terminalPath) ?? terminals[0];
  const formMatchesLive = bridge.connected && form.login.trim() === activeLogin && form.server.trim().toLowerCase() === bridge.serverName.toLowerCase();
  const hasVaultedMatch = accounts.some((a) => a.login === form.login.trim() && a.server.toLowerCase() === form.server.trim().toLowerCase());

  const runConnect = async (target: Mt5AccountProfile, pwd: string, forceReconnect: boolean) => {
    setBusy(true); setFeedback(null);
    try {
      if (bridge.connected) clearMarketDatasets();
      const st = await mt5Client.connectAccount(target, pwd, { forceReconnect, updateAutostart: false });
      if (target.login.trim() && target.server.trim()) {
        setAccounts(recordSavedMt5Account({ login: target.login, server: target.server, terminalPath: target.terminalPath, transport: target.transport, isolatedPortable: target.isolatedPortable, wineRunnerPath: target.wineRunnerPath }));
      }
      setPassword(''); saveProfile(target);
      appendLog('INFO', `MT5 → #${target.login || 'saved'} (${target.server}) · ${st.state}`);
    } catch (err) { setFeedback(extractErrorMessage(err)); }
    finally { setBusy(false); setSwitchingKey(null); }
  };

  const handleBrowseFolder = async () => {
    if (!mt5Client.isNative()) return;
    setScanning(true); setFeedback(null);
    try {
      const picked = await mt5Client.pickMt5Folder();
      if (!picked) return;
      const found = await mt5Client.scanMt5Folder(picked, true);
      if (found.length === 0) { setFeedback(`No terminal64.exe found inside "${picked}".`); return; }
      const first = found[0];
      setForm((f) => ({ ...f, terminalPath: first.executablePath, isolatedPortable: Boolean(first.isPortable), login: f.login || first.savedLogin || '', server: f.server || first.savedServer || first.knownServers?.[0] || '' }));
      await scanTerminals(false); setFeedback(`Found ${found.length} MT5 terminal${found.length === 1 ? '' : 's'} — folder saved.`);
    } catch (err) { setFeedback(extractErrorMessage(err)); } finally { setScanning(false); }
  };

  const handleInstallEa = async () => {
    if (!mt5Client.isNative()) { setFeedback('Run the desktop app to install VexelBridge.ex5.'); return; }
    const targetPath = activeTerminal?.executablePath || sanitizeMt5TerminalPath(form.terminalPath);
    if (!targetPath) { setFeedback('Locate your MetaTrader 5 folder first.'); return; }
    setBusy(true);
    try {
      const dst = await mt5Client.installEa(targetPath);
      setFeedback(`Installed EA → ${dst}`); appendLog('INFO', `Installed VexelBridge.ex5 at ${dst}`); await scanTerminals(false);
    } catch (err) { setFeedback(extractErrorMessage(err)); } finally { setBusy(false); }
  };

  const handleSwitchSaved = (acct: SavedMt5Account) => {
    setSwitchingKey(acct.key);
    const target: Mt5AccountProfile = { login: acct.login, server: acct.server, terminalPath: sanitizeMt5TerminalPath(acct.terminalPath) || activeTerminal?.executablePath || sanitizeMt5TerminalPath(saved.terminalPath), transport: sanitizeMt5Transport(acct.transport), autoStartOnBoot: saved.autoStartOnBoot, isolatedPortable: acct.isolatedPortable, wineRunnerPath: acct.wineRunnerPath ?? saved.wineRunnerPath };
    setForm(target); void runConnect(target, '', true);
  };

  const openAddForm = () => {
    userChoseFormRef.current = true; setFeedback(null); setPassword('');
    setForm((f) => ({ ...f, login: '', server: '' })); setViewMode('add');
    requestAnimationFrame(() => loginInputRef.current?.focus());
  };

  const handleEditSaved = (acct: SavedMt5Account) => {
    userChoseFormRef.current = true; setFeedback(null); setPassword('');
    setForm((f) => ({ ...f, login: acct.login, server: acct.server, terminalPath: sanitizeMt5TerminalPath(acct.terminalPath) || activeTerminal?.executablePath || sanitizeMt5TerminalPath(f.terminalPath), transport: sanitizeMt5Transport(acct.transport), isolatedPortable: acct.isolatedPortable, wineRunnerPath: acct.wineRunnerPath ?? f.wineRunnerPath }));
    setViewMode('edit'); requestAnimationFrame(() => loginInputRef.current?.focus());
  };

  const handleRemoveSaved = async (acct: SavedMt5Account) => {
    const remaining = deleteSavedMt5Account(acct.login, acct.server); setAccounts(remaining);
    await mt5Client.deleteCredentials(acct.server, acct.login).catch(() => {});
    if (remaining.length === 0 && !bridge.connected) openAddForm();
    setFeedback(`Removed saved account #${acct.login}`);
  };

  const handleDisconnect = async () => {
    setBusy(true);
    try {
      await mt5Client.disconnectAccount(true); clearMarketDatasets();
      setViewMode(accounts.length > 0 ? 'picker' : 'add');
      setFeedback('Disconnected and stopped managed MT5.'); appendLog('INFO', 'Disconnected & stopped managed MT5 terminal.');
    } catch (err) { setFeedback(extractErrorMessage(err)); }
    finally { setBusy(false); }
  };

  const showPicker = viewMode === 'picker' && (bridge.connected || accounts.length > 0);
  const canGoBack = bridge.connected || accounts.length > 0;
  const submitLabel = !mt5Client.isNative() ? 'Save Profile'
    : busy ? (bridge.connected ? 'Switching…' : 'Connecting…')
    : !bridge.connected ? 'Connect'
    : formMatchesLive ? 'Reconnect' : form.login.trim() ? `Switch to #${form.login.trim()}` : 'Switch Account';

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.14 }}
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 6 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97, y: 6 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[440px] overflow-visible rounded-[8px] border border-line-focus bg-surface shadow-[0_24px_64px_rgba(0,0,0,0.92)]"
          >
            <ConnectMt5Header
              viewMode={viewMode} showPicker={showPicker} canGoBack={canGoBack}
              connected={bridge.connected} editingLogin={form.login.trim()}
              activeTerminal={activeTerminal} busy={busy}
              onInstallEa={() => void handleInstallEa()} onClose={() => setOpen(false)}
            />

            <div className="flex flex-col gap-3 p-4">
              {bridge.supervisorError && (
                <div className="flex flex-col gap-1.5 rounded-[4px] border border-bear/60 bg-bear/14 px-2.5 py-2 text-[10px] text-bear-bright">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-num leading-snug">{bridge.supervisorError}</span>
                    <button type="button" onClick={() => void mt5Client.showMt5Window()} className="inline-flex shrink-0 items-center gap-1 rounded-[3px] border border-bear/60 bg-black/40 px-1.5 py-0.5 text-[9.5px] text-white hover:bg-black/70 cursor-pointer">
                      <ExternalLink className="h-2.5 w-2.5" /> Show MT5
                    </button>
                  </div>
                  {/4014|webrequest/i.test(bridge.supervisorError) && (
                    <span className="text-[9.5px] leading-snug text-ink-secondary">
                      In MT5: Tools → Options → Expert Advisors → enable <strong className="text-ink">Allow DLL imports</strong> (recommended) or add <code className="font-num text-ink">127.0.0.1</code> to <strong className="text-ink">Allow WebRequest</strong>, then restart the EA.
                    </span>
                  )}
                </div>
              )}

              {feedback && <div className="rounded-[4px] border border-line-focus bg-elevated px-2.5 py-1.5 font-num text-[10px] text-ink-secondary">{feedback}</div>}

              {showPicker ? (
                <>
                  <SavedAccountsList
                    bridge={bridge} activeLogin={activeLogin} balance={balance} accounts={accounts}
                    busy={busy} switchingKey={switchingKey}
                    onShowMt5={() => void mt5Client.showMt5Window()}
                    onHideMt5={() => void mt5Client.minimizeMt5Window()}
                    onDisconnect={() => void handleDisconnect()}
                    onSwitchAccount={handleSwitchSaved}
                    onEditAccount={handleEditSaved}
                    onRemoveAccount={(a) => void handleRemoveSaved(a)}
                  />
                  <div className="flex items-center justify-between gap-2 border-t border-line-muted pt-3">
                    <button type="button" onClick={openAddForm} className="inline-flex h-[32px] items-center gap-1.5 rounded-[4px] border border-line bg-elevated px-3 text-[11px] font-medium text-ink hover:border-line-focus hover:bg-hover cursor-pointer">
                      <Plus className="h-3.5 w-3.5" /> Add account
                    </button>
                    <button type="button" onClick={() => setOpen(false)} className="h-[32px] rounded-[4px] border border-line bg-surface-deep px-3.5 text-[11px] font-medium text-ink-secondary hover:border-line-focus hover:text-ink cursor-pointer">
                      {bridge.connected ? 'Done' : 'Close'}
                    </button>
                  </div>
                </>
              ) : (
                <Mt5AccountFormView
                  form={form} password={password} hasVaultedMatch={hasVaultedMatch}
                  terminals={terminals} detectedServers={activeTerminal?.knownServers ?? []}
                  scanning={scanning} busy={busy} submitLabel={submitLabel} canGoBack={canGoBack}
                  loginInputRef={loginInputRef} serverInputRef={serverInputRef}
                  onPatch={(patch) => setForm((f) => ({ ...f, ...patch }))}
                  onPasswordChange={setPassword}
                  onRefreshServers={() => void scanTerminals(false)}
                  onBrowseFolder={mt5Client.isNative() ? () => void handleBrowseFolder() : undefined}
                  onOpenMt5={mt5Client.isNative() ? () => void mt5Client.showMt5Window() : undefined}
                  onCancel={() => { if (canGoBack) { setFeedback(null); setViewMode('picker'); } else setOpen(false); }}
                  onSubmit={(e) => {
                    e.preventDefault();
                    const resolved: Mt5AccountProfile = { ...form, terminalPath: activeTerminal?.executablePath || sanitizeMt5TerminalPath(form.terminalPath), transport: sanitizeMt5Transport(form.transport) };
                    if (!mt5Client.isNative()) { saveProfile(resolved); setPassword(''); return; }
                    void runConnect(resolved, password, bridge.connected);
                  }}
                />
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
