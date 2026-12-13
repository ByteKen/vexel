export interface LogicalRange {
  from: number;
  to: number;
}

export type ReplayViewportMode =
  | 'pick-cut'
  | 'launch'
  | 'step-forward'
  | 'seek'
  | 'restore-full';

export interface ComputeReplayViewportParams {
  mode: ReplayViewportMode;
  cursorIndex: number;
  prevCursorIndex: number;
  prevRange: LogicalRange | null;
}

/**
 * Pure viewport solver for Bar Replay transitions.
 * Preserves the user's exact horizontal view & zoom on cut-point clicks, stepping, and exits
 * instead of teleporting the chart to the right margin.
 */
export function computeReplayViewportRange(params: ComputeReplayViewportParams): LogicalRange {
  const { mode, cursorIndex, prevCursorIndex, prevRange } = params;
  const rawSpan = prevRange ? prevRange.to - prevRange.from : Number.NaN;
  const span = Number.isFinite(rawSpan) && rawSpan >= 8 ? rawSpan : 120;

  const framed = (): LogicalRange => ({
    from: cursorIndex - span * 0.7,
    to: cursorIndex + span * 0.3,
  });

  if (!prevRange || !Number.isFinite(prevRange.from) || !Number.isFinite(prevRange.to)) {
    return framed();
  }

  if (mode === 'restore-full') {
    return { from: prevRange.from, to: prevRange.to };
  }

  if (mode === 'launch') {
    return framed();
  }

  if (mode === 'pick-cut') {
    if (cursorIndex < prevRange.from || cursorIndex > prevRange.to + 2) return framed();
    const minRightMargin = Math.max(6, Math.min(18, span * 0.12));
    if (prevRange.to < cursorIndex + minRightMargin) {
      const shift = cursorIndex + minRightMargin - prevRange.to;
      return { from: prevRange.from + shift, to: prevRange.to + shift };
    }
    return { from: prevRange.from, to: prevRange.to };
  }

  if (mode === 'step-forward') {
    const edgeBuffer = Math.max(4, Math.min(12, span * 0.08));
    const wasFollowing = prevCursorIndex >= prevRange.from - 2 && prevCursorIndex <= prevRange.to + 2;
    if (wasFollowing && cursorIndex > prevRange.to - edgeBuffer) {
      const shift = cursorIndex - (prevRange.to - edgeBuffer);
      return { from: prevRange.from + shift, to: prevRange.to + shift };
    }
    return { from: prevRange.from, to: prevRange.to };
  }

  // seek / step-backward: keep view untouched if target candle is already on screen
  if (cursorIndex >= prevRange.from + 2 && cursorIndex <= prevRange.to - 2) {
    return { from: prevRange.from, to: prevRange.to };
  }
  return framed();
}
