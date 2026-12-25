import { describe, expect, it } from 'vitest';
import {
  computeEmojiRotationDeg,
  getEmojiRotateHandlePoint,
  hitTestEmojiDrawing,
  normalizeEmojiRotationDeg,
} from '@/lib/drawings/emoji-geometry-utils';
import type { DrawingItem } from '@/lib/drawings/drawing.types';

function makeEmoji(rotation = 0, size = 48): DrawingItem {
  return {
    id: 'em-1',
    symbol: 'GOLD',
    timeframe: '15m',
    kind: 'emoji',
    p1: { time: 1_700_000_000, price: 3600 },
    color: '#ffffff',
    opacity: 1,
    lineWidth: 1,
    lineStyle: 'solid',
    extendRight: false,
    label: '🚀',
    emojiSize: size,
    emojiRotation: rotation,
    locked: false,
    pinnedToAgent: false,
    createdAtMs: 1,
  };
}

describe('emoji-geometry-utils rotation', () => {
  it('normalizes rotation angles into (-180, 180]', () => {
    expect(normalizeEmojiRotationDeg(0)).toBe(0);
    expect(normalizeEmojiRotationDeg(270)).toBe(-90);
    expect(normalizeEmojiRotationDeg(-225)).toBe(135);
    expect(normalizeEmojiRotationDeg(540)).toBe(180);
  });

  it('computes rotation angle relative to top handle and supports Shift 15-degree snap', () => {
    const center = { x: 200, y: 200 };
    expect(computeEmojiRotationDeg(center, { x: 200, y: 120 }, 0)).toBe(0);
    expect(computeEmojiRotationDeg(center, { x: 280, y: 200 }, 0)).toBe(90);
    expect(computeEmojiRotationDeg(center, { x: 120, y: 200 }, 0)).toBe(-90);
    expect(computeEmojiRotationDeg(center, { x: 240, y: 145 }, 15)).toBe(30);
  });

  it('hit-tests the rotated top rotation handle and rotated body accurately', () => {
    const center = { x: 300, y: 300 };
    const emoji = makeEmoji(90, 48);
    const rotHandle = getEmojiRotateHandlePoint(center, 48, 90);
    // At +90 deg, top handle rotates to the right of center
    expect(rotHandle.x).toBeGreaterThan(center.x + 40);
    expect(Math.abs(rotHandle.y - center.y)).toBeLessThan(1);

    const hitRot = hitTestEmojiDrawing(rotHandle, emoji, center);
    expect(hitRot?.handle).toBe('rotate');

    const hitBody = hitTestEmojiDrawing({ x: 305, y: 305 }, emoji, center);
    expect(hitBody?.handle).toBe('body');
  });
});
