import { describe, expect, it } from 'vitest';
import { computeModelPopoverLayout } from '@/components/features/agent/chat-model-popover-utils';

describe('computeModelPopoverLayout', () => {
  it('opens downward within remaining viewport height when enough room exists below', () => {
    const res = computeModelPopoverLayout(
      { left: 960, right: 1320, top: 280, bottom: 380, width: 360 },
      1440,
      900,
      'down',
    );
    expect(res.dir).toBe('down');
    expect(res.left).toBe(960);
    expect(res.width).toBe(360);
    expect(res.top).toBe(388);
    expect(res.maxHeight).toBe(410);
  });

  it('caps height cleanly without clipping off the bottom when centered on a shorter window', () => {
    const res = computeModelPopoverLayout(
      { left: 960, right: 1300, top: 340, bottom: 440, width: 340 },
      1366,
      720,
      'down',
    );
    expect(res.dir).toBe('up');
    expect(res.bottom).toBe(720 - 340 + 8);
    expect(res.maxHeight).toBeLessThanOrEqual(340 - 20);
  });

  it('keeps popover horizontally clamped inside viewport bounds', () => {
    const res = computeModelPopoverLayout(
      { left: 1180, right: 1430, top: 580, bottom: 680, width: 340 },
      1440,
      768,
      'up',
    );
    expect(res.dir).toBe('up');
    expect(res.left + res.width).toBeLessThanOrEqual(1440 - 12);
  });
});
