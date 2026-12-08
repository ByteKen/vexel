import { beforeEach, describe, expect, it } from 'vitest';
import {
  ALL_TIMEFRAME_VISIBILITY,
  computeConfigurableEma,
  computeConfigurableVwap,
  DEFAULT_EMA_CONFIG,
  DEFAULT_VWAP_CONFIG,
  hexWithAlpha,
  isVisibleOnTimeframe,
  publishVolumeReadout,
  readIndicatorSource,
  subscribeVolumeReadout,
} from '@/lib/market/indicator-settings-utils';
import { useIndicatorSettingsStore } from '@/stores/indicator-settings-state';
import type { Bar } from '@/lib/market/market.types';

function makeSeries(closes: number[], startSec = 1_704_067_200, stepSec = 3600): Bar[] {
  // 2024-01-01T00:00:00Z (Monday)
  return closes.map((close, idx) => ({
    time: startSec + idx * stepSec,
    open: close - 1,
    high: close + 2,
    low: close - 2,
    close,
    volume: 100 + idx * 10,
  }));
}

describe('indicator-settings-utils', () => {
  it('reads all standard OHLCV price sources', () => {
    const bar: Bar = { time: 100, open: 10, high: 20, low: 6, close: 14, volume: 50 };
    expect(readIndicatorSource(bar, 'open')).toBe(10);
    expect(readIndicatorSource(bar, 'high')).toBe(20);
    expect(readIndicatorSource(bar, 'low')).toBe(6);
    expect(readIndicatorSource(bar, 'close')).toBe(14);
    expect(readIndicatorSource(bar, 'hl2')).toBe(13);
    expect(readIndicatorSource(bar, 'hlc3')).toBeCloseTo((20 + 6 + 14) / 3, 6);
    expect(readIndicatorSource(bar, 'ohlc4')).toBe(12.5);
  });

  it('computes configurable EMA with custom length, source, and positive/negative offset', () => {
    const bars = makeSeries([10, 20, 30, 40, 50, 60], 1_704_067_200, 60);
    const plain = computeConfigurableEma(bars, { ...DEFAULT_EMA_CONFIG, length: 3, source: 'close', offset: 0 }, 2, 60);
    expect(plain.map((p) => p.value)).toEqual([10, 15, 22.5, 31.25, 40.63, 50.31]);
    expect(plain.map((p) => p.time)).toEqual(bars.map((b) => b.time));

    const fwd = computeConfigurableEma(bars, { ...DEFAULT_EMA_CONFIG, length: 3, source: 'close', offset: 2 }, 2, 60);
    expect(fwd.map((p) => p.value)).toEqual([10, 15, 22.5, 31.25, 40.63, 50.31]);
    expect(fwd[0].time).toBe(bars[2].time);
    expect(fwd[5].time).toBe(bars[5].time + 120);

    const back = computeConfigurableEma(bars, { ...DEFAULT_EMA_CONFIG, length: 3, source: 'high', offset: -1 }, 2, 60);
    expect(back[0].time).toBe(bars[0].time);
    expect(back[0].value).toBe(17);
  });

  it('resets VWAP on session (daily UTC) vs weekly boundaries', () => {
    // Day 1 (Mon 2024-01-01): 2 bars at 00:00 and 12:00; Day 2 (Tue 2024-01-02): 1 bar at 00:00; Next Mon (2024-01-08): 1 bar
    const bars: Bar[] = [
      { time: 1_704_067_200, open: 100, high: 100, low: 100, close: 100, volume: 10 },
      { time: 1_704_110_400, open: 120, high: 120, low: 120, close: 120, volume: 10 },
      { time: 1_704_153_600, open: 200, high: 200, low: 200, close: 200, volume: 10 },
      { time: 1_704_672_000, open: 300, high: 300, low: 300, close: 300, volume: 10 },
    ];
    const daily = computeConfigurableVwap(bars, { ...DEFAULT_VWAP_CONFIG, anchor: 'session', source: 'close' }, 2);
    expect(daily.map((p) => p.value)).toEqual([100, 110, 200, 300]);

    const weekly = computeConfigurableVwap(bars, { ...DEFAULT_VWAP_CONFIG, anchor: 'weekly', source: 'close' }, 2);
    expect(weekly[0].value).toBe(100);
    expect(weekly[1].value).toBe(110);
    expect(weekly[2].value).toBe(140); // stays anchored through Tuesday of the same week
    expect(weekly[3].value).toBe(300); // resets on next Monday
  });

  it('evaluates timeframe visibility buckets including custom intervals', () => {
    const intradayOnly = { ...ALL_TIMEFRAME_VISIBILITY, days: false, weeks: false, months: false };
    expect(isVisibleOnTimeframe(intradayOnly, '1m')).toBe(true);
    expect(isVisibleOnTimeframe(intradayOnly, '45m')).toBe(true);
    expect(isVisibleOnTimeframe(intradayOnly, '2H')).toBe(true);
    expect(isVisibleOnTimeframe(intradayOnly, '1D')).toBe(false);
    expect(isVisibleOnTimeframe(intradayOnly, '1W')).toBe(false);
    expect(isVisibleOnTimeframe(intradayOnly, '3M')).toBe(false);
    expect(isVisibleOnTimeframe(undefined, '1D')).toBe(true);
  });

  it('converts 6-digit hex colors to rgba strings and leaves invalid strings unchanged', () => {
    expect(hexWithAlpha('#2962ff', 0.5)).toBe('rgba(41, 98, 255, 0.5)');
    expect(hexWithAlpha('rgba(1,2,3,0.4)', 0.25)).toBe('rgba(1,2,3,0.4)');
  });

  it('publishes and replays live volume readouts to subscribers', () => {
    const seen: Array<{ volume: number | null; rising: boolean }> = [];
    publishVolumeReadout(420, false);
    const unsub = subscribeVolumeReadout((r) => seen.push(r));
    publishVolumeReadout(512, true);
    unsub();
    expect(seen).toEqual([{ volume: 420, rising: false }, { volume: 512, rising: true }]);
  });
});

