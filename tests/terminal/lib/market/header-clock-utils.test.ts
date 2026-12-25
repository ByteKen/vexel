import { describe, expect, it } from 'vitest';
import { formatHeaderClock, formatUtcOffsetTag } from '@/lib/market/header-clock-utils';

describe('header-clock-utils', () => {
  const fixedUtcMs = Date.UTC(2026, 11, 25, 3, 14, 9); // 03:14:09 UTC

  it('formats UTC offset tags cleanly including half-hour zones', () => {
    expect(formatUtcOffsetTag(0)).toBe('UTC');
    expect(formatUtcOffsetTag(480)).toBe('UTC+8');
    expect(formatUtcOffsetTag(-300)).toBe('UTC-5');
    expect(formatUtcOffsetTag(330)).toBe('UTC+5:30');
  });

  it('formats fixed named timezones matching chart X-axis offsets', () => {
    const utc = formatHeaderClock(fixedUtcMs, 'utc', null);
    expect(utc.timeText).toBe('3:14:09 AM');
    expect(utc.tzTag).toBe('UTC');

    const manila = formatHeaderClock(fixedUtcMs, 'asia_manila', null);
    expect(manila.timeText).toBe('11:14:09 AM');
    expect(manila.tzTag).toBe('UTC+8');

    const ny = formatHeaderClock(fixedUtcMs, 'america_ny', null);
    expect(ny.timeText).toBe('10:14:09 PM');
    expect(ny.tzTag).toBe('NY');

    const tokyo = formatHeaderClock(fixedUtcMs, 'asia_tokyo', null);
    expect(tokyo.timeText).toBe('12:14:09 PM');
    expect(tokyo.tzTag).toBe('TYO');
  });

  it('formats MT5 broker server time using the detected broker offset', () => {
    const broker = formatHeaderClock(fixedUtcMs, 'broker', 2 * 3600);
    expect(broker.timeText).toBe('5:14:09 AM');
    expect(broker.tzTag).toBe('MT5 UTC+2');

    const awaiting = formatHeaderClock(fixedUtcMs, 'broker', null);
    expect(awaiting.timeText).toBe('3:14:09 AM');
    expect(awaiting.tzTag).toBe('MT5');
  });
});
