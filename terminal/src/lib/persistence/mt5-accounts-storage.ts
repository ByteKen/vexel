import type { Mt5AccountProfile, Mt5TerminalInfo, TransportKind } from '@/lib/market/market.types';

const ACCOUNTS_KEY = 'vexel.mt5.accounts.v1';
const AUTOBOOT_KEY = 'vexel.mt5.autoboot.v1';
const MAX_ACCOUNTS = 16;

export interface SavedMt5Account {
  key: string;
  login: string;
  server: string;
  terminalPath: string;
  transport: TransportKind;
  isolatedPortable: boolean;
  lastConnectedMs: number;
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
    terminalPath: input.terminalPath || existing?.terminalPath || 'C:\\Program Files\\MetaTrader 5\\terminal64.exe',
    transport: input.transport || existing?.transport || 'NAMED_PIPE',
    isolatedPortable: input.isolatedPortable ?? existing?.isolatedPortable ?? false,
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
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (x): x is SavedMt5Account =>
        Boolean(x && typeof x.login === 'string' && typeof x.server === 'string' && x.login.trim() && x.server.trim()),
    );
  } catch {
    return [];
  }
}

export function saveSavedMt5Accounts(list: SavedMt5Account[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(list.slice(0, MAX_ACCOUNTS)));
  } catch {
    // Ignore storage quota errors
  }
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
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(AUTOBOOT_KEY);
    return raw === null ? true : raw === 'true';
  } catch {
    return true;
  }
}

export function saveAutoBootMt5(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(AUTOBOOT_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage errors
  }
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
      transport: latest.transport,
      autoStartOnBoot: false,
      isolatedPortable: latest.isolatedPortable,
    };
  }

  const withSession = terminals.find((t) => t.savedLogin && t.savedServer);
  if (withSession?.savedLogin && withSession?.savedServer) {
    return {
      login: withSession.savedLogin,
      server: withSession.savedServer,
      terminalPath: withSession.executablePath,
      transport: 'NAMED_PIPE',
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
        transport: 'NAMED_PIPE',
        isolatedPortable: false,
        lastConnectedMs: 0,
      });
    }
  }
  if (live.connected && live.login && live.server && live.server !== 'MT5 offline') {
    next = upsertSavedAccountList(next, {
      login: live.login,
      server: live.server,
      terminalPath: terminals[0]?.executablePath ?? fallback.terminalPath,
      transport: live.transport === 'LOCAL_TCP' ? 'LOCAL_TCP' : 'NAMED_PIPE',
      isolatedPortable: fallback.isolatedPortable,
    });
  }
  return next;
}

const CLOSE_TO_TRAY_KEY = 'vexel.closeToTray.v1';

export function loadCloseToTray(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(CLOSE_TO_TRAY_KEY);
    return raw === null ? true : raw !== '0';
  } catch {
    return true;
  }
}

export function saveCloseToTray(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CLOSE_TO_TRAY_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore storage errors
  }
}
