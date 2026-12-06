import { describe, expect, it } from 'vitest';
import { formatCrosshairTime12h } from '@/lib/market/chart-time-utils';
import {
  DEFAULT_CHART_APPEARANCE,
  resolveTimezoneOffsetMin,
  useChartAppearanceStore,
} from '@/stores/chart-appearance-state';

describe('chart-appearance-state', () => {
  it('updates individual options, applies presets, and resets to defaults', () => {
    const store = useChartAppearanceStore.getState();
    store.resetAppearance();
    expect(useChartAppearanceStore.getState().appearance).toEqual(DEFAULT_CHART_APPEARANCE);

    store.updateAppearance({ showBody: false, bullBody: '#123456', timezone: 'asia_manila' });
    const updated = useChartAppearanceStore.getState().appearance;
    expect(updated.showBody).toBe(false);
    expect(updated.bullBody).toBe('#123456');
    expect(updated.timezone).toBe('asia_manila');

    store.applyPreset('monochrome-pro');
    expect(useChartAppearanceStore.getState().appearance.bullBody).toBe('#e8e8e8');
    expect(useChartAppearanceStore.getState().appearance.bgType).toBe('solid');

    store.resetAppearance();
    expect(useChartAppearanceStore.getState().appearance).toEqual(DEFAULT_CHART_APPEARANCE);
  });

  it('formats chart crosshair timestamps with explicit timezone overrides', () => {
    // 2026-12-05 10:00:00 broker time (UTC+2 => 08:00:00 UTC)
    const brokerSec = Math.floor(Date.UTC(2026, 11, 5, 10, 0, 0) / 1000);
    const brokerOffsetSec = 7_200;

    expect(formatCrosshairTime12h(brokerSec, brokerOffsetSec, false, resolveTimezoneOffsetMin('utc'))).toBe(
      'Dec 5, 8:00 AM',
    );
    expect(formatCrosshairTime12h(brokerSec, brokerOffsetSec, false, resolveTimezoneOffsetMin('asia_manila'))).toBe(
      'Dec 5, 4:00 PM',
    );
    expect(formatCrosshairTime12h(brokerSec, brokerOffsetSec, false, resolveTimezoneOffsetMin('america_ny'))).toBe(
      'Dec 5, 3:00 AM',
    );
    expect(formatCrosshairTime12h(brokerSec, brokerOffsetSec, false, resolveTimezoneOffsetMin('broker'))).toBe(
      'Dec 5, 10:00 AM',
    );
  });
});
