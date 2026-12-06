import { describe, expect, it } from 'vitest';
import {
  parseLoginFromLabel,
  pickBootAccount,
  removeSavedAccountList,
  upsertSavedAccountList,
} from '@/lib/persistence/mt5-accounts-storage';
import type { SavedMt5Account } from '@/lib/persistence/mt5-accounts-storage';
import type { Mt5TerminalInfo } from '@/lib/market/market.types';

const TERMINAL: Mt5TerminalInfo = {
  executablePath: 'C:\\Program Files\\MetaTrader 5\\terminal64.exe',
  dataDir: 'C:\\Users\\demo\\AppData\\Roaming\\MetaQuotes\\Terminal\\ABC',
  eaInstalled: true,
  detected: true,
  savedLogin: '10000001',
  savedServer: 'XMGlobal-MT5 5',
};

describe('mt5-accounts-storage', () => {
  it('deduplicates accounts case-insensitively by server and sorts newest first', () => {
    let list: SavedMt5Account[] = [];
    list = upsertSavedAccountList(list, {
      login: '111', server: 'ICMarketsSC-Demo', terminalPath: TERMINAL.executablePath,
      transport: 'NAMED_PIPE', isolatedPortable: false, lastConnectedMs: 100,
    });
    list = upsertSavedAccountList(list, {
      login: '222', server: 'XMGlobal-MT5 5', terminalPath: TERMINAL.executablePath,
      transport: 'NAMED_PIPE', isolatedPortable: false, lastConnectedMs: 200,
    });
    list = upsertSavedAccountList(list, {
      login: '111', server: 'icmarketssc-demo', terminalPath: TERMINAL.executablePath,
      transport: 'LOCAL_TCP', isolatedPortable: false, lastConnectedMs: 300,
    });
    expect(list).toHaveLength(2);
    expect(list[0].login).toBe('111');
    expect(list[0].transport).toBe('LOCAL_TCP');
    expect(removeSavedAccountList(list, '111', 'ICMarketsSC-Demo')).toHaveLength(1);
  });

  it('picks most recent saved account first and falls back to MT5 common.ini session', () => {
    const fromIni = pickBootAccount([], [TERMINAL]);
    expect(fromIni?.login).toBe('10000001');
    expect(fromIni?.server).toBe('XMGlobal-MT5 5');

    const saved = upsertSavedAccountList([], {
      login: '555123', server: 'FTMO-Demo', terminalPath: 'D:\\Old\\terminal64.exe',
      transport: 'LOCAL_TCP', isolatedPortable: true, lastConnectedMs: 500,
    });
    const picked = pickBootAccount(saved, [TERMINAL]);
    expect(picked?.login).toBe('555123');
    expect(picked?.terminalPath).toBe(TERMINAL.executablePath);
  });

  it('parses login number from bridge accountLabel', () => {
    expect(parseLoginFromLabel('MT5 #10000001')).toBe('10000001');
    expect(parseLoginFromLabel('Not connected')).toBe('');
  });
});
