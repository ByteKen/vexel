import { describe, expect, it } from 'vitest';
import { getSymbolSpec, stripBrokerSuffix } from '@/constants/symbols';
import { useWatchlistStore } from '@/stores/watchlist-state';

describe('symbols & watchlist', () => {
  it('strips common MT5 broker suffixes and resolves catalog aliases or inferred specs', () => {
    expect(stripBrokerSuffix('GOLD#')).toBe('GOLD');
    expect(stripBrokerSuffix('EURUSDm')).toBe('EURUSD');
    expect(stripBrokerSuffix('US100Cash')).toBe('US100');
    expect(stripBrokerSuffix('GBPJPY.raw')).toBe('GBPJPY');

    expect(getSymbolSpec('EURUSDm')).toMatchObject({ code: 'EURUSDm', precision: 5, category: 'FX MAJOR' });
    expect(getSymbolSpec('EURNZD')).toMatchObject({ code: 'EURNZD', precision: 5, pipSize: 0.0001, category: 'FX CROSS' });
    expect(getSymbolSpec('NZDJPY')).toMatchObject({ code: 'NZDJPY', precision: 3, pipSize: 0.01, category: 'FX CROSS' });
    expect(getSymbolSpec('GOLDmicro')).toMatchObject({ code: 'GOLDmicro', precision: 2, category: 'METALS' });
    expect(getSymbolSpec('BTCUSD')).toMatchObject({ code: 'BTCUSD', precision: 2, category: 'CRYPTO' });
  });

  it('adds, toggles, and removes watchlist symbols while always keeping at least one symbol', () => {
    const store = useWatchlistStore.getState();
    store.resetDefaults();
    const defaults = useWatchlistStore.getState().symbols;
    expect(defaults.length).toBeGreaterThanOrEqual(12);
    expect(defaults).toContain('XAUUSD');
    expect(defaults).toContain('GBPUSD');
    expect(defaults).toContain('BTCUSD');

    store.addSymbol('solusd');
    expect(useWatchlistStore.getState().symbols).toContain('SOLUSD');
    store.addSymbol('SOLUSD'); // deduped
    expect(useWatchlistStore.getState().symbols.filter((s) => s === 'SOLUSD')).toHaveLength(1);

    expect(store.toggleSymbol('SOLUSD')).toBe(false);
    expect(useWatchlistStore.getState().symbols).not.toContain('SOLUSD');

    for (const s of [...useWatchlistStore.getState().symbols].reverse()) {
      store.removeSymbol(s);
    }
    expect(useWatchlistStore.getState().symbols).toEqual(['XAUUSD']);
    store.resetDefaults();
  });
});
