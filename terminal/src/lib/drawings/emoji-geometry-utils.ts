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
const EMOJI_ROTATE_HIT_PX = 11;
export const EMOJI_ROTATE_HANDLE_OFFSET = 22;
export const EMOJI_FONT_STACK = '"Twemoji", "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';

let twemojiLoaded = false;
let twemojiLoadPromise: Promise<void> | null = null;

/** Preloads the bundled 2D flat Twemoji COLR font and invokes `onReady` once available for Canvas rendering. */
export function ensureTwemojiFontLoaded(onReady?: () => void): void {
  if (twemojiLoaded || typeof document === 'undefined' || !document.fonts?.load) return;
  if (!twemojiLoadPromise) {
    twemojiLoadPromise = document.fonts
      .load('48px "Twemoji"')
      .then(() => { twemojiLoaded = true; })
      .catch(() => {});
  }
  if (onReady) void twemojiLoadPromise.then(() => onReady());
}

export function resolveEmojiSizePx(drawing: Pick<DrawingItem, 'emojiSize'>): number {
  const raw = drawing.emojiSize;
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return DEFAULT_EMOJI_SIZE;
  return Math.max(MIN_EMOJI_SIZE, Math.min(MAX_EMOJI_SIZE, Math.round(raw)));
}

export function normalizeEmojiRotationDeg(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  let r = ((deg % 360) + 360) % 360;
  if (r > 180) r -= 360;
  return Math.round(r);
}

export function resolveEmojiRotationDeg(drawing: Pick<DrawingItem, 'emojiRotation'>): number {
  return typeof drawing.emojiRotation === 'number' ? normalizeEmojiRotationDeg(drawing.emojiRotation) : 0;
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

function rotatePoint(pt: ScreenPoint, center: ScreenPoint, deg: number): ScreenPoint {
  if (deg === 0) return pt;
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = pt.x - center.x;
  const dy = pt.y - center.y;
  return { x: center.x + dx * cos - dy * sin, y: center.y + dx * sin + dy * cos };
}

export function getEmojiCornerPoints(
  p1: ScreenPoint,
  sizePx: number,
  rotationDeg = 0,
): Array<{ id: EmojiCornerHandle; x: number; y: number }> {
  const half = resolveEmojiHalfExtent(sizePx);
  const raw: Array<{ id: EmojiCornerHandle; x: number; y: number }> = [
    { id: 'tl', x: p1.x - half, y: p1.y - half },
    { id: 'tr', x: p1.x + half, y: p1.y - half },
    { id: 'bl', x: p1.x - half, y: p1.y + half },
    { id: 'br', x: p1.x + half, y: p1.y + half },
  ];
  return raw.map((c) => ({ id: c.id, ...rotatePoint(c, p1, rotationDeg) }));
}

export function getEmojiRotateHandlePoint(p1: ScreenPoint, sizePx: number, rotationDeg = 0): ScreenPoint {
  const half = resolveEmojiHalfExtent(sizePx);
  return rotatePoint({ x: p1.x, y: p1.y - half - EMOJI_ROTATE_HANDLE_OFFSET }, p1, rotationDeg);
}

export function computeEmojiResizePx(center: ScreenPoint, cursor: ScreenPoint, rotationDeg = 0): number {
  const local = rotatePoint(cursor, center, -rotationDeg);
  const extent = Math.max(Math.abs(local.x - center.x), Math.abs(local.y - center.y));
  const raw = Math.round((extent - EMOJI_BOX_PAD) * 2);
  return Math.max(MIN_EMOJI_SIZE, Math.min(MAX_EMOJI_SIZE, raw));
}

export function computeEmojiRotationDeg(center: ScreenPoint, cursor: ScreenPoint, snapStepDeg = 0): number {
  const raw = (Math.atan2(cursor.y - center.y, cursor.x - center.x) * 180) / Math.PI + 90;
  let deg = normalizeEmojiRotationDeg(raw);
  if (snapStepDeg > 0) {
    deg = normalizeEmojiRotationDeg(Math.round(deg / snapStepDeg) * snapStepDeg);
  } else if (Math.abs(deg) <= 3) {
    deg = 0;
  }
  return deg;
}

export function hitTestEmojiDrawing(
  cursor: ScreenPoint,
  drawing: DrawingItem,
  p1: ScreenPoint,
): { drawingId: string; handle: HandleId; distance: number } | null {
  const size = resolveEmojiSizePx(drawing);
  const rot = resolveEmojiRotationDeg(drawing);
  const rotPt = getEmojiRotateHandlePoint(p1, size, rot);
  const rotDist = Math.hypot(cursor.x - rotPt.x, cursor.y - rotPt.y);
  if (rotDist <= EMOJI_ROTATE_HIT_PX) {
    return { drawingId: drawing.id, handle: 'rotate', distance: rotDist };
  }
  for (const corner of getEmojiCornerPoints(p1, size, rot)) {
    const dist = Math.hypot(cursor.x - corner.x, cursor.y - corner.y);
    if (dist <= EMOJI_CORNER_HIT_PX) {
      return { drawingId: drawing.id, handle: corner.id, distance: dist };
    }
  }
  const half = resolveEmojiHalfExtent(size);
  const local = rotatePoint(cursor, p1, -rot);
  const dx = local.x - p1.x;
  const dy = local.y - p1.y;
  if (Math.abs(dx) <= half && Math.abs(dy) <= half) {
    return { drawingId: drawing.id, handle: 'body', distance: Math.hypot(dx, dy) };
  }
  return null;
}
