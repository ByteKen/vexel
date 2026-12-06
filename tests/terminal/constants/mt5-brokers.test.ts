import { describe, expect, it } from 'vitest';
import { buildServerSuggestions } from '@/constants/mt5-brokers';

describe('mt5-brokers', () => {
  it('returns only locally detected MT5 servers, deduplicated case-insensitively', () => {
    const res = buildServerSuggestions(['BrokerA-Live01', 'brokera-live01', 'DemoServer'], '');
    expect(res).toEqual([
      { server: 'BrokerA-Live01', broker: 'BrokerA' },
      { server: 'DemoServer', broker: 'MT5 Server' },
    ]);
    expect(buildServerSuggestions([], '')).toEqual([]);
  });

  it('filters and ranks exact and prefix matches first without hardcoded brokers', () => {
    const res = buildServerSuggestions(
      ['Alpha-Demo', 'Beta-MT5 2', 'Beta-MT5'],
      'beta-mt5',
    );
    expect(res.map((o) => o.server)).toEqual(['Beta-MT5', 'Beta-MT5 2']);
    expect(buildServerSuggestions(['Alpha-Demo'], 'nonexistent')).toEqual([]);
  });
});
