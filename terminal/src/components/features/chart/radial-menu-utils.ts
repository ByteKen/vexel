export const RADIAL_OUTER_R = 152;
export const RADIAL_INNER_R = 52;
export const RADIAL_ICON_R = 102;
export const RADIAL_DEADZONE_R = 36;
export const MAX_RADIAL_ITEMS = 10;

export interface RadialSlot {
  index: number;
  startDeg: number;
  endDeg: number;
  midDeg: number;
  x: number;
  y: number;
}

const DEG_TO_RAD = Math.PI / 180;

/** Computes evenly spaced radial slices starting at 12 o'clock (-90deg) clockwise. */
export function computeRadialSlots(count: number, iconRadius = RADIAL_ICON_R): RadialSlot[] {
  if (count <= 0) return [];
  const step = 360 / count;
  const slots: RadialSlot[] = [];
  for (let i = 0; i < count; i++) {
    const midDeg = -90 + i * step;
    const startDeg = midDeg - step / 2;
    const endDeg = midDeg + step / 2;
    const rad = midDeg * DEG_TO_RAD;
    slots.push({
      index: i,
      startDeg,
      endDeg,
      midDeg,
      x: Math.cos(rad) * iconRadius,
      y: Math.sin(rad) * iconRadius,
    });
  }
  return slots;
}

/**
 * Resolves the hovered radial wedge index from a vector `(dx, dy)` relative to wheel center.
 * Returns `-1` inside the center cancel dead-zone; works at infinite outer radius for fast flicks.
 */
export function hitTestRadialSector(
  dx: number,
  dy: number,
  count: number,
  deadzoneR = RADIAL_DEADZONE_R,
): number {
  if (count <= 0) return -1;
  if (Math.hypot(dx, dy) < deadzoneR) return -1;
  const step = 360 / count;
  const rawDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
  // Normalize so slot 0's start boundary (-90 - step/2) maps to 0deg
  const shifted = (((rawDeg + 90 + step / 2) % 360) + 360) % 360;
  return Math.min(count - 1, Math.floor(shifted / step));
}

function polar(cx: number, cy: number, r: number, deg: number): { x: number; y: number } {
  const rad = deg * DEG_TO_RAD;
  return { x: cx + Math.cos(rad) * r, y: cy + Math.sin(rad) * r };
}

/** Builds a clean SVG donut-wedge path with subtle angular gap between slices. */
export function buildSectorArcPath(
  cx: number,
  cy: number,
  innerR: number,
  outerR: number,
  startDeg: number,
  endDeg: number,
  gapDeg = 2.2,
): string {
  const span = Math.max(4, endDeg - startDeg - gapDeg);
  const a0 = startDeg + gapDeg / 2;
  const a1 = a0 + span;
  const large = span > 180 ? 1 : 0;
  const o0 = polar(cx, cy, outerR, a0);
  const o1 = polar(cx, cy, outerR, a1);
  const i1 = polar(cx, cy, innerR, a1);
  const i0 = polar(cx, cy, innerR, a0);
  const f = (n: number) => n.toFixed(2);
  return [
    `M ${f(o0.x)} ${f(o0.y)}`,
    `A ${outerR} ${outerR} 0 ${large} 1 ${f(o1.x)} ${f(o1.y)}`,
    `L ${f(i1.x)} ${f(i1.y)}`,
    `A ${innerR} ${innerR} 0 ${large} 0 ${f(i0.x)} ${f(i0.y)}`,
    'Z',
  ].join(' ');
}

/** Builds just the outer highlight arc stroke path for the hovered wedge. */
export function buildOuterArcStroke(
  cx: number,
  cy: number,
  radius: number,
  startDeg: number,
  endDeg: number,
  gapDeg = 2.2,
): string {
  const span = Math.max(4, endDeg - startDeg - gapDeg);
  const a0 = startDeg + gapDeg / 2;
  const a1 = a0 + span;
  const large = span > 180 ? 1 : 0;
  const p0 = polar(cx, cy, radius, a0);
  const p1 = polar(cx, cy, radius, a1);
  return `M ${p0.x.toFixed(2)} ${p0.y.toFixed(2)} A ${radius} ${radius} 0 ${large} 1 ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`;
}

/** Clamps radial menu center inside the chart pane so no wedge clips under price/time axes. */
export function clampRadialCenter(
  x: number,
  y: number,
  boundsW: number,
  boundsH: number,
  outerR = RADIAL_OUTER_R,
): { x: number; y: number } {
  const pad = outerR + 12;
  const minX = Math.min(pad, boundsW / 2);
  const maxX = Math.max(minX, boundsW - outerR - 74);
  const minY = Math.min(pad, boundsH / 2);
  const maxY = Math.max(minY, boundsH - outerR - 36);
  return {
    x: Math.round(Math.max(minX, Math.min(x, maxX))),
    y: Math.round(Math.max(minY, Math.min(y, maxY))),
  };
}
