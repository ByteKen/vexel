import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ALT_DRAWING_TOOL_BY_CODE,
  isEditableKeyboardTarget,
  resolveAltShortcut,
  resolveInstantOrderSide,
} from '@/components/features/terminal/terminal-shortcuts-utils';
import { INITIAL_MT5_PROFILE } from '@/constants/initial-workspace';
import {
  isWindowsDrivePath,
  loadSavedMt5Accounts,
  pickBootAccount,
  reconcileDetectedTerminalForm,
  sanitizeMt5TerminalPath,
  sanitizeMt5Transport,
  upsertSavedAccountList,
} from '@/lib/persistence/mt5-accounts-storage';
import {
  defaultMt5Transport,
  formatShortcut,
  formatShortcutKeys,
  isSecondaryClick,
} from '@/lib/platform';
import { resolveNativeAvailableUpdate } from '@/stores/update-state';
import type { Mt5AccountProfile, Mt5TerminalInfo } from '@/lib/market/market.types';
import type { NativeUpdateCheckDto } from '@/lib/updates/updater-client';

const BASE_KEY = { shiftKey: false, altKey: false, ctrlKey: false, metaKey: false };

const MAC_TERMINAL: Mt5TerminalInfo = {
  executablePath: '/Users/trader/Library/Application Support/net.metaquotes.wine.metatrader5/drive_c/Program Files/MetaTrader 5/terminal64.exe',
  dataDir: '/Users/trader/Library/Application Support/net.metaquotes.wine.metatrader5/drive_c/users/crossover/AppData/Roaming/MetaQuotes/Terminal/ABC',
  eaInstalled: true,
  detected: true,
  isPortable: false,
  savedLogin: '501234',
  savedServer: 'Broker-Demo',
  knownServers: ['Broker-Demo'],
};

