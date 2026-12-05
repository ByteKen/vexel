import { describe, expect, it } from 'vitest';
import { buildServerSuggestions } from './mt5-brokers';

describe('mt5-brokers', () => {
  it('prioritizes locally detected MT5 servers and deduplicates against built-in directory', () => {
    const res = buildServerSuggestions(['XMGlobal-MT5 5', 'CustomBroker-Live01'], '');
    expect(res.detected.map((o) => o.server)).toEqual(['XMGlobal-MT5 5', 'CustomBroker-Live01']);
    expect(res.detected[0].broker).toBe('XM Global');
    expect(res.detected[1].broker).toBe('CustomBroker');
    expect(res.directory.some((o) => o.server === 'XMGlobal-MT5 5')).toBe(false);
    expect(res.directory.some((o) => o.server === 'XMGlobal-MT5 2')).toBe(true);
  });

  it('filters by broker company name or exact server name when no session exists', () => {
    const byBroker = buildServerSuggestions([], 'ic markets');
    expect(byBroker.detected).toHaveLength(0);
    expect(byBroker.directory.length).toBeGreaterThan(0);
    expect(byBroker.directory.every((o) => o.broker === 'IC Markets')).toBe(true);

    const byServer = buildServerSuggestions(['XMGlobal-MT5 5'], 'ftmo-demo');
    expect(byServer.detected).toHaveLength(0);
    expect(byServer.directory[0]?.server).toBe('FTMO-Demo');
  });
});
