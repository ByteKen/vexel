import { describe, expect, it } from 'vitest';
import {
  computeSessionOverlayGeometry,
  DEFAULT_SESSION_OVERLAY_CONFIG,
} from '@/lib/market/session-overlay-utils';
import type { Bar } from '@/lib/market/market.types';
import type { SessionOverlayConfig } from '@/lib/market/session-overlay-utils';

function mkBar(utcIso: string, open: number, high: number, low: number, close: number, brokerOffsetSec = 0): Bar {
  return {
    time: Math.floor(Date.parse(utcIso) / 1000) + brokerOffsetSec,
    open,
    high,
    low,
    close,
    volume: 100,
  };
}

const ENABLED: SessionOverlayConfig = {
  ...DEFAULT_SESSION_OVERLAY_CONFIG,
  enabled: true,
};

describe('computeSessionOverlayGeometry', () => {
  it('returns empty geometry when disabled or no bars', () => {
    const bars = [mkBar('2026-05-05T02:00:00Z', 100, 102, 99, 101)];
    expect(computeSessionOverlayGeometry(bars, 0, DEFAULT_SESSION_OVERLAY_CONFIG, 3600)).toEqual({
      bands: [],
      levels: [],
    });
    expect(computeSessionOverlayGeometry([], 0, ENABLED, 3600)).toEqual({
      bands: [],
      levels: [],
    });
  });

  it('computes Asia, London, and New York bands with broker offset and exact H/L', () => {
    const brokerOffset = 7200; // UTC+2 broker clock
    const bars: Bar[] = [
      mkBar('2026-05-05T01:00:00Z', 100, 105, 98, 103, brokerOffset), // Asia
      mkBar('2026-05-05T05:00:00Z', 103, 106, 97, 104, brokerOffset), // Asia
      mkBar('2026-05-05T08:00:00Z', 104, 112, 102, 110, brokerOffset), // London
      mkBar('2026-05-05T14:00:00Z', 110, 118, 108, 115, brokerOffset), // NY
    ];

    const geom = computeSessionOverlayGeometry(bars, brokerOffset, ENABLED, 3600);
    expect(geom.bands.map((b) => b.session)).toEqual(['asia', 'london', 'ny']);
    expect(geom.bands[0].high).toBe(106);
    expect(geom.bands[0].low).toBe(97);
    expect(geom.bands[1].high).toBe(112);
    expect(geom.bands[2].high).toBe(118);
  });

  it('anchors PDH/PDL, PWH/PWL, DO, and WO to their exact origin candles and skips bands on 1D', () => {
    // 2026-05-01 = Friday (prior week); 2026-05-04 = Monday (current week, prior day); 2026-05-05 = Tuesday (today)
    const bars: Bar[] = [
      mkBar('2026-05-01T10:00:00Z', 200, 225, 195, 210),
      mkBar('2026-05-01T14:00:00Z', 210, 215, 190, 205),
      mkBar('2026-05-04T00:00:00Z', 206, 212, 204, 211), // Weekly open = 206
      mkBar('2026-05-04T09:00:00Z', 211, 220, 209, 218), // PDH = 220
      mkBar('2026-05-04T15:00:00Z', 218, 219, 201, 208), // PDL = 201
      mkBar('2026-05-05T00:00:00Z', 209, 214, 207, 213), // Daily open = 209
    ];

    const dailyGeom = computeSessionOverlayGeometry(bars, 0, ENABLED, 86_400);
    expect(dailyGeom.bands).toHaveLength(0);

    const byId = new Map(dailyGeom.levels.map((l) => [l.id, l]));
    expect(byId.get('PDH')).toMatchObject({ price: 220, startTime: bars[3].time });
    expect(byId.get('PDL')).toMatchObject({ price: 201, startTime: bars[4].time });
    expect(byId.get('PWH')).toMatchObject({ price: 225, startTime: bars[0].time });
    expect(byId.get('PWL')).toMatchObject({ price: 190, startTime: bars[1].time });
    expect(byId.get('DO')).toMatchObject({ price: 209, startTime: bars[5].time });
    expect(byId.get('WO')).toMatchObject({ price: 206, startTime: bars[2].time });
  });
});
