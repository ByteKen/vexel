import { describe, expect, it } from 'vitest';
import {
  defaultConditionForPrice,
  evaluateAlertCondition,
  formatAlertSummary,
  passesFrequencyGate,
} from '@/lib/alerts/alert-utils';
import type { PriceAlert } from '@/lib/alerts/alert.types';

function makeAlert(overrides: Partial<PriceAlert> = {}): PriceAlert {
  return {
    id: 'al-1',
    symbol: 'US30',
    condition: 'crossing-up',
    targetPrice: 51860.4,
    frequency: 'only-once',
    enabled: true,
    name: '',
    message: '',
    sound: true,
    desktopNotify: true,
    createdAtMs: 1_000,
    triggerCount: 0,
    precision: 2,
    ...overrides,
  };
}

describe('alert-utils', () => {
  it('picks crossing-up above live price, crossing-down below, and crossing when equal/unknown', () => {
    expect(defaultConditionForPrice(52000, 51500)).toBe('crossing-up');
    expect(defaultConditionForPrice(51000, 51500)).toBe('crossing-down');
    expect(defaultConditionForPrice(51500, 51500)).toBe('crossing');
    expect(defaultConditionForPrice(51500, null)).toBe('crossing');
  });

  it('evaluates crossing and threshold conditions cleanly without false firing on first tick', () => {
    expect(evaluateAlertCondition('crossing', 100, undefined, 100)).toBe(false);
    expect(evaluateAlertCondition('crossing', 100, 99.8, 100.1)).toBe(true);
    expect(evaluateAlertCondition('crossing', 100, 100.5, 99.9)).toBe(true);
    expect(evaluateAlertCondition('crossing-up', 100, 99.5, 100.0)).toBe(true);
    expect(evaluateAlertCondition('crossing-up', 100, 100.5, 99.5)).toBe(false);
    expect(evaluateAlertCondition('crossing-down', 100, 100.5, 99.5)).toBe(true);
    expect(evaluateAlertCondition('greater-than', 100, undefined, 100.2)).toBe(true);
    expect(evaluateAlertCondition('less-than', 100, undefined, 99.8)).toBe(true);
  });

  it('enforces only-once, once-per-bar, once-per-minute, and anti-spam debounce', () => {
    const once = makeAlert({ frequency: 'only-once', lastTriggeredMs: 5000 });
    expect(passesFrequencyGate(once, 100, 999999)).toBe(false);

    const perBar = makeAlert({ frequency: 'once-per-bar', lastTriggeredBarTime: 300 });
    expect(passesFrequencyGate(perBar, 300, 90_000)).toBe(false);
    expect(passesFrequencyGate(perBar, 600, 90_000)).toBe(true);

    const perMin = makeAlert({ frequency: 'once-per-minute', lastTriggeredMs: 10_000 });
    expect(passesFrequencyGate(perMin, 600, 69_999)).toBe(false);
    expect(passesFrequencyGate(perMin, 600, 70_000)).toBe(true);

    const every = makeAlert({ frequency: 'every-time', lastTriggeredMs: 10_000 });
    expect(passesFrequencyGate(every, 600, 12_999)).toBe(false);
    expect(passesFrequencyGate(every, 600, 13_000)).toBe(true);
  });

  it('formats crisp notification title and body with optional custom message', () => {
    const a = makeAlert({ message: 'NY open sweep' });
    const out = formatAlertSummary(a, 51861.25);
    expect(out.title).toBe('Vexel · US30 Crossing up');
    expect(out.body).toContain('51,860.40');
    expect(out.body).toContain('51,861.25');
    expect(out.body).toContain('NY open sweep');
  });
});
