import { defaultMt5Transport, isWindowsDesktop } from '@/lib/platform';
import type { Mt5AccountProfile, Mt5TerminalInfo, TransportKind } from '@/lib/market/market.types';

const ACCOUNTS_KEY = 'vexel.mt5.accounts.v1';
const AUTOBOOT_KEY = 'vexel.mt5.autoboot.v1';
const CLOSE_TO_TRAY_KEY = 'vexel.closeToTray.v1';
const MAX_ACCOUNTS = 16;

function readStorage(key: string): string | null {
  if (typeof window === 'undefined') return null;
  try { return window.localStorage.getItem(key); } catch { return null; }
}

function writeStorage(key: string, value: string): void {
  if (typeof window === 'undefined') return;
  try { window.localStorage.setItem(key, value); } catch { /* ignore quota errors */ }
}

export interface SavedMt5Account {
  key: string;
  login: string;
  server: string;
  terminalPath: string;
  transport: TransportKind;
  isolatedPortable: boolean;
  wineRunnerPath?: string;
  lastConnectedMs: number;
}

export function isWindowsDrivePath(path: string): boolean {
  return /^[a-zA-Z]:[\\/]/.test(path.trim());
}

export function sanitizeMt5TerminalPath(
  path: string | null | undefined,
  windows = isWindowsDesktop(),
): string {
  const trimmed = (path ?? '').trim();
  if (!trimmed) return '';
  if (!windows && isWindowsDrivePath(trimmed)) return '';
  return trimmed;
}

export function sanitizeMt5Transport(
  transport: string | null | undefined,
  windows = isWindowsDesktop(),
): TransportKind {
  if (!windows) return 'LOCAL_TCP';
  const normalized = (transport ?? '').trim().toUpperCase();
  return normalized === 'LOCAL_TCP' || normalized === 'TCP' ? 'LOCAL_TCP' : 'NAMED_PIPE';
}

export function reconcileDetectedTerminalForm(
  form: Mt5AccountProfile,
  terminals: readonly Mt5TerminalInfo[],
  hydrateEmpty: boolean,
  windows = isWindowsDesktop(),
): Mt5AccountProfile {
  const cleanPath = sanitizeMt5TerminalPath(form.terminalPath, windows);
  const cleanTransport = sanitizeMt5Transport(form.transport, windows);
  const first = terminals[0];
  if (!first) {
    return cleanPath === form.terminalPath && cleanTransport === form.transport
      ? form
      : { ...form, terminalPath: cleanPath, transport: cleanTransport };
  }
  const matched = terminals.find((t) => t.executablePath === cleanPath);
  return {
    ...form,
    terminalPath: matched ? matched.executablePath : first.executablePath,
    transport: cleanTransport,
    isolatedPortable: matched ? form.isolatedPortable : Boolean(first.isPortable),
    login: hydrateEmpty ? (form.login || first.savedLogin || '') : form.login,
    server: hydrateEmpty
      ? (form.login ? form.server : (first.savedServer || first.knownServers?.[0] || form.server))
      : form.server,
  };
}

export function accountKey(login: string, server: string): string {
  return `${login.trim()}@${server.trim().toLowerCase()}`;
}

export function parseLoginFromLabel(accountLabel: string | null | undefined): string {
  if (!accountLabel) return '';
  const match = accountLabel.match(/#(\S+)/);
  return match ? match[1].trim() : '';
}

export function upsertSavedAccountList(
  list: SavedMt5Account[],
  input: Omit<SavedMt5Account, 'key' | 'lastConnectedMs'> & { lastConnectedMs?: number },
): SavedMt5Account[] {
  const login = input.login.trim();
  const server = input.server.trim();
  if (!login || !server) return list;
  const key = accountKey(login, server);
  const existing = list.find((a) => a.key === key);
  const next: SavedMt5Account = {
    key,
    login,
    server,
    terminalPath: sanitizeMt5TerminalPath(input.terminalPath) || sanitizeMt5TerminalPath(existing?.terminalPath),
    transport: sanitizeMt5Transport(input.transport || existing?.transport || defaultMt5Transport()),
    isolatedPortable: input.isolatedPortable ?? existing?.isolatedPortable ?? false,
    wineRunnerPath: (input.wineRunnerPath ?? existing?.wineRunnerPath ?? '').trim() || undefined,
    lastConnectedMs: input.lastConnectedMs ?? Date.now(),
  };
  return [next, ...list.filter((a) => a.key !== key)]
    .sort((a, b) => b.lastConnectedMs - a.lastConnectedMs)
    .slice(0, MAX_ACCOUNTS);
}

export function removeSavedAccountList(list: SavedMt5Account[], login: string, server: string): SavedMt5Account[] {
  const key = accountKey(login, server);
  return list.filter((a) => a.key !== key);
}

export function loadSavedMt5Accounts(): SavedMt5Account[] {
  const raw = readStorage(ACCOUNTS_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (x): x is SavedMt5Account =>
          Boolean(x && typeof x.login === 'string' && typeof x.server === 'string' && x.login.trim() && x.server.trim()),
      )
      .map((x) => ({
        ...x,
        terminalPath: sanitizeMt5TerminalPath(x.terminalPath),
        transport: sanitizeMt5Transport(x.transport),
      }));
  } catch {
    return [];
  }
}

