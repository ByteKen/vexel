import { describe, expect, it } from 'vitest';
import { advanceRevealCursor, computeRevealStepChars } from '@/lib/chat/chat-reveal-utils';

describe('chat-reveal-utils', () => {
  it('computes adaptive monotonic step sizes respecting minimum advance', () => {
    expect(computeRevealStepChars(0, 16)).toBe(0);
    const small = computeRevealStepChars(20, 16);
    const large = computeRevealStepChars(1200, 16);
    expect(small).toBeGreaterThanOrEqual(2);
    expect(large).toBeGreaterThan(small);
    expect(computeRevealStepChars(5, 50)).toBe(5);
  });

  it('advances on word boundaries without cutting mid-word', () => {
    const text = 'Market is closed right now.';
    expect(text.slice(0, advanceRevealCursor(text, 0, 9))).toBe('Market is');
    expect(text.slice(0, advanceRevealCursor(text, 0, 12))).toBe('Market is closed ');
  });

  it('snaps cleanly past inline bold, code, and markdown links', () => {
    const bold = 'Check **marketStatus** first.';
    const bNext = advanceRevealCursor(bold, 0, 10);
    expect(bold.slice(0, bNext)).toBe('Check **marketStatus**');

    const link = 'See [Fed](https://www.federalreserve.gov) today.';
    const lNext = advanceRevealCursor(link, 0, 12);
    expect(link.slice(0, lNext)).toBe('See [Fed](https://www.federalreserve.gov)');
  });

  it('jumps cleanly over closed and unclosed fenced code blocks as a single unit', () => {
    const text = 'Draft:\n```pine\n//@version=5\nindicator("X")\n```\nDone.';
    const next = advanceRevealCursor(text, 0, 16);
    expect(text.slice(0, next)).toContain('indicator("X")\n```');

    const unclosed = 'Draft:\n```pine\n//@version=5\nindicator("Cut")\nplot(close)';
    expect(advanceRevealCursor(unclosed, 0, 14)).toBe(unclosed.length);
  });

  it('snaps cleanly to full GFM table rows', () => {
    const text = '| Ticker | Bias |\n| :--- | :--- |\n| GOLD | Bearish |\nAfter.';
    const next = advanceRevealCursor(text, 0, 5);
    expect(text.slice(0, next)).toBe('| Ticker | Bias |\n');
  });
});
