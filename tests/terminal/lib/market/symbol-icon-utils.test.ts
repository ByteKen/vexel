import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearIconCache,
  extractTickerFromDescription,
  getCachedIconUrl,
  getRemoteIconCandidates,
  isIconUrlFailed,
  markIconExhausted,
  markIconResolved,
  markIconUrlFailed,
  normalizeIconTicker,
  resolveIconTicker,
} from '@/lib/market/symbol-icon-utils';

describe('symbol-icon-utils', () => {
  beforeEach(() => clearIconCache());

  it('normalizes MT5 broker stock and crypto suffixes without breaking real tickers', () => {
    expect(normalizeIconTicker('#AAPL')).toBe('AAPL');
    expect(normalizeIconTicker('AAPL.US')).toBe('AAPL');
    expect(normalizeIconTicker('NVDA.NAS')).toBe('NVDA');
    expect(normalizeIconTicker('TSLAm')).toBe('TSLA');
    expect(normalizeIconTicker('US.MSFT')).toBe('MSFT');
    expect(normalizeIconTicker('BRK.B')).toBe('BRK.B');
    expect(normalizeIconTicker('IBM')).toBe('IBM');
    expect(normalizeIconTicker('CRM')).toBe('CRM');
    expect(normalizeIconTicker('ARM')).toBe('ARM');
    expect(normalizeIconTicker('DOGEUSDm')).toBe('DOGEUSD');
    expect(normalizeIconTicker('Nvidia_turbo')).toBe('NVIDIA');
  });

  it('extracts real exchange tickers from MT5 broker symbol descriptions', () => {
    expect(extractTickerFromDescription('NVIDIA Corp (NVDA.OQ)')).toBe('NVDA');
    expect(extractTickerFromDescription('Tesla Inc (TSLA.OQ)')).toBe('TSLA');
    expect(extractTickerFromDescription('Invitation Homes Inc (INVH.N)')).toBe('INVH');
    expect(extractTickerFromDescription('Veolia Environnement SA (VIE.PA)')).toBe('VIE');
    expect(extractTickerFromDescription('Berkshire Hathaway (BRKb.N)')).toBe('BRK.B');
    expect(resolveIconTicker('Nvidia', 'NVIDIA Corp (NVDA.OQ)')).toBe('NVDA');
    expect(resolveIconTicker('Nvidia_turbo', 'NVIDIA Corp (NVDA.OQ)')).toBe('NVDA');
    expect(resolveIconTicker('Tesla', 'Tesla Inc (TSLA.OQ)')).toBe('TSLA');

    const nvda = getRemoteIconCandidates('Nvidia', 'NVIDIA Corp (NVDA.OQ)');
    expect(nvda[0]).toBe('https://cdn.jsdelivr.net/gh/nvstly/icons@main/ticker_icons/NVDA.png');
    const tsla = getRemoteIconCandidates('Tesla', 'Tesla Inc (TSLA.OQ)');
    expect(tsla[0]).toBe('https://cdn.jsdelivr.net/gh/nvstly/icons@main/ticker_icons/TSLA.png');
  });

  it('builds prioritized jsDelivr candidate URLs for stocks and crypto pairs', () => {
    const aapl = getRemoteIconCandidates('AAPL.US');
    expect(aapl[0]).toBe('https://cdn.jsdelivr.net/gh/nvstly/icons@main/ticker_icons/AAPL.png');
    expect(aapl[1]).toBe('https://cdn.jsdelivr.net/gh/davidepalazzo/ticker-logos@master/ticker_icons/AAPL.png');

    const brk = getRemoteIconCandidates('BRK.B');
    expect(brk).toContain('https://cdn.jsdelivr.net/gh/nvstly/icons@main/ticker_icons/BRK.B.png');
    expect(brk).toContain('https://cdn.jsdelivr.net/gh/nvstly/icons@main/ticker_icons/BRK-B.png');

    const doge = getRemoteIconCandidates('DOGEUSDm');
    expect(doge[0]).toBe('https://cdn.jsdelivr.net/gh/nvstly/icons@main/crypto_icons/DOGE.png');
    expect(doge[1]).toBe('https://cdn.jsdelivr.net/npm/cryptocurrency-icons@0.18.1/svg/color/doge.svg');

    const pepe = getRemoteIconCandidates('1000PEPEUSDT');
    expect(pepe[0]).toBe('https://cdn.jsdelivr.net/gh/nvstly/icons@main/crypto_icons/PEPE.png');

    expect(getRemoteIconCandidates('')).toEqual([]);
  });

  it('caches resolved URLs, failed URLs, and exhausted symbols to prevent retries', () => {
    expect(getCachedIconUrl('AAPL')).toBeUndefined();
    markIconResolved('AAPL', 'https://example.com/aapl.png');
    expect(getCachedIconUrl('AAPL')).toBe('https://example.com/aapl.png');

    markIconUrlFailed('https://example.com/missing.png');
    expect(isIconUrlFailed('https://example.com/missing.png')).toBe(true);

    markIconExhausted('CUSTOMXYZ');
    expect(getCachedIconUrl('CUSTOMXYZ')).toBeNull();
  });
});