export function saveSavedMt5Accounts(list: SavedMt5Account[]): void {
  writeStorage(ACCOUNTS_KEY, JSON.stringify(list.slice(0, MAX_ACCOUNTS)));
}

export function recordSavedMt5Account(
  input: Omit<SavedMt5Account, 'key' | 'lastConnectedMs'>,
): SavedMt5Account[] {
  const updated = upsertSavedAccountList(loadSavedMt5Accounts(), input);
  saveSavedMt5Accounts(updated);
  return updated;
}

export function deleteSavedMt5Account(login: string, server: string): SavedMt5Account[] {
  const updated = removeSavedAccountList(loadSavedMt5Accounts(), login, server);
  saveSavedMt5Accounts(updated);
  return updated;
}

export function loadAutoBootMt5(): boolean {
  const raw = readStorage(AUTOBOOT_KEY);
  return raw === null ? true : raw === 'true';
}

export function saveAutoBootMt5(enabled: boolean): void {
  writeStorage(AUTOBOOT_KEY, enabled ? 'true' : 'false');
}

export function pickBootAccount(
  savedAccounts: SavedMt5Account[],
  terminals: Mt5TerminalInfo[],
): Mt5AccountProfile | null {
  const primary = terminals.find((t) => t.detected) ?? terminals[0];
  if (!primary) return null;

  const latest = [...savedAccounts].sort((a, b) => b.lastConnectedMs - a.lastConnectedMs)[0];
  if (latest) {
    const matchedTerm = terminals.find((t) => t.executablePath === latest.terminalPath) ?? primary;
    return {
      login: latest.login,
      server: latest.server,
      terminalPath: matchedTerm.executablePath,
      transport: sanitizeMt5Transport(latest.transport),
      autoStartOnBoot: false,
      isolatedPortable: latest.isolatedPortable,
      wineRunnerPath: latest.wineRunnerPath,
    };
  }

  const withSession = terminals.find((t) => t.savedLogin && t.savedServer);
  if (withSession?.savedLogin && withSession?.savedServer) {
    return {
      login: withSession.savedLogin,
      server: withSession.savedServer,
      terminalPath: withSession.executablePath,
      transport: defaultMt5Transport(),
      autoStartOnBoot: false,
      isolatedPortable: false,
    };
  }

  return null;
}

export function mergeDetectedAccounts(
  terminals: Mt5TerminalInfo[],
  live: { connected: boolean; login: string; server: string; transport: string },
  fallback: { terminalPath: string; isolatedPortable: boolean },
): SavedMt5Account[] {
  let next = loadSavedMt5Accounts();
  for (const term of terminals) {
    if (term.savedLogin && term.savedServer) {
      next = upsertSavedAccountList(next, {
        login: term.savedLogin,
        server: term.savedServer,
        terminalPath: term.executablePath,
        transport: defaultMt5Transport(),
        isolatedPortable: Boolean(term.isPortable),
        lastConnectedMs: 0,
      });
    }
  }
  if (live.connected && live.login && live.server && live.server !== 'MT5 offline') {
    next = upsertSavedAccountList(next, {
      login: live.login,
      server: live.server,
      terminalPath: terminals[0]?.executablePath ?? sanitizeMt5TerminalPath(fallback.terminalPath),
      transport: sanitizeMt5Transport(live.transport),
      isolatedPortable: fallback.isolatedPortable,
    });
  }
  return next;
}

export function loadCloseToTray(): boolean {
  const raw = readStorage(CLOSE_TO_TRAY_KEY);
  return raw === null ? true : raw !== '0';
}

export function saveCloseToTray(enabled: boolean): void {
  writeStorage(CLOSE_TO_TRAY_KEY, enabled ? '1' : '0');
}
