import { afterEach, describe, expect, it } from 'vitest';
import { clearLiveBrokerSpecs, getSymbolSpec, registerLiveBrokerSpecs } from '@/constants/symbols';
import { useWatchlistStore } from '@/stores/watchlist-state';
import {
  brokerInfoToSymbolSpec,
  inferCategoryFromPath,
  migrateSymbolListToRaw,
  resolveAliasToRaw,
} from '@/lib/market/broker-symbols';
import type { BrokerSymbolInfo } from '@/lib/bridge/mt5-mappers';

const XM_GOLD: BrokerSymbolInfo = {
  name: 'GOLD',
  description: 'Gold vs US Dollar',
  path: 'Metals\\GOLD',
  digits: 2,
  point: 0.01,
  tickSize: 0.01,
  tickValue: 1.0,
  contractSize: 100,
  volMin: 0.01,
  volMax: 50,
  volStep: 0.01,
  selected: true,
};

const XM_US100: BrokerSymbolInfo = {
  name: 'US100Cash',
  description: 'US 100 Cash Index',
  path: 'CFD\\Cash Indices\\US100Cash',
  digits: 2,
  point: 0.01,
  tickSize: 0.01,
  tickValue: 0.01,
  contractSize: 1,
  volMin: 0.1,
  volMax: 100,
  volStep: 0.1,
  selected: true,
};

describe('broker-symbols', () => {
  afterEach(() => clearLiveBrokerSpecs());

  it('infers categories from MT5 symbol paths', () => {
    expect(inferCategoryFromPath('Metals\\GOLD', 'GOLD', 'CUSTOM')).toBe('METALS');
    expect(inferCategoryFromPath('CFD\\Cash Indices\\US100Cash', 'US100Cash', 'CUSTOM')).toBe('INDEX');
    expect(inferCategoryFromPath('Stocks\\NASDAQ\\AAPL.OQ', 'AAPL.OQ', 'CUSTOM')).toBe('STOCKS');
    expect(inferCategoryFromPath('Forex\\Majors\\EURUSD', 'EURUSD', 'CUSTOM')).toBe('FX MAJOR');
    expect(inferCategoryFromPath('Forex\\Crosses\\GBPJPY', 'GBPJPY', 'CUSTOM')).toBe('FX CROSS');
    expect(inferCategoryFromPath('Crypto\\BTCUSD', 'BTCUSD', 'CUSTOM')).toBe('CRYPTO');
  });

  it('converts raw MT5 specs accurately and overrides getSymbolSpec when registered', () => {
    const goldSpec = brokerInfoToSymbolSpec(XM_GOLD);
    expect(goldSpec).toMatchObject({
      code: 'GOLD',
      name: 'Gold vs US Dollar',
      category: 'METALS',
      precision: 2,
      pipSize: 0.1,
      pipValuePerLot: 10,
    });

    const nasSpec = brokerInfoToSymbolSpec(XM_US100);
    expect(nasSpec).toMatchObject({
      code: 'US100Cash',
      name: 'US 100 Cash Index',
      category: 'INDEX',
      precision: 2,
      pipSize: 0.01,
      pipValuePerLot: 0.01,
    });

    registerLiveBrokerSpecs([goldSpec, nasSpec]);
    expect(getSymbolSpec('US100Cash').precision).toBe(2);
    expect(getSymbolSpec('GOLD').name).toBe('Gold vs US Dollar');
    expect(getSymbolSpec('gold').code).toBe('GOLD');
  });

  it('migrates legacy aliases to raw MT5 symbols and collapses duplicates', () => {
    const aliases = { XAUUSD: 'GOLD', NAS100: 'US100Cash', US30: 'US30Cash', USOIL: 'OILCash' };
    const available = new Set(['GOLD', 'US100Cash', 'US30Cash', 'EURUSD', 'OILCash']);

    expect(resolveAliasToRaw('XAUUSD', aliases, available)).toBe('GOLD');
    expect(resolveAliasToRaw('gold', aliases, available)).toBe('GOLD');
    expect(resolveAliasToRaw('EURUSD', aliases, available)).toBe('EURUSD');

    const migrated = migrateSymbolListToRaw(['XAUUSD', 'US30', 'GOLD', 'NAS100', 'EURUSD', 'USOIL'], aliases, available);
    expect(migrated).toEqual(['GOLD', 'US30Cash', 'US100Cash', 'EURUSD', 'OILCash']);
  });

  it('migrates and replaces watchlist for a connected broker server without duplicate aliases', () => {
    const wl = useWatchlistStore.getState();
    wl.resetDefaults();
    wl.addSymbol('GOLD');
    wl.syncForBrokerServer(
      'XMGlobal-MT5 5',
      ['GOLD', 'EURUSD', 'US100Cash', 'US30Cash', 'OILCash', 'SILVER'],
      { XAUUSD: 'GOLD', XAGUSD: 'SILVER', NAS100: 'US100Cash', US30: 'US30Cash', USOIL: 'OILCash', EURUSD: 'EURUSD' },
    );
    const xmList = useWatchlistStore.getState().symbols;
    expect(xmList).toContain('GOLD');
    expect(xmList).toContain('US100Cash');
    expect(xmList).not.toContain('XAUUSD');
    expect(xmList.filter((s) => s === 'GOLD')).toHaveLength(1);

    wl.replaceWithMarketWatch(['GOLD', 'EURUSD']);
    expect(useWatchlistStore.getState().symbols).toEqual(['GOLD', 'EURUSD']);
    wl.resetDefaults();
  });
});
