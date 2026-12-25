export interface PopoverRectLike {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
}

export interface ModelPopoverLayout {
  left: number;
  width: number;
  top?: number;
  bottom?: number;
  maxHeight: number;
  dir: 'up' | 'down';
}

const GAP = 8;
const VIEWPORT_PAD = 12;
const IDEAL_HEIGHT = 410;
const MIN_COMFORTABLE = 310;

/**
 * Computes fixed viewport bounds for the chat model picker so it stays flush with
 * the composer, never clips off the bottom/top of the window, and flips if needed.
 */
export function computeModelPopoverLayout(
  anchor: PopoverRectLike,
  viewportW: number,
  viewportH: number,
  preferred: 'up' | 'down',
): ModelPopoverLayout {
  const spaceBelow = Math.max(0, viewportH - anchor.bottom - GAP - VIEWPORT_PAD);
  const spaceAbove = Math.max(0, anchor.top - GAP - VIEWPORT_PAD);

  let dir: 'up' | 'down' = preferred;
  if (preferred === 'down' && spaceBelow < MIN_COMFORTABLE && spaceAbove > spaceBelow + 24) {
    dir = 'up';
  } else if (preferred === 'up' && spaceAbove < MIN_COMFORTABLE && spaceBelow > spaceAbove + 24) {
    dir = 'down';
  }

  const avail = dir === 'up' ? spaceAbove : spaceBelow;
  const maxHeight = Math.max(180, Math.min(IDEAL_HEIGHT, Math.floor(avail)));
  const maxW = Math.max(220, viewportW - VIEWPORT_PAD * 2);
  const width = Math.min(maxW, Math.max(256, Math.round(anchor.width)));
  const left = Math.max(VIEWPORT_PAD, Math.min(Math.round(anchor.left), viewportW - width - VIEWPORT_PAD));

  if (dir === 'up') {
    return { left, width, bottom: Math.max(VIEWPORT_PAD, Math.round(viewportH - anchor.top + GAP)), maxHeight, dir };
  }
  return { left, width, top: Math.max(VIEWPORT_PAD, Math.round(anchor.bottom + GAP)), maxHeight, dir };
}
