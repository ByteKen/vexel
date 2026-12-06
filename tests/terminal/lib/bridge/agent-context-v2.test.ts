import { describe, expect, it } from 'vitest';
import { isMarketContextV2, toOverlayStructure } from '@/lib/bridge/agent-context-utils';
import type { MarketContextV2Snapshot } from '@/lib/bridge/agent-context-v2.types';

describe('agent-context-v2 adapter helpers', () => {
  it('identifies v2 snapshots and projects overlay levels cleanly', () => {
    const snap: MarketContextV2Snapshot = {
      schema: 'vexel.market_context.v2',
      tsUtc: '2026-12-05T06:36:36Z',
      symbol: 'GOLD',
      timeframe: '5m',
      dataReady: true,
      connected: true,
      mt5BridgeRttMs: 1.2,
      executionMode: 'READ_ONLY_GHOST_ONLY',
      estimatedTokens: 1420,
      buildMs: 0.9,
      regime: {
        state: 'LOW_LIQ_ROLLOVER',
        trendState: 'BULLISH_EXPANSION',
        efficiencyRatio20: 0.64,
        atr14: 4.66,
        atrPercentile60: 42,
        volumeRatio: 0.38,
        session: 'ROLLOVER',
        tradabilityFlags: ['LOW_LIQUIDITY_ROLLOVER'],
      },
      sessions: {
        pdh: 3777.61,
        pdl: 3645.16,
        vwapSession: 3711.24,
        ema21: 3784.12,
      },
      structure: {
        bias: 'BULLISH',
        barCount: 80,
        dealingRange: { low: 3754.84, high: 3796.04, equilibrium: 3775.44, pricePosPct: 95.9, zone: 'EXTREME_PREMIUM' },
        lastExternalEvent: {
          id: 'choch_1796418300', kind: 'CHOCH', scope: 'EXTERNAL', direction: 'UP',
          level: 3772.9, closePrice: 3782.69, time: 1796418300,
          breakMarginAtr: 2.1, displacementAtr: 2.52, closeStrength: 0.92, volumeRatio: 0.98, quality: 'STRONG',
        },
        lastInternalEvent: {
          id: 'bos_1796428200', kind: 'BOS', scope: 'INTERNAL', direction: 'UP',
          level: 3789.53, closePrice: 3794.87, time: 1796428200,
          breakMarginAtr: 1.15, displacementAtr: 0.99, closeStrength: 0.87, volumeRatio: 0.44, quality: 'MODERATE',
        },
        swings: [{ id: 'sw_ext_1', scope: 'EXTERNAL', kind: 'LOW', label: 'LL', time: 1796415600, price: 3754.84 }],
      },
      pois: {
        fvgs: [],
        orderBlocks: [],
        liquidityPools: [],
        recentSweeps: [{
          id: 'swp_1', kind: 'SWING_HIGH_SWEEP', level: 3788.94, wickExtreme: 3789.53,
          penetrationAtr: 0.13, rejectionCloseStrength: 0.59, barsAgo: 12, time: 1796424900,
        }],
      },
    };

    expect(isMarketContextV2(snap)).toBe(true);
    const overlay = toOverlayStructure(snap);
    expect(overlay).not.toBeNull();
    expect(overlay?.bias).toBe('BULLISH');
    expect(overlay?.atr14).toBe(4.66);
    expect(overlay?.pdh).toBe(3777.61);
    expect(overlay?.lastChoch?.level).toBe(3772.9);
    expect(overlay?.lastBos?.level).toBe(3789.53);
    expect(overlay?.sweeps).toHaveLength(1);
  });
});