describe('Wave 1 cross-platform fixes', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('P0-2: INITIAL_MT5_PROFILE & mt5-accounts-storage sanitization', () => {
    it('defaults INITIAL_MT5_PROFILE.terminalPath to empty string and platform transport', () => {
      expect(INITIAL_MT5_PROFILE.terminalPath).toBe('');
      expect(INITIAL_MT5_PROFILE.transport).toBe(defaultMt5Transport());
    });

    it('detects Windows drive paths and sanitizes paths & transports per OS', () => {
      expect(isWindowsDrivePath('C:\\Program Files\\MetaTrader 5\\terminal64.exe')).toBe(true);
      expect(isWindowsDrivePath('d:/MT5/terminal64.exe')).toBe(true);
      expect(isWindowsDrivePath(MAC_TERMINAL.executablePath)).toBe(false);
      expect(isWindowsDrivePath('')).toBe(false);

      expect(sanitizeMt5TerminalPath('C:\\Program Files\\MetaTrader 5\\terminal64.exe', false)).toBe('');
      expect(sanitizeMt5TerminalPath(MAC_TERMINAL.executablePath, false)).toBe(MAC_TERMINAL.executablePath);
      expect(sanitizeMt5TerminalPath('C:\\Program Files\\MetaTrader 5\\terminal64.exe', true)).toBe(
        'C:\\Program Files\\MetaTrader 5\\terminal64.exe',
      );
      expect(sanitizeMt5TerminalPath('', true)).toBe('');

      expect(sanitizeMt5Transport('NAMED_PIPE', false)).toBe('LOCAL_TCP');
      expect(sanitizeMt5Transport('', false)).toBe('LOCAL_TCP');
      expect(sanitizeMt5Transport('NAMED_PIPE', true)).toBe('NAMED_PIPE');
      expect(sanitizeMt5Transport('LOCAL_TCP', true)).toBe('LOCAL_TCP');
    });

    it('never injects Windows path or NAMED_PIPE on macOS/Linux in storage helpers', () => {
      vi.stubGlobal('navigator', { platform: 'MacIntel', userAgent: 'Mozilla/5.0 (Macintosh)' });

      const saved = upsertSavedAccountList([], {
        login: '10001',
        server: 'ICMarkets-Demo',
        terminalPath: 'C:\\Program Files\\MetaTrader 5\\terminal64.exe',
        transport: 'NAMED_PIPE',
        isolatedPortable: false,
      });
      expect(saved).toHaveLength(1);
      expect(saved[0].terminalPath).toBe('');
      expect(saved[0].transport).toBe('LOCAL_TCP');

      const bootFromSession = pickBootAccount([], [MAC_TERMINAL]);
      expect(bootFromSession?.terminalPath).toBe(MAC_TERMINAL.executablePath);
      expect(bootFromSession?.transport).toBe('LOCAL_TCP');

      const bootFromSaved = pickBootAccount(
        [{ ...saved[0], transport: 'NAMED_PIPE', lastConnectedMs: 100 }],
        [MAC_TERMINAL],
      );
      expect(bootFromSaved?.terminalPath).toBe(MAC_TERMINAL.executablePath);
      expect(bootFromSaved?.transport).toBe('LOCAL_TCP');

      const legacyJson = JSON.stringify([
        {
          key: '10001@icmarkets-demo',
          login: '10001',
          server: 'ICMarkets-Demo',
          terminalPath: 'C:\\Program Files\\MetaTrader 5\\terminal64.exe',
          transport: 'NAMED_PIPE',
          isolatedPortable: false,
          lastConnectedMs: 50,
        },
      ]);
      vi.stubGlobal('window', { localStorage: { getItem: () => legacyJson } });
      const loaded = loadSavedMt5Accounts();
      expect(loaded[0].terminalPath).toBe('');
      expect(loaded[0].transport).toBe('LOCAL_TCP');
    });

    it('reconciles detected terminals over stale/empty/non-matching paths', () => {
      const staleForm: Mt5AccountProfile = {
        login: '',
        server: '',
        terminalPath: 'C:\\Program Files\\MetaTrader 5\\terminal64.exe',
        transport: 'NAMED_PIPE',
        autoStartOnBoot: true,
        isolatedPortable: false,
      };

      const reconciled = reconcileDetectedTerminalForm(staleForm, [MAC_TERMINAL], true, false);
      expect(reconciled.terminalPath).toBe(MAC_TERMINAL.executablePath);
      expect(reconciled.transport).toBe('LOCAL_TCP');
      expect(reconciled.login).toBe('501234');
      expect(reconciled.server).toBe('Broker-Demo');

      const clearedWhenNone = reconcileDetectedTerminalForm(staleForm, [], true, false);
      expect(clearedWhenNone.terminalPath).toBe('');
      expect(clearedWhenNone.transport).toBe('LOCAL_TCP');

      const staleUnixForm: Mt5AccountProfile = { ...staleForm, terminalPath: '/old/missing/terminal64.exe' };
      const replacedUnmatched = reconcileDetectedTerminalForm(staleUnixForm, [MAC_TERMINAL], false, false);
      expect(replacedUnmatched.terminalPath).toBe(MAC_TERMINAL.executablePath);
    });
  });

  describe('P0-13: keyboard shortcut guards', () => {
    it('treats inputs, textareas, selects, and contentEditable elements as editable', () => {
      expect(isEditableKeyboardTarget({ tagName: 'INPUT' })).toBe(true);
      expect(isEditableKeyboardTarget({ tagName: 'TEXTAREA' })).toBe(true);
      expect(isEditableKeyboardTarget({ tagName: 'SELECT' })).toBe(true);
      expect(isEditableKeyboardTarget({ tagName: 'DIV', isContentEditable: true })).toBe(true);
      expect(isEditableKeyboardTarget({ tagName: 'DIV', isContentEditable: false })).toBe(false);
      expect(isEditableKeyboardTarget(null)).toBe(false);
    });

    it('guards Shift+B / Shift+S instant orders against Cmd/Ctrl/Alt modifiers', () => {
      expect(resolveInstantOrderSide({ ...BASE_KEY, shiftKey: true, code: 'KeyB' })).toBe('LONG');
      expect(resolveInstantOrderSide({ ...BASE_KEY, shiftKey: true, code: 'KeyS' })).toBe('SHORT');
      expect(resolveInstantOrderSide({ ...BASE_KEY, shiftKey: true, metaKey: true, code: 'KeyS' })).toBeNull();
      expect(resolveInstantOrderSide({ ...BASE_KEY, shiftKey: true, metaKey: true, code: 'KeyB' })).toBeNull();
      expect(resolveInstantOrderSide({ ...BASE_KEY, shiftKey: true, ctrlKey: true, code: 'KeyS' })).toBeNull();
      expect(resolveInstantOrderSide({ ...BASE_KEY, shiftKey: true, altKey: true, code: 'KeyB' })).toBeNull();
      expect(resolveInstantOrderSide({ ...BASE_KEY, shiftKey: false, code: 'KeyB' })).toBeNull();
    });

    it('matches all 14 Alt+<code > shortcuts regardless of macOS Option non-ASCII event.key', () => {
      expect(resolveAltShortcut({ ...BASE_KEY, altKey: true, code: 'KeyA', key: 'å' })).toEqual({ kind: 'alert' });
      expect(Object.keys(ALT_DRAWING_TOOL_BY_CODE)).toHaveLength(13);

      const expectedTools = [
        ['KeyT', 'trendline', '†'],
        ['KeyH', 'horizontal', '˙'],
        ['KeyJ', 'horizontal-ray', '∆'],
        ['KeyV', 'vertical', '√'],
        ['KeyC', 'cross-line', 'ç'],
        ['KeyF', 'fib', 'ƒ'],
        ['KeyR', 'rectangle', '®'],
        ['KeyG', 'fvg', '©'],
        ['KeyL', 'long-position', '¬'],
        ['KeyS', 'short-position', 'ß'],
        ['KeyP', 'long-position', 'π'],
        ['KeyB', 'brush', '∫'],
        ['KeyN', 'text', 'Dead'],
      ] as const;

      for (const [code, tool, macKey] of expectedTools) {
        expect(resolveAltShortcut({ ...BASE_KEY, altKey: true, code, key: macKey })).toEqual({ kind: 'tool', tool });
      }

      expect(resolveAltShortcut({ ...BASE_KEY, altKey: true, ctrlKey: true, code: 'KeyT' })).toBeNull();
      expect(resolveAltShortcut({ ...BASE_KEY, altKey: true, metaKey: true, code: 'KeyA' })).toBeNull();
      expect(resolveAltShortcut({ ...BASE_KEY, altKey: false, code: 'KeyT' })).toBeNull();
    });
  });

  describe('P0-15: native updater capability passthrough', () => {
    it('passes through canInstallInApp=false and reason instead of hardcoding true', () => {
      const dto: NativeUpdateCheckDto = {
        status: 'update_available',
        currentVersion: '0.4.0',
        latestVersion: '0.5.0',
        notes: 'Changelog',
        publishedAt: '2026-12-20T00:00:00Z',
        releaseUrl: 'https://github.com/ByteKen/vexel/releases/tag/v0.5.0',
        canInstallInApp: false,
        reason: 'In-app auto-updates are only supported for Linux AppImage builds.',
      };
      const mapped = resolveNativeAvailableUpdate(dto, '0.4.0', '12:00:00');
      expect(mapped.canInstallInApp).toBe(false);
      expect(mapped.updaterNote).toBe(dto.reason);

      const installable = resolveNativeAvailableUpdate({ ...dto, canInstallInApp: true, reason: null }, '0.4.0', '12:00:00');
      expect(installable.canInstallInApp).toBe(true);
      expect(installable.updaterNote).toBeNull();
    });
  });

  describe('Wave 3: OS shortcut formatting & macOS Ctrl+Click detection', () => {
    it('formats shortcut strings and keycaps for macOS vs Windows/Linux', () => {
      expect(formatShortcut('Ctrl+K', 'macos')).toBe('⌘K');
      expect(formatShortcut('Ctrl+K', 'windows')).toBe('Ctrl+K');
      expect(formatShortcut('Alt+A', 'macos')).toBe('⌥A');
      expect(formatShortcut('Del', 'macos')).toBe('⌫');
      expect(formatShortcutKeys(['Ctrl', 'Shift', 'R'], 'macos')).toEqual(['⌘', '⇧', 'R']);
      expect(formatShortcutKeys(['Alt', 'T'], 'linux')).toEqual(['Alt', 'T']);
    });

    it('treats Ctrl+Left-Click as secondary click only on macOS', () => {
      vi.stubGlobal('navigator', { platform: 'MacIntel', userAgent: 'Mozilla/5.0 (Macintosh)' });
      expect(isSecondaryClick({ button: 0, ctrlKey: true })).toBe(true);
      expect(isSecondaryClick({ button: 0, ctrlKey: false })).toBe(false);
      expect(isSecondaryClick({ button: 2, ctrlKey: false })).toBe(true);

      vi.stubGlobal('navigator', { platform: 'Win32', userAgent: 'Mozilla/5.0 (Windows NT 10.0)' });
      expect(isSecondaryClick({ button: 0, ctrlKey: true })).toBe(false);
      expect(isSecondaryClick({ button: 2, ctrlKey: false })).toBe(true);
    });
  });
});
