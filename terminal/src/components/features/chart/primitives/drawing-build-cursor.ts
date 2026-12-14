import type { ScreenPoint } from '@/lib/drawings/drawing.types';
import type { BuildRipple } from './drawing-reveal-utils';

const RIPPLE_LIFE_MS = 280;

export interface BuildCursorSample {
  point: ScreenPoint;
  index: number;
  weight: number;
  toolLabel: string;
}

export interface ActiveBuildCursor {
  point: ScreenPoint;
  toolLabel: string;
}

/** Smoothly glides the ghost AI cursor between consecutive active drawing anchors. */
export function stepSmoothCursor(
  prev: ActiveBuildCursor | null,
  target: ActiveBuildCursor | null,
): ActiveBuildCursor | null {
  if (!target) return prev;
  if (!prev) return target;
  return {
    point: {
      x: prev.point.x + (target.point.x - prev.point.x) * 0.36,
      y: prev.point.y + (target.point.y - prev.point.y) * 0.36,
    },
    toolLabel: target.toolLabel,
  };
}

/** Selects the highest-priority active procedural cursor point (latest started drawing wins). */
export function resolveActiveBuildCursor(samples: readonly BuildCursorSample[]): ActiveBuildCursor | null {
  if (samples.length === 0) return null;
  let best = samples[0];
  for (let i = 1; i < samples.length; i++) {
    const cur = samples[i];
    if (cur.index > best.index || (cur.index === best.index && cur.weight >= best.weight)) {
      best = cur;
    }
  }
  return { point: best.point, toolLabel: best.toolLabel };
}

/** Renders subtle expanding monochrome click-pulse rings where the AI drops/releases drawing anchors. */
export function renderBuildRipples(
  ctx: CanvasRenderingContext2D,
  ripples: readonly BuildRipple[],
  canvasWidth: number,
  canvasHeight: number,
): void {
  if (ripples.length === 0) return;
  ctx.save();
  ctx.setLineDash([]);
  for (const r of ripples) {
    const { x, y } = r.point;
    if (x < -24 || x > canvasWidth + 24 || y < -24 || y > canvasHeight + 24) continue;
    const frac = Math.max(0, Math.min(1, r.ageMs / RIPPLE_LIFE_MS));
    const ease = 1 - Math.pow(1 - frac, 3);
    const radius = 3.5 + ease * 16;
    const alpha = (1 - frac) * 0.65;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(255, 255, 255, ${alpha.toFixed(3)})`;
    ctx.lineWidth = 1.3;
    ctx.stroke();
  }
  ctx.restore();
}

/** Renders Vexel's monochrome ghost AI cursor + active tool badge during procedural chart construction. */
export function renderBuildCursor(
  ctx: CanvasRenderingContext2D,
  cursor: ActiveBuildCursor | null,
  remainingMs: number,
  canvasWidth: number,
  canvasHeight: number,
): void {
  if (!cursor || remainingMs <= 0) return;
  const { x, y } = cursor.point;
  if (x < -20 || x > canvasWidth + 20 || y < -20 || y > canvasHeight + 20) return;

  const fade = Math.max(0, Math.min(1, remainingMs / 200));
  ctx.save();
  ctx.globalAlpha = fade;
  ctx.setLineDash([]);

  const halo = ctx.createRadialGradient(x, y, 1, x, y, 18);
  halo.addColorStop(0, 'rgba(255, 255, 255, 0.28)');
  halo.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(x, y, 18, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
  ctx.lineWidth = 1.15;
  ctx.beginPath();
  ctx.arc(x, y, 8, 0, Math.PI * 2);
  ctx.moveTo(x - 13, y); ctx.lineTo(x - 10, y);
  ctx.moveTo(x + 10, y); ctx.lineTo(x + 13, y);
  ctx.moveTo(x, y - 13); ctx.lineTo(x, y - 10);
  ctx.moveTo(x, y + 10); ctx.lineTo(x, y + 13);
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(x, y, 2.5, 0, Math.PI * 2);
  ctx.fill();

  const tag = `AI · ${cursor.toolLabel}`;
  ctx.font = '600 9px "JetBrains Mono", monospace';
  const pillW = Math.ceil(ctx.measureText(tag).width + 12);
  const px = Math.max(6, Math.min(canvasWidth - pillW - 6, x + 13));
  const py = Math.max(6, Math.min(canvasHeight - 18, y + 11));
  ctx.fillStyle = 'rgba(10, 10, 12, 0.92)';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.38)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(px, py, pillW, 15, 3);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(tag, px + 6, py + 8);
  ctx.restore();
}
