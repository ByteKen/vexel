import { describe, expect, it } from 'vitest';
import {
  computeLiveDailyDdPct,
  evaluateDailyDdLockout,
} from '@/stores/dd-lockout-state';

describe('dd-lockout-state', () => {
  it('computes live daily drawdown from realized plus floating loss against day-start balance', () => {
    // Day started at $10,000, closed -$200 (balance $9,800), open -$150 floating (equity $9,650) => 3.5% DD
    const dd = computeLiveDailyDdPct({
      balance: 9800,
      equity: 9650,
      realizedDayPnl: -200,
    });
    expect(dd).toBeCloseTo(3.5, 4);

    // Positive net day returns 0% DD
    const green = computeLiveDailyDdPct({
      balance: 10400,
      equity: 10300,
      realizedDayPnl: 400,
    });
    expect(green).toBe(0);
  });

  it('latches lockout on breach, stays latched for the UTC day, and auto-resets next UTC day', () => {
    const breach = evaluateDailyDdLockout({
      hardLockEnabled: true,
      maxDailyDrawdownPct: 3.0,
      ddUsedPct: 3.2,
      lockedUtcDay: null,
      lockedAtPct: null,
      overrideUtcDay: null,
      utcDay: '2026-05-05',
    });
    expect(breach.locked).toBe(true);
    expect(breach.shouldLatch).toBe(true);
    expect(breach.reason).toContain('3.2% / 3.0%');

    // Even if floating recovers to 1.8%, lockout stays latched for the same UTC day
    const stillLatched = evaluateDailyDdLockout({
      hardLockEnabled: true,
      maxDailyDrawdownPct: 3.0,
      ddUsedPct: 1.8,
      lockedUtcDay: '2026-05-05',
      lockedAtPct: 3.2,
      overrideUtcDay: null,
      utcDay: '2026-05-05',
    });
    expect(stillLatched.locked).toBe(true);
    expect(stillLatched.effectiveDdPct).toBe(3.2);

    // Next UTC day automatically resets
    const nextDay = evaluateDailyDdLockout({
      hardLockEnabled: true,
      maxDailyDrawdownPct: 3.0,
      ddUsedPct: 0.4,
      lockedUtcDay: '2026-05-05',
      lockedAtPct: 3.2,
      overrideUtcDay: null,
      utcDay: '2026-05-06',
    });
    expect(nextDay.locked).toBe(false);
    expect(nextDay.shouldLatch).toBe(false);
  });

  it('respects explicit same-day override without carrying over to the next UTC day', () => {
    const overridden = evaluateDailyDdLockout({
      hardLockEnabled: true,
      maxDailyDrawdownPct: 3.0,
      ddUsedPct: 3.5,
      lockedUtcDay: '2026-05-05',
      lockedAtPct: 3.5,
      overrideUtcDay: '2026-05-05',
      utcDay: '2026-05-05',
    });
    expect(overridden.locked).toBe(false);
    expect(overridden.overridden).toBe(true);

    // Override does NOT carry into next day
    const nextDayBreach = evaluateDailyDdLockout({
      hardLockEnabled: true,
      maxDailyDrawdownPct: 3.0,
      ddUsedPct: 3.1,
      lockedUtcDay: '2026-05-05',
      lockedAtPct: 3.5,
      overrideUtcDay: '2026-05-05',
      utcDay: '2026-05-06',
    });
    expect(nextDayBreach.locked).toBe(true);
    expect(nextDayBreach.overridden).toBe(false);
  });
});