describe('useIndicatorSettingsStore', () => {
  beforeEach(() => {
    useIndicatorSettingsStore.getState().resetEma();
    useIndicatorSettingsStore.getState().resetVwap();
    useIndicatorSettingsStore.getState().resetVolume();
    useIndicatorSettingsStore.getState().resetScriptPrefs('scr-1');
    useIndicatorSettingsStore.getState().closeSettings();
  });

  it('updates and resets built-in and script indicator settings', () => {
    const store = useIndicatorSettingsStore.getState();
    store.updateEma({ length: 9, source: 'hlc3', color: '#2962ff', hidden: true });
    expect(useIndicatorSettingsStore.getState().ema.length).toBe(9);
    expect(useIndicatorSettingsStore.getState().ema.source).toBe('hlc3');
    expect(useIndicatorSettingsStore.getState().ema.hidden).toBe(true);
    store.resetEma();
    expect(useIndicatorSettingsStore.getState().ema.length).toBe(DEFAULT_EMA_CONFIG.length);
    expect(useIndicatorSettingsStore.getState().ema.hidden).toBe(false);

    store.updateScriptPlotStyle('scr-1', 'p_1', { color: '#ef4444', lineWidth: 3, visible: false });
    expect(useIndicatorSettingsStore.getState().scriptPrefs['scr-1']?.plotStyles.p_1).toEqual({
      color: '#ef4444', lineWidth: 3, visible: false,
    });
    store.updateScriptPrefs('scr-1', { hidden: true });
    expect(useIndicatorSettingsStore.getState().scriptPrefs['scr-1']?.hidden).toBe(true);
    store.resetScriptPrefs('scr-1');
    expect(useIndicatorSettingsStore.getState().scriptPrefs['scr-1']).toBeUndefined();
  });
});
