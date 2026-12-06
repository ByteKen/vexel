import { describe, expect, it } from 'vitest';
import {
  countTodayHighImpact,
  formatCacheAge,
  formatEventCountdown,
  isEconCacheFresh,
  normalizeImpact,
  symbolCurrencies,
} from '@/lib/history/economic-calendar-utils';
import type { EconomicCalendarEvent } from '@/lib/bridge/mt5-mappers';

describe('economic-calendar-utils', () => {
  it('maps trading symbols and broker suffixes to relevant macro currencies', () => {
    expect(symbolCurrencies('XAUUSD')).toEqual(['USD']);
    expect(symbolCurrencies('XAUUSDm')).toEqual(['USD']);
    expect(symbolCurrencies('EURUSD')).toEqual(['EUR', 'USD']);
    expect(symbolCurrencies('GBPJPY.pro')).toEqual(['GBP', 'JPY']);
    expect(symbolCurrencies('NAS100')).toEqual(['USD']);
    expect(symbolCurrencies('GER40')).toEqual(['EUR']);
    expect(symbolCurrencies('UK100')).toEqual(['GBP']);
    expect(symbolCurrencies('JP225')).toEqual(['JPY']);
    expect(symbolCurrencies('BTCUSD')).toEqual(['USD']);
  });

  it('formats countdown buckets accurately', () => {
    const now = Date.UTC(2026, 11, 4, 12, 0, 0);
    expect(formatEventCountdown(now - 5 * 60_000, now)).toBe('Past');
    expect(formatEventCountdown(now + 30_000, now)).toBe('Now');
    expect(formatEventCountdown(now + 24 * 60_000, now)).toBe('in 24m');
    expect(formatEventCountdown(now + 135 * 60_000, now)).toBe('in 2h 15m');
    expect(formatEventCountdown(now + 50 * 3_600_000, now)).toBe('in 2d 2h');
  });

  it('normalizes impacts and counts only upcoming high-impact events for today', () => {
    expect(normalizeImpact('High')).toBe('high');
    expect(normalizeImpact('Medium')).toBe('medium');
    expect(normalizeImpact('Holiday')).toBe('holiday');
    expect(normalizeImpact('Low')).toBe('low');

    const nowDate = new Date(2026, 11, 4, 10, 0, 0);
    const nowMs = nowDate.getTime();
    const events: EconomicCalendarEvent[] = [
      { title: 'Past CPI', country: 'USD', date: new Date(2026, 11, 4, 8, 30, 0).toISOString(), impact: 'High', forecast: '2.6%', previous: '2.7%' },
      { title: 'Upcoming NFP', country: 'USD', date: new Date(2026, 11, 4, 13, 30, 0).toISOString(), impact: 'High', forecast: '185K', previous: '175K' },
      { title: 'Medium PMI', country: 'EUR', date: new Date(2026, 11, 4, 14, 0, 0).toISOString(), impact: 'Medium', forecast: '50.1', previous: '49.8' },
      { title: 'Tomorrow High', country: 'GBP', date: new Date(2026, 11, 5, 9, 0, 0).toISOString(), impact: 'High', forecast: '1.0%', previous: '0.9%' },
    ];
    expect(countTodayHighImpact(events, nowMs)).toBe(1);
  });

  it('checks cache freshness and formats cache age', () => {
    const now = Date.UTC(2026, 11, 4, 12, 0, 0);
    expect(isEconCacheFresh(now - 10 * 60_000, now)).toBe(true);
    expect(isEconCacheFresh(now - 61 * 60_000, now)).toBe(false);
    expect(formatCacheAge(now - 20_000, now)).toBe('just now');
    expect(formatCacheAge(now - 12 * 60_000, now)).toBe('12m ago');
    expect(formatCacheAge(now - 95 * 60_000, now)).toBe('1h 35m ago');
  });
});
