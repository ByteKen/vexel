import { resolveFibConfig } from '@/lib/drawings/fib-presets';
import {
  renderFibChannel,
  renderFibExtension,
  renderFibRetracement,
  renderFibTimeLines,
} from './fib-linear-renderers';
import {
  renderFibArcs,
  renderFibCircles,
  renderFibSpeedFan,
  renderFibSpiral,
  renderFibWedge,
  renderPitchfan,
} from './fib-radial-renderers';
import { renderGannBoxOrSquare, renderGannFan } from './gann-renderers';
import type { ProjectedDrawingCoords } from '@/lib/drawings/drawing-geometry-utils';
import type { DrawingItem } from '@/lib/drawings/drawing.types';

export function renderFibOrGann(
  ctx: CanvasRenderingContext2D,
  d: DrawingItem,
  coords: ProjectedDrawingCoords,
  precision: number,
  priceToY: (price: number) => number | null,
  showHandles: boolean,
): void {
  const { p1, p2, path, canvasWidth: w, canvasHeight: h = 900 } = coords;
  const cfg = resolveFibConfig(d);
  const pts = path && path.length > 0 ? path : p1 && p2 ? [p1, p2] : p1 ? [p1] : [];

  switch (d.kind) {
    case 'fib':
      if (p1 && p2) renderFibRetracement(ctx, d, cfg, p1, p2, w, h, precision, priceToY, showHandles);
      return;
    case 'fib-extension':
      renderFibExtension(ctx, d, cfg, pts, w, h, precision, priceToY, showHandles);
      return;
    case 'fib-channel':
      renderFibChannel(ctx, cfg, pts, w, h, showHandles);
      return;
    case 'fib-time-zone':
      if (p1 && p2) renderFibTimeLines(ctx, cfg, [p1, p2], p1.x, p2.x - p1.x, w, h, showHandles);
      return;
    case 'fib-trend-time':
      if (pts.length >= 2) {
        const [a, b, c] = pts;
        renderFibTimeLines(ctx, cfg, pts, (c ?? b).x, b.x - a.x, w, h, showHandles);
      }
      return;
    case 'fib-speed-fan':
      if (p1 && p2) renderFibSpeedFan(ctx, cfg, p1, p2, w, h, showHandles);
      return;
    case 'fib-circles':
      if (p1 && p2) renderFibCircles(ctx, cfg, p1, p2, w, h, showHandles);
      return;
    case 'fib-spiral':
      if (p1 && p2) renderFibSpiral(ctx, cfg, p1, p2, w, h, showHandles);
      return;
    case 'fib-arcs':
      if (p1 && p2) renderFibArcs(ctx, cfg, p1, p2, w, h, showHandles);
      return;
    case 'fib-wedge':
      renderFibWedge(ctx, cfg, pts, w, h, showHandles);
      return;
    case 'pitchfan':
      renderPitchfan(ctx, cfg, pts, w, h, showHandles);
      return;
    case 'gann-box':
      if (p1 && p2) renderGannBoxOrSquare(ctx, 'box', cfg, p1, p2, w, h, showHandles);
      return;
    case 'gann-square':
      if (p1 && p2) renderGannBoxOrSquare(ctx, 'square', cfg, p1, p2, w, h, showHandles);
      return;
    case 'gann-square-fixed':
      if (p1 && p2) renderGannBoxOrSquare(ctx, 'square-fixed', cfg, p1, p2, w, h, showHandles);
      return;
    case 'gann-fan':
      if (p1 && p2) renderGannFan(ctx, cfg, p1, p2, w, h, showHandles);
      return;
  }
}
