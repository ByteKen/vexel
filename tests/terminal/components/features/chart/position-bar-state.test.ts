import { describe, expect, it } from 'vitest';
import { getSymbolSpec } from '@/constants/symbols';
import { computeSpawnPrice, validateDraftProtection } from '@/components/features/chart/position-bar-state';

describe('position-bar-state', () => {
  it('spawns visible SL below and TP above for LONG (and mirrored for SHORT)', () => {
    const spec = getSymbolSpec('BTCUSD');
    const quote = { bid: 44376.75, ask: 44416.75 };
    const range = { from: 43800, to: 45200 };

    const longSl = computeSpawnPrice({ side: 'LONG', entry: 44416.75 }, 'sl', range, quote, spec);
    const longTp = computeSpawnPrice({ side: 'LONG', entry: 44416.75 }, 'tp', range, quote, spec);
    expect(longSl).toBeLessThan(quote.bid);
    expect(longSl).toBeGreaterThan(range.from);
    expect(longTp).toBeGreaterThan(quote.ask);
    expect(longTp).toBeLessThan(range.to);

    const shortSl = computeSpawnPrice({ side: 'SHORT', entry: 44376.75 }, 'sl', range, quote, spec);
    const shortTp = computeSpawnPrice({ side: 'SHORT', entry: 44376.75 }, 'tp', range, quote, spec);
    expect(shortSl).toBeGreaterThan(quote.ask);
    expect(shortTp).toBeLessThan(quote.bid);
  });

  it('validates side polarity and allows zero (unset/removed) SL or TP', () => {
    const quote = { bid: 3794.0, ask: 3794.5 };
    expect(validateDraftProtection({ side: 'LONG', entry: 3790 }, 0, 0, quote)).toBeNull();
    expect(validateDraftProtection({ side: 'LONG', entry: 3790 }, 3785, 3810, quote)).toBeNull();
    expect(validateDraftProtection({ side: 'LONG', entry: 3790 }, 3796, 0, quote)).toContain('below Bid');
    expect(validateDraftProtection({ side: 'LONG', entry: 3790 }, 0, 3792, quote)).toContain('above Ask');
    expect(validateDraftProtection({ side: 'SHORT', entry: 3798 }, 3790, 0, quote)).toContain('above Ask');
    expect(validateDraftProtection({ side: 'SHORT', entry: 3798 }, 0, 3802, quote)).toContain('below Bid');
  });
});
