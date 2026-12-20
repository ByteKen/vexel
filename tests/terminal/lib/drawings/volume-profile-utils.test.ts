import { describe, expect, it } from 'vitest';
import {
  computeVolumeProfile,
  DEFAULT_VP_ROWS,
  resolveVpIntrabarTimeframe,
} from '@/lib/drawings/volume-profile-utils';
import type { Bar } from '@/lib/market/market.types';

function mkBar(time: number, open: number, high: number, low: number, close: number, volume: number): Bar {
  return { time, open, high, low, close, volume };
}

describe('volume-profile-utils', () => {
  it('resolves TradingView-aligned intrabar timeframes by chart interval', () => {
    expect(resolveVpIntrabarTimeframe(60)).toBeNull();
    expect(resolveVpIntrabarTimeframe(300)).toBe('1m');
    expect(resolveVpIntrabarTimeframe(900)).toBe('1m');
    expect(resolveVpIntrabarTimeframe(3_600)).toBe('5m');
    expect(resolveVpIntrabarTimeframe(14_400)).toBe('5m');
    expect(resolveVpIntrabarTimeframe(86_400)).toBe('15m');
    expect(resolveVpIntrabarTimeframe(604_800)).toBe('1H');
  });

  it('uses 1m intrabars across the full final chart bar window instead of smearing wicks uniformly', () => {
    // One 5m bar spanning 100..120 (huge upper wick) where 4 of the 5 intrabars traded down near 101..104
    const chartBars: Bar[] = [
      mkBar(1000, 102, 120, 100, 103, 500),
      mkBar(1300, 103, 106, 101, 104, 500),
    ];
    const intra1m: Bar[] = [
      mkBar(1000, 102, 104, 100, 103, 120),
      mkBar(1060, 103, 104, 101, 102, 120),
      mkBar(1120, 102, 120, 102, 103, 20), // thin spike wick!
      mkBar(1180, 103, 104, 101, 102, 120),
      mkBar(1240, 102, 104, 101, 103, 120),
      // Intrabars inside the second 5m candle (1300..1540)
      mkBar(1300, 103, 105, 102, 104, 100),
      mkBar(1360, 104, 105, 102, 103, 100),
      mkBar(1420, 103, 106, 102, 104, 100),
      mkBar(1480, 104, 105, 102, 103, 100),
      mkBar(1540, 103, 105, 101, 104, 100),
    ];

    const vp = computeVolumeProfile(chartBars, 1000, 1300, DEFAULT_VP_ROWS, 0.7, {
      chartStepSec: 300,
      intrabarBars: intra1m,
      intrabarTf: '1m',
    });

    expect(vp).not.toBeNull();
    expect(vp!.rows).toHaveLength(24);
    expect(vp!.sourceTf).toBe('1m');
    expect(vp!.barCount).toBe(10); // includes 1360..1540 inside final 5m candle
    expect(vp!.pocPrice).toBeGreaterThanOrEqual(101);
    expect(vp!.pocPrice).toBeLessThanOrEqual(105);
    expect(vp!.vahPrice).toBeLessThan(110); // upper spike wick stays outside 70% Value Area
  });

  it('falls back cleanly to chart bars when intrabar history does not cover the window', () => {
    const chartBars: Bar[] = [
      mkBar(1000, 100, 104, 99, 103, 200),
      mkBar(1300, 103, 108, 102, 107, 300),
    ];
    // Intrabar data only starts much later -> must fall back cleanly instead of clipping
    const staleIntra: Bar[] = [mkBar(9000, 105, 106, 104, 105, 50)];

    const vp = computeVolumeProfile(chartBars, 1000, 1300, 24, 0.7, {
      chartStepSec: 300,
      intrabarBars: staleIntra,
      intrabarTf: '1m',
    });
    expect(vp).not.toBeNull();
    expect(vp!.sourceTf).toBeUndefined();
    expect(vp!.barCount).toBe(2);
  });
});
