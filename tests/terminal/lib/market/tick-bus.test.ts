import { describe, expect, it, vi } from 'vitest';
import { TickBus } from '@/lib/market/tick-bus';
import type { Quote } from '@/lib/market/market.types';

function makeQuote(symbol: Quote['symbol'], mid: number): Quote {
  return {
    symbol,
    bid: mid - 0.08,
    ask: mid + 0.08,
    mid,
    spreadPips: 1.6,
    timestampMs: 1_700_000_000_000,
    change: 1.2,
    changePct: 0.03,
    ema21: mid - 2,
    vwap: mid - 3,
    bar: { time: 1_700_000_000, open: mid - 1, high: mid + 1, low: mid - 2, close: mid, volume: 120 },
  };
}

describe('TickBus', () => {
  it('delivers immediate quotes to symbol and global listeners', () => {
    const bus = new TickBus();
    const goldFn = vi.fn();
    const allFn = vi.fn();

    const unsubGold = bus.subscribe('XAUUSD', goldFn);
    const unsubAll = bus.subscribeAll(allFn);

    bus.publish(makeQuote('XAUUSD', 3736.5), true);
    bus.publish(makeQuote('EURUSD', 1.0542), true);

    expect(goldFn).toHaveBeenCalledTimes(1);
    expect(allFn).toHaveBeenCalledTimes(2);
    expect(bus.getLatest('XAUUSD')?.mid).toBe(3736.5);

    unsubGold();
    unsubAll();
    bus.publish(makeQuote('XAUUSD', 3738.0), true);
    expect(goldFn).toHaveBeenCalledTimes(1);
    expect(allFn).toHaveBeenCalledTimes(2);
  });

  it('replays latest cached quote immediately upon subscription', () => {
    const bus = new TickBus();
    bus.publish(makeQuote('NAS100', 21415.0), true);
    const spy = vi.fn();
    bus.subscribe('NAS100', spy);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][0].mid).toBe(21415.0);
  });

  it('marks symbol live only after stream broker timestamp advances past previous stream tick', () => {
    const bus = new TickBus();
    const base = makeQuote('GOLD', 3794.33);
    // History seed (immediate=true) does not register a live broker tick
    bus.publish(base, true, 10_000);
    expect(bus.getLastBrokerTickMs('GOLD')).toBeNull();
    expect(bus.getLastLiveAt('GOLD')).toBeNull();

    // First forced weekend quote records timestamp without marking live
    bus.publish({ ...base, timestampMs: base.timestampMs + 60_000 }, false, 11_000);
    expect(bus.getLastBrokerTickMs('GOLD')).toBe(base.timestampMs + 60_000);
    expect(bus.getLastLiveAt('GOLD')).toBeNull();

    // Repeated frozen quote still not live
    bus.publish({ ...base, timestampMs: base.timestampMs + 60_000 }, false, 15_000);
    expect(bus.getLastLiveAt('GOLD')).toBeNull();

    // Advancing live tick marks liveAt
    bus.publish({ ...base, timestampMs: base.timestampMs + 61_200 }, false, 16_200);
    expect(bus.getLastLiveAt('GOLD')).toBe(16_200);
  });
});
