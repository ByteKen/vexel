import {
  DEFAULT_EMOJI,
  DEFAULT_EMOJI_SIZE,
  MAX_EMOJI_SIZE,
  MIN_EMOJI_SIZE,
} from '@/constants/drawing-emojis';
import type { DrawingItem, HandleId, ScreenPoint } from './drawing.types';

export type EmojiCornerHandle = 'tl' | 'tr' | 'bl' | 'br';

const EMOJI_BOX_PAD = 4;
const EMOJI_CORNER_HIT_PX = 10;

export function resolveEmojiSizePx(drawing: Pick<DrawingItem, 'emojiSize'>): number {
  const raw = drawing.emojiSize;
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return DEFAULT_EMOJI_SIZE;
  return Math.max(MIN_EMOJI_SIZE, Math.min(MAX_EMOJI_SIZE, Math.round(raw)));
}

export function resolveEmojiHalfExtent(sizePx: number): number {
  return Math.max(14, sizePx / 2 + EMOJI_BOX_PAD);
}

export function resolveEmojiGlyph(drawing: Pick<DrawingItem, 'label'>): string {
  const clean = drawing.label.trim();
  return clean.length > 0 ? clean : DEFAULT_EMOJI;
}

export function resolveEmojiOpacity(drawing: Pick<DrawingItem, 'opacity'>): number {
  if (typeof drawing.opacity !== 'number' || !Number.isFinite(drawing.opacity) || drawing.opacity <= 0) {
    return 1;
  }
  return Math.max(0.2, Math.min(1, drawing.opacity));
}

export function isEmojiCornerHandle(handle: HandleId): handle is EmojiCornerHandle {
  return handle === 'tl' || handle === 'tr' || handle === 'bl' || handle === 'br';
}

export function getEmojiCornerPoints(
  p1: ScreenPoint,
  sizePx: number,
): Array<{ id: EmojiCornerHandle; x: number; y: number }> {
  const half = resolveEmojiHalfExtent(sizePx);
  return [
    { id: 'tl', x: p1.x - half, y: p1.y - half },
    { id: 'tr', x: p1.x + half, y: p1.y - half },
    { id: 'bl', x: p1.x - half, y: p1.y + half },
    { id: 'br', x: p1.x + half, y: p1.y + half },
  ];
}

export function computeEmojiResizePx(center: ScreenPoint, cursor: ScreenPoint): number {
  const extent = Math.max(Math.abs(cursor.x - center.x), Math.abs(cursor.y - center.y));
  const raw = Math.round((extent - EMOJI_BOX_PAD) * 2);
  return Math.max(MIN_EMOJI_SIZE, Math.min(MAX_EMOJI_SIZE, raw));
}

export function hitTestEmojiDrawing(
  cursor: ScreenPoint,
  drawing: DrawingItem,
  p1: ScreenPoint,
): { drawingId: string; handle: HandleId; distance: number } | null {
  const size = resolveEmojiSizePx(drawing);
  for (const corner of getEmojiCornerPoints(p1, size)) {
    const dist = Math.hypot(cursor.x - corner.x, cursor.y - corner.y);
    if (dist <= EMOJI_CORNER_HIT_PX) {
      return { drawingId: drawing.id, handle: corner.id, distance: dist };
    }
  }
  const half = resolveEmojiHalfExtent(size);
  const dx = cursor.x - p1.x;
  const dy = cursor.y - p1.y;
  if (Math.abs(dx) <= half && Math.abs(dy) <= half) {
    return { drawingId: drawing.id, handle: 'body', distance: Math.hypot(dx, dy) };
  }
  return null;
}
