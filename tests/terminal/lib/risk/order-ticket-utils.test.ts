import { describe, expect, it } from 'vitest';
import { SYMBOLS } from '@/constants/symbols';
import {
  inferPendingDirectionHint,
  resolveOrderLevels,
  validateOrderSide,
} from '@/lib/risk/order-ticket-utils';

describe('order-ticket-utils', () => {
  const gold = SYMBOLS.XAUUSD;

  it('validates SELL LIMIT above bid and rejects BUY LIMIT above ask', () => {
    const sell = validateOrderSide({
      orderType: 'LIMIT', side: 'SHORT', entry: 3648.5, sl: 3654.5, tp: 3630.5,
      bid: 3645.67, ask: 3646.22, spec: gold,
    });
    expect(sell.valid).toBe(true);
    expect(sell.triggerPrice).toBe(3648.5);
    expect(sell.distanceLabel).toContain('+28.3p above Bid');

    const buy = validateOrderSide({
      orderType: 'LIMIT', side: 'LONG', entry: 3648.5, sl: 3640, tp: 3660,
      bid: 3645.67, ask: 3646.22, spec: gold,
    });
    expect(buy.valid).toBe(false);
    expect(buy.reason).toContain('< Ask');
  });

  it('validates STOP order polarity and SL/TP placement', () => {
    const buyStop = validateOrderSide({
      orderType: 'STOP', side: 'LONG', entry: 3652, sl: 3644, tp: 3670,
      bid: 3645.67, ask: 3646.22, spec: gold,
    });
    expect(buyStop.valid).toBe(true);

    const badSl = validateOrderSide({
      orderType: 'LIMIT', side: 'SHORT', entry: 3648.5, sl: 3640, tp: 3630.5,
      bid: 3645.67, ask: 3646.22, spec: gold,
    });
    expect(badSl.valid).toBe(false);
    expect(badSl.reason).toBe('SL must be above entry');
  });

  it('preserves exact entry, SL, and TP for LIMIT and STOP orders instead of live bid/ask', () => {
    const resolved = resolveOrderLevels({
      orderType: 'LIMIT', side: 'SHORT',
      entryInput: '3648.50', slInput: '3654.50', tpInput: '3630.50',
      bid: 3645.67, ask: 3646.22, stopPips: 60, targetPips: 180, spec: gold,
    });
    expect(resolved).toEqual({ entry: 3648.5, sl: 3654.5, tp: 3630.5 });
  });

  it('infers clear pending direction hint from entry relative to bid/ask', () => {
    const hint = inferPendingDirectionHint('LIMIT', 3648.5, 3645.67, 3646.22, gold);
    expect(hint?.side).toBe('SHORT');
    expect(hint?.label).toContain('SELL LIMIT');

    const inside = inferPendingDirectionHint('LIMIT', 3646.0, 3645.67, 3646.22, gold);
    expect(inside?.side).toBeNull();
  });
});
