import type { TransportKind } from '@/lib/market/market.types';

export type DesktopOs = 'windows' | 'macos' | 'linux';

export function detectDesktopOs(): DesktopOs {
  if (typeof navigator === 'undefined') return 'windows';
  const raw = `${navigator.platform ?? ''} ${navigator.userAgent ?? ''}`.toLowerCase();
  if (raw.includes('mac') || raw.includes('darwin')) return 'macos';
  if (raw.includes('linux') || raw.includes('x11')) return 'linux';
  return 'windows';
}

export function isMacDesktop(): boolean {
  return detectDesktopOs() === 'macos';
}

export function isWindowsDesktop(): boolean {
  return detectDesktopOs() === 'windows';
}

export function platformLabel(): string {
  const os = detectDesktopOs();
  if (os === 'macos') return 'macOS';
  if (os === 'linux') return 'Linux';
  return 'Windows';
}

export function credentialVaultName(): string {
  const os = detectDesktopOs();
  if (os === 'macos') return 'macOS Keychain';
  if (os === 'linux') return 'Linux Secret Service';
  return 'Windows Credential Manager';
}

export function defaultMt5Transport(): TransportKind {
  return isWindowsDesktop() ? 'NAMED_PIPE' : 'LOCAL_TCP';
}

export function mt5PathPlaceholder(): string {
  const os = detectDesktopOs();
  if (os === 'macos') return 'Or paste Wine prefix, e.g. ~/Library/Application Support/net.metaquotes.wine.metatrader5';
  if (os === 'linux') return 'Or paste Wine prefix, e.g. ~/.wine/drive_c/Program Files/MetaTrader 5';
  return 'Or paste folder path, e.g. D:\\Trading\\MetaTrader 5';
}

export function mt5ScanNotice(): string {
  const os = detectDesktopOs();
  if (os === 'macos') {
    return 'Checked MetaTrader 5, CrossOver, Whisky, and ~/.wine — select your prefix or attach external MT5 over TCP 127.0.0.1:7410.';
  }
  if (os === 'linux') {
    return 'Checked ~/.mt5, ~/.wine, Bottles, and Wine prefixes — select your prefix or attach external MT5 over TCP 127.0.0.1:7410.';
  }
  return 'Checked Program Files, MetaQuotes AppData, and Windows Registry — point VEXEL to your MT5 folder below.';
}
