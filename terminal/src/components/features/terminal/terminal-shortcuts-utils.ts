import type { DrawingToolId } from '@/lib/market/market.types';

export const ALT_DRAWING_TOOL_BY_CODE: Readonly<Record<string, DrawingToolId>> = {
  KeyT: 'trendline',
  KeyH: 'horizontal',
  KeyJ: 'horizontal-ray',
  KeyV: 'vertical',
  KeyC: 'cross-line',
  KeyF: 'fib',
  KeyR: 'rectangle',
  KeyG: 'fvg',
  KeyL: 'long-position',
  KeyS: 'short-position',
  KeyP: 'long-position',
  KeyB: 'brush',
  KeyN: 'text',
};

export interface EditableTargetLike {
  tagName?: string;
  isContentEditable?: boolean;
}

export interface ShortcutEventLike {
  code: string;
  key?: string;
  shiftKey: boolean;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
}

export type AltShortcutAction =
  | { kind: 'alert' }
  | { kind: 'tool'; tool: DrawingToolId };

export function isEditableKeyboardTarget(target: EditableTargetLike | null | undefined): boolean {
  if (!target) return false;
  return (
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT' ||
    Boolean(target.isContentEditable)
  );
}

export function resolveInstantOrderSide(event: ShortcutEventLike): 'LONG' | 'SHORT' | null {
  if (!event.shiftKey || event.metaKey || event.ctrlKey || event.altKey) return null;
  if (event.code === 'KeyB') return 'LONG';
  if (event.code === 'KeyS') return 'SHORT';
  return null;
}

export function resolveAltShortcut(event: ShortcutEventLike): AltShortcutAction | null {
  if (!event.altKey || event.ctrlKey || event.metaKey) return null;
  if (event.code === 'KeyA') return { kind: 'alert' };
  const tool = ALT_DRAWING_TOOL_BY_CODE[event.code];
  return tool ? { kind: 'tool', tool } : null;
}
