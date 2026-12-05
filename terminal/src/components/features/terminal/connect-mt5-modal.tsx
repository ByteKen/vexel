import { useCallback, useEffect, useRef, useState } from 'react';
import { Download, ExternalLink, Plus, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { StatusDot } from '@/components/ui/status-dot';
import { clearMarketDatasets } from '@/hooks/use-market-stream';
import { extractErrorMessage, mt5Client } from '@/lib/bridge/mt5-client';
import {
  deleteSavedMt5Account, loadSavedMt5Accounts, mergeDetectedAccounts,
  parseLoginFromLabel, recordSavedMt5Account,
} from '@/lib/persistence/mt5-accounts-storage';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { Mt5AccountFormView } from './mt5-account-form-view';
import { SavedAccountsList } from './saved-accounts-list';
import type { Mt5AccountProfile, Mt5TerminalInfo } from '@/lib/market/market.types';
import type { SavedMt5Account } from '@/lib/persistence/mt5-accounts-storage';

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
  const [showForm, setShowForm] = useState(!bridge.connected);
  const [accounts, setAccounts] = useState<SavedMt5Account[]>(() => loadSavedMt5Accounts());
  const [terminals, setTerminals] = useState<Mt5TerminalInfo[]>([]);
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [switchingKey, setSwitchingKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const loginInputRef = useRef<HTMLInputElement>(null);
  const serverInputRef = useRef<HTMLInputElement>(null);
  const activeLogin = bridge.connected ? parseLoginFromLabel(bridge.accountLabel) : '';

  const scanTerminals = useCallback(async (hydrateEmpty: boolean) => {
    setScanning(true);
    try {
      const list = await mt5Client.detectTerminals();
      setTerminals(list);
      setAccounts(mergeDetectedAccounts(
        list, { connected: bridge.connected, login: activeLogin, server: bridge.serverName, transport: bridge.transport },
        { terminalPath: saved.terminalPath, isolatedPortable: saved.isolatedPortable },
      ));
      const first = list[0];
      if (first && hydrateEmpty) {
        setForm((f) => ({
          ...f, terminalPath: f.terminalPath || first.executablePath,
          isolatedPortable: f.terminalPath ? f.isolatedPortable : Boolean(first.isPortable),
          login: f.login || first.savedLogin || '',
          server: f.login ? f.server : (first.savedServer || first.knownServers?.[0] || f.server),
        }));
      }
    } finally {
      setScanning(false);
    }
  }, [bridge.connected, activeLogin, bridge.serverName, bridge.transport, saved.terminalPath, saved.isolatedPortable]);

  useEffect(() => {
    if (!open) return;
    setFeedback(null); setSwitchingKey(null); setShowForm(!bridge.connected);
    setForm((f) => ({ ...f, terminalPath: saved.terminalPath || f.terminalPath, isolatedPortable: saved.isolatedPortable }));
    setAccounts(loadSavedMt5Accounts());
    void scanTerminals(true);
  }, [open, bridge.connected, saved.terminalPath, saved.isolatedPortable, scanTerminals]);

  const activeTerminal = terminals.find((t) => t.executablePath === form.terminalPath) ?? terminals[0];
  const formMatchesLive = bridge.connected && form.login.trim() === activeLogin && form.server.trim().toLowerCase() === bridge.serverName.toLowerCase();
  const hasVaultedMatch = accounts.some((a) => a.login === form.login.trim() && a.server.toLowerCase() === form.server.trim().toLowerCase());

  const runConnect = async (target: Mt5AccountProfile, pwd: string, forceReconnect: boolean) => {
    setBusy(true); setFeedback(null);
    try {
      if (bridge.connected) clearMarketDatasets();
      const st = await mt5Client.connectAccount(target, pwd, { forceReconnect });
      if (target.login.trim() && target.server.trim()) {
        setAccounts(recordSavedMt5Account({ login: target.login, server: target.server, terminalPath: target.terminalPath, transport: target.transport, isolatedPortable: target.isolatedPortable }));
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
      await scanTerminals(false);
      setFeedback(`Found ${found.length} MT5 terminal${found.length === 1 ? '' : 's'} — folder saved.`);
    } catch (err) { setFeedback(extractErrorMessage(err)); }
    finally { setScanning(false); }
  };

  const handleInstallEa = async () => {
    if (!mt5Client.isNative()) { setFeedback('Run the desktop app to install VexelBridge.ex5.'); return; }
    setBusy(true);
    try {
      const dst = await mt5Client.installEa(form.terminalPath);
      setFeedback(`Installed EA → ${dst}`); appendLog('INFO', `Installed VexelBridge.ex5 at ${dst}`);
      await scanTerminals(false);
    } catch (err) { setFeedback(extractErrorMessage(err)); }
    finally { setBusy(false); }
  };

  const handleSwitchSaved = (acct: SavedMt5Account) => {
    setSwitchingKey(acct.key);
    const target: Mt5AccountProfile = { login: acct.login, server: acct.server, terminalPath: acct.terminalPath || activeTerminal?.executablePath || saved.terminalPath, transport: acct.transport, autoStartOnBoot: saved.autoStartOnBoot, isolatedPortable: acct.isolatedPortable };
    setForm(target); void runConnect(target, '', true);
  };

  const handleRemoveSaved = async (acct: SavedMt5Account) => {
    setAccounts(deleteSavedMt5Account(acct.login, acct.server));
    await mt5Client.deleteCredentials(acct.server, acct.login).catch(() => {});
    setFeedback(`Removed saved account #${acct.login}`);
  };

  const handleDisconnect = async () => {
    setBusy(true);
    try {
      await mt5Client.disconnectAccount(true);
      clearMarketDatasets(); setShowForm(true);
      setFeedback('Disconnected and stopped managed MT5.');
      appendLog('INFO', 'Disconnected & stopped managed MT5 terminal.');
    } catch (err) { setFeedback(extractErrorMessage(err)); }
    finally { setBusy(false); }
  };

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
            <div className="flex items-start justify-between gap-2 border-b border-line px-4 py-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="text-[13px] font-semibold text-ink">
                    {bridge.connected ? 'MetaTrader 5 Accounts' : 'Connect MetaTrader 5'}
                  </h2>
                  {activeTerminal && (
                    <button
                      type="button" disabled={busy} onClick={() => void handleInstallEa()} title={activeTerminal.executablePath}
                      className={`inline-flex items-center gap-1 rounded-[3px] border px-1.5 py-0.5 font-num text-[9px] transition-colors cursor-pointer ${
                        activeTerminal.eaInstalled
                          ? 'border-line bg-surface-deep text-ink-secondary hover:border-line-focus hover:text-ink'
                          : 'border-white/40 bg-white font-semibold text-black hover:bg-neutral-200'
                      }`}
                    >
                      {activeTerminal.eaInstalled ? <><StatusDot tone="bull" /> EA Ready</> : <><Download className="h-2.5 w-2.5" /> Install EA</>}
                    </button>
                  )}
                </div>
                <p className="mt-0.5 text-[10.5px] text-ink-muted">
                  {bridge.connected ? 'Switch between saved accounts or connect a new login anytime.' : 'MT5 auto-boots hidden on startup and detects demo or live automatically.'}
                </p>
              </div>
              <button type="button" aria-label="Close modal" onClick={() => setOpen(false)} className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[4px] text-ink-muted hover:bg-hover hover:text-ink cursor-pointer">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="flex flex-col gap-3 p-4">
              <SavedAccountsList
                bridge={bridge} activeLogin={activeLogin} balance={balance} accounts={accounts}
                busy={busy} switchingKey={switchingKey}
                onShowMt5={() => void mt5Client.showMt5Window()}
                onHideMt5={() => void mt5Client.minimizeMt5Window()}
                onDisconnect={() => void handleDisconnect()}
                onSwitchAccount={handleSwitchSaved}
                onRemoveAccount={(a) => void handleRemoveSaved(a)}
              />

              {bridge.connected && !showForm ? (
                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setForm((f) => ({ ...f, login: '', server: '' }));
                      setPassword(''); setShowForm(true);
                      requestAnimationFrame(() => loginInputRef.current?.focus());
                    }}
                    className="inline-flex h-[32px] items-center gap-1.5 rounded-[4px] border border-line bg-elevated px-3 text-[11px] font-medium text-ink hover:border-line-focus hover:bg-hover cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add / Switch Account
                  </button>
                  <button type="button" onClick={() => setOpen(false)} className="h-[32px] rounded-[4px] bg-white px-3.5 text-[11px] font-semibold text-black hover:bg-neutral-200 cursor-pointer">
                    Done
                  </button>
                </div>
              ) : (
                <Mt5AccountFormView
                  form={form} password={password} hasVaultedMatch={hasVaultedMatch}
                  terminals={terminals} detectedServers={activeTerminal?.knownServers ?? []}
                  scanning={scanning} busy={busy} submitLabel={submitLabel}
                  loginInputRef={loginInputRef} serverInputRef={serverInputRef}
                  onPatch={(patch) => setForm((f) => ({ ...f, ...patch }))}
                  onPasswordChange={setPassword}
                  onRefreshServers={() => void scanTerminals(false)}
                  onBrowseFolder={mt5Client.isNative() ? () => void handleBrowseFolder() : undefined}
                  onOpenMt5={mt5Client.isNative() ? () => void mt5Client.showMt5Window() : undefined}
                  onCancel={() => (bridge.connected ? setShowForm(false) : setOpen(false))}
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!mt5Client.isNative()) { saveProfile(form); setPassword(''); return; }
                    void runConnect(form, password, bridge.connected);
                  }}
                />
              )}

              {bridge.supervisorError && (
                <div className="flex items-center justify-between gap-2 rounded-[4px] border border-bear/60 bg-bear/14 px-2.5 py-1.5 text-[10px] text-bear-bright">
                  <span className="font-num leading-snug">{bridge.supervisorError}</span>
                  <button type="button" onClick={() => void mt5Client.showMt5Window()} className="inline-flex shrink-0 items-center gap-1 rounded-[3px] border border-bear/60 bg-black/40 px-1.5 py-0.5 text-[9.5px] text-white hover:bg-black/70 cursor-pointer">
                    <ExternalLink className="h-2.5 w-2.5" /> Show MT5
                  </button>
                </div>
              )}
              {feedback && <div className="rounded-[4px] border border-line-focus bg-elevated px-2.5 py-1.5 font-num text-[10px] text-ink-secondary">{feedback}</div>}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
