import { describe, expect, it } from 'vitest';
import { clampUiScale, formatUiScalePct, stepUiScale, UI_SCALE_DEFAULT, UI_SCALE_MAX, UI_SCALE_MIN } from '@/lib/persistence/ui-scale-storage';

describe('ui-scale-storage', () => {
  it('clamps non-finite and out-of-range scales safely', () => {
    expect(clampUiScale(Number.NaN)).toBe(UI_SCALE_DEFAULT);
    expect(clampUiScale(0.2)).toBe(UI_SCALE_MIN);
    expect(clampUiScale(3.5)).toBe(UI_SCALE_MAX);
    expect(clampUiScale(1.149)).toBe(1.15);
    expect(formatUiScalePct(1.15)).toBe('115%');
  });

  it('steps cleanly in 5% increments without floating-point drift', () => {
    expect(stepUiScale(1.0, 1)).toBe(1.05);
    expect(stepUiScale(1.05, 1)).toBe(1.1);
    expect(stepUiScale(1.1, 1)).toBe(1.15);
    expect(stepUiScale(1.0, -1)).toBe(0.95);
    expect(stepUiScale(UI_SCALE_MIN, -1)).toBe(UI_SCALE_MIN);
    expect(stepUiScale(UI_SCALE_MAX, 1)).toBe(UI_SCALE_MAX);
  });
});
