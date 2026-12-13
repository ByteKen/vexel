import type { DrawingItem, HandleId, ScreenPoint } from './drawing.types';

export const DEFAULT_TEXT_FONT_SIZE = 14;
export const MIN_TEXT_FONT_SIZE = 10;
export const MAX_TEXT_FONT_SIZE = 72;
export const TEXT_FONT_SIZES = [10, 12, 14, 16, 20, 24, 28, 36] as const;
export const TEXT_FONT_FAMILY = '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
export const TEXT_BOX_PAD_X = 6;
export const TEXT_BOX_PAD_Y = 4;

export interface MeasuredTextBox {
  lines: string[];
  fontSize: number;
  lineHeight: number;
  width: number;
  height: number;
}

export function isInlineTextKind(kind: DrawingItem['kind']): boolean {
  return kind === 'text' || kind === 'callout';
}

export function resolveTextFontSize(drawing: Pick<DrawingItem, 'fontSize'>): number {
  const raw = drawing.fontSize;
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return DEFAULT_TEXT_FONT_SIZE;
  return Math.max(MIN_TEXT_FONT_SIZE, Math.min(MAX_TEXT_FONT_SIZE, Math.round(raw)));
}

export function resolveTextLineHeight(fontSize: number): number {
  return Math.round(fontSize * 1.35);
}

export function buildTextCanvasFont(
  drawing: Pick<DrawingItem, 'fontSize' | 'fontBold' | 'fontItalic'>,
): string {
  const size = resolveTextFontSize(drawing);
  const weight = drawing.fontBold ? '700' : '500';
  const style = drawing.fontItalic ? 'italic ' : '';
  return `${style}${weight} ${size}px ${TEXT_FONT_FAMILY}`;
}

export function splitTextLines(raw: string, fallback = 'Text'): string[] {
  const text = raw.length > 0 ? raw : fallback;
  return text.replace(/\r\n/g, '\n').split('\n');
}

export function measureTextBox(
  drawing: Pick<DrawingItem, 'label' | 'fontSize' | 'fontBold' | 'pinnedToAgent'>,
  fallback = 'Text',
  measureLineWidth?: (line: string) => number,
): MeasuredTextBox {
  const fontSize = resolveTextFontSize(drawing);
  const lineHeight = resolveTextLineHeight(fontSize);
  const lines = splitTextLines(drawing.label, fallback);
  const charScale = drawing.fontBold ? 0.64 : 0.6;

  let maxLineW = 0;
  for (const line of lines) {
    const w = measureLineWidth ? measureLineWidth(line) : line.length * fontSize * charScale;
    if (w > maxLineW) maxLineW = w;
  }

  const minWidth = Math.max(36, fontSize * 2.4);
  const width = Math.ceil(Math.max(minWidth, maxLineW) + TEXT_BOX_PAD_X * 2);
  const height = Math.ceil(lines.length * lineHeight + TEXT_BOX_PAD_Y * 2);
  return { lines, fontSize, lineHeight, width, height };
}

export function hitTestTextBox(
  cursor: ScreenPoint,
  drawing: DrawingItem,
  anchor: ScreenPoint,
  handle: HandleId = 'body',
  fallback = 'Text',
): { drawingId: string; handle: HandleId; distance: number } | null {
  const box = measureTextBox(drawing, fallback);
  const pad = 4;
  const inside =
    cursor.x >= anchor.x - pad &&
    cursor.x <= anchor.x + box.width + pad &&
    cursor.y >= anchor.y - pad &&
    cursor.y <= anchor.y + box.height + pad;
  return inside ? { drawingId: drawing.id, handle, distance: 0 } : null;
}
