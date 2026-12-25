import { clipSegmentToViewport, isPointVisible } from '@/lib/drawings/drawing-clip-utils';
import { resolveVpStyle } from '@/lib/drawings/drawing-style-utils';
import { computeAnchoredVwap, computeVolumeProfile } from '@/lib/drawings/forecast-volume-utils';
import { resolveVpIntrabarTimeframe } from '@/lib/drawings/volume-profile-utils';
import { ensureVpIntrabarBars } from '@/lib/drawings/vp-intrabar-cache';
import { formatPrice } from '@/lib/risk/risk-utils';
import { applyDash, drawBadge, drawHandle, hexToRgba } from './drawing-canvas-utils';
import { renderBarsPattern, renderForecastTool, renderGhostFeed, renderSectorTool } from './forecast-renderers';
import type { ProjectedDrawingCoords } from '@/lib/drawings/drawing-geometry-utils';
import type { DrawingItem, ScreenPoint } from '@/lib/drawings/drawing.types';
import type { RenderOptions } from './drawing-render-helpers';

function renderAnchoredVwap(
  ctx: CanvasRenderingContext2D, d: DrawingItem, p1: ScreenPoint, w: number, h: number, opts: RenderOptions, showHandles: boolean,
): void {
  const pts = computeAnchoredVwap(opts.bars, d.p1.time);
  const color = d.color || '#2962ff';

  // Subtle vertical anchor guide
  if (p1.x >= -6 && p1.x <= w + 6) {
    ctx.save();
    ctx.strokeStyle = hexToRgba(color, showHandles ? 0.65 : 0.25);
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 4]);
    ctx.beginPath(); ctx.moveTo(Math.round(p1.x) + 0.5, 0); ctx.lineTo(Math.round(p1.x) + 0.5, h); ctx.stroke();
    ctx.restore();
  }

  if (pts.length === 0) {
    drawBadge(ctx, 'AVWAP (no bars)', Math.max(8, Math.min(w - 110, p1.x + 8)), Math.max(18, Math.min(h - 18, p1.y - 12)), '#080808', color, color);
    if (showHandles) drawHandle(ctx, p1.x, p1.y, color);
    return;
  }

  const screenLine: ScreenPoint[] = [];
  const screenUp: ScreenPoint[] = [];
  const screenDn: ScreenPoint[] = [];
  let prevOffLeft: { x: number; vy: number; uy: number | null; dy: number | null } | null = null;
  for (const pt of pts) {
    const x = opts.timeToX(pt.time);
    if (x === null) continue;
    if (x < -32) {
      const vy = opts.priceToY(pt.vwap);
      if (vy !== null) prevOffLeft = { x, vy, uy: opts.priceToY(pt.upper), dy: opts.priceToY(pt.lower) };
      continue;
    }
    if (prevOffLeft) {
      screenLine.push({ x: prevOffLeft.x, y: prevOffLeft.vy });
      if (prevOffLeft.uy !== null && prevOffLeft.dy !== null) {
        screenUp.push({ x: prevOffLeft.x, y: prevOffLeft.uy });
        screenDn.push({ x: prevOffLeft.x, y: prevOffLeft.dy });
      }
      prevOffLeft = null;
    }
    const vy = opts.priceToY(pt.vwap);
    if (vy === null) continue;
    const uy = opts.priceToY(pt.upper);
    const dy = opts.priceToY(pt.lower);
    screenLine.push({ x, y: vy });
    if (uy !== null && dy !== null) { screenUp.push({ x, y: uy }); screenDn.push({ x, y: dy }); }
    if (x > w + 32) break;
  }

  // Shaded ±1σ band
  if (screenUp.length > 1 && screenDn.length === screenUp.length) {
    ctx.fillStyle = hexToRgba(color, 0.06);
    ctx.beginPath();
    ctx.moveTo(screenUp[0].x, screenUp[0].y);
    for (let i = 1; i < screenUp.length; i++) ctx.lineTo(screenUp[i].x, screenUp[i].y);
    for (let i = screenDn.length - 1; i >= 0; i--) ctx.lineTo(screenDn[i].x, screenDn[i].y);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = hexToRgba(color, 0.32);
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 4]);
    for (const band of [screenUp, screenDn]) {
      ctx.beginPath();
      for (let i = 1; i < band.length; i++) {
        const seg = clipSegmentToViewport(band[i - 1], band[i], w, h, 8);
        if (!seg) continue;
        ctx.moveTo(seg.start.x, seg.start.y); ctx.lineTo(seg.end.x, seg.end.y);
      }
      ctx.stroke();
    }
  }

  // Core AVWAP line
  ctx.strokeStyle = hexToRgba(color, 0.96);
  ctx.lineWidth = Math.max(1.6, d.lineWidth + 0.35);
  applyDash(ctx, d.lineStyle);
  ctx.beginPath();
  for (let i = 1; i < screenLine.length; i++) {
    const seg = clipSegmentToViewport(screenLine[i - 1], screenLine[i], w, h, 10);
    if (!seg) continue;
    ctx.moveTo(seg.start.x, seg.start.y); ctx.lineTo(seg.end.x, seg.end.y);
  }
  ctx.stroke();

  // Anchor dot & label readout
  const first = screenLine[0];
  const last = screenLine[screenLine.length - 1];
  const lastVal = pts[pts.length - 1].vwap;
  if (first && isPointVisible(first, w, h, 12)) {
    drawHandle(ctx, first.x, first.y, color);
  }
  if (last && last.y >= 10 && last.y <= h - 10) {
    const lbl = `${d.label || 'AVWAP'} ${formatPrice(lastVal, opts.spec.precision)}`;
    drawBadge(ctx, lbl, Math.max(8, Math.min(w - 135, last.x + 8)), last.y, 'rgba(8,8,8,0.9)', color, hexToRgba(color, 0.6));
  }
  if (showHandles && isPointVisible(p1, w, h)) drawHandle(ctx, p1.x, p1.y, '#ffffff');
}

function renderVolumeProfile(
  ctx: CanvasRenderingContext2D, d: DrawingItem, p1: ScreenPoint, p2: ScreenPoint | null,
  isAnchored: boolean, w: number, h: number, opts: RenderOptions, showHandles: boolean,
): void {
  const vp = resolveVpStyle(d);
  const latestBar = opts.bars[opts.bars.length - 1];
  const tStart = d.p1.time;
  const tEnd = isAnchored ? (latestBar?.time ?? tStart) : (d.p2?.time ?? tStart);
  const loT = Math.min(tStart, tEnd);
  const hiT = Math.max(tStart, tEnd);
  const intraTf = opts.isReplay ? null : resolveVpIntrabarTimeframe(opts.stepSec);
  const intrabarBars = intraTf
    ? ensureVpIntrabarBars(opts.spec.code, intraTf, loT, hiT + opts.stepSec, opts.stepSec, opts.requestRedraw)
    : undefined;
  const profile = computeVolumeProfile(opts.bars, tStart, tEnd, vp.rows, vp.valueAreaPct / 100, {
    chartStepSec: opts.stepSec,
    intrabarBars,
    intrabarTf: intraTf,
  });

  const rawRightX = isAnchored ? (latestBar ? opts.timeToX(latestBar.time) ?? w : w) : (p2?.x ?? p1.x);
  const left = Math.min(p1.x, rawRightX);
  const right = Math.max(p1.x, rawRightX);
  const rangeW = Math.max(0, right - left);

  // Anchor vertical boundary lines
  ctx.save();
  ctx.strokeStyle = hexToRgba('#9598a1', showHandles ? 0.7 : 0.35);
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  if (left >= -6 && left <= w + 6) { ctx.moveTo(Math.round(left) + 0.5, 0); ctx.lineTo(Math.round(left) + 0.5, h); }
  if (!isAnchored && right >= -6 && right <= w + 6) { ctx.moveTo(Math.round(right) + 0.5, 0); ctx.lineTo(Math.round(right) + 0.5, h); }
  ctx.stroke();
  ctx.restore();

  if (!profile) {
    drawBadge(ctx, isAnchored ? 'AVP (no bars)' : 'FRVP (no bars)', Math.max(8, Math.min(w - 120, left + 6)), Math.max(20, p1.y - 12), '#080808', '#9598a1', '#444444');
    if (showHandles) {
      drawHandle(ctx, p1.x, p1.y, '#ffffff');
      if (p2 && !isAnchored) drawHandle(ctx, p2.x, p2.y, '#ffffff');
    }
    return;
  }

  const topY = opts.priceToY(profile.maxPrice) ?? 0;
  const botY = opts.priceToY(profile.minPrice) ?? h;
  if (vp.showVaShade && right >= 0 && left <= w) {
    ctx.fillStyle = 'rgba(255,255,255,0.025)';
    ctx.fillRect(Math.max(0, left), Math.max(0, topY), Math.min(w, right) - Math.max(0, left), Math.min(h, botY) - Math.max(0, topY));
  }

  const maxBarW = isAnchored
    ? Math.max(44, Math.min(165, Math.min(w * 0.24, Math.max(rangeW * 0.42, 60))))
    : Math.max(18, Math.min(240, rangeW * 0.44));

  // Stacked Up / Down horizontal histogram rows (configurable palette, default classic green/red)
  for (const row of profile.rows) {
    if (row.total <= 0 || profile.maxVol <= 0) continue;
    const yHi = opts.priceToY(row.high);
    const yLo = opts.priceToY(row.low);
    if (yHi === null || yLo === null || yLo < -4 || yHi > h + 4) continue;
    const rh = Math.max(1, Math.abs(yLo - yHi) - 0.8);
    const totW = (row.total / profile.maxVol) * maxBarW;
    const upW = (row.upVol / row.total) * totW;
    const dnW = totW - upW;
    const alpha = row.inValueArea ? 0.56 : 0.22;

    if (upW > 0.2) {
      ctx.fillStyle = hexToRgba(vp.upColor, alpha);
      ctx.fillRect(left, yHi + 0.4, upW, rh);
    }
    if (dnW > 0.2) {
      ctx.fillStyle = hexToRgba(vp.downColor, alpha);
      ctx.fillRect(left + upW, yHi + 0.4, dnW, rh);
    }
  }

  const lineEnd = d.extendRight || isAnchored ? w : Math.min(w, right);
  const drawKeyLine = (price: number, color: string, label: string, solid: boolean, width = 1) => {
    const y = opts.priceToY(price);
    if (y === null || y < -10 || y > h + 10) return;
    const ry = Math.round(y) + 0.5;
    ctx.strokeStyle = color; ctx.lineWidth = width;
    ctx.setLineDash(solid ? [] : [3, 3]);
    ctx.beginPath(); ctx.moveTo(Math.max(0, left), ry); ctx.lineTo(lineEnd, ry); ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = '500 9px "JetBrains Mono", monospace';
    ctx.fillStyle = color;
    ctx.fillText(label, Math.max(4, Math.min(w - 86, left + 4)), ry - 3);
  };

  if (vp.showVaLines) {
    drawKeyLine(profile.vahPrice, hexToRgba(vp.vaLineColor, 0.7), `VAH ${formatPrice(profile.vahPrice, opts.spec.precision)}`, false);
    drawKeyLine(profile.valPrice, hexToRgba(vp.vaLineColor, 0.7), `VAL ${formatPrice(profile.valPrice, opts.spec.precision)}`, false);
  }
  if (vp.showPoc) {
    drawKeyLine(profile.pocPrice, vp.pocColor, `POC ${formatPrice(profile.pocPrice, opts.spec.precision)}`, true, 1.5);
  }

  if (showHandles) {
    if (isPointVisible(p1, w, h)) drawHandle(ctx, p1.x, p1.y, '#ffffff');
    if (p2 && !isAnchored && isPointVisible(p2, w, h)) drawHandle(ctx, p2.x, p2.y, '#ffffff');
  }
}

export function renderForecastOrVolume(
  ctx: CanvasRenderingContext2D, d: DrawingItem, coords: ProjectedDrawingCoords, opts: RenderOptions, showHandles: boolean,
): void {
  const { p1, p2, path, canvasWidth: w, canvasHeight: h = 900 } = coords;
  if (!p1) return;
  switch (d.kind) {
    case 'anchored-vwap': renderAnchoredVwap(ctx, d, p1, w, h, opts, showHandles); return;
    case 'anchored-vp': renderVolumeProfile(ctx, d, p1, null, true, w, h, opts, showHandles); return;
    case 'frvp': if (p2) renderVolumeProfile(ctx, d, p1, p2, false, w, h, opts, showHandles); return;
    case 'forecast': if (p2) renderForecastTool(ctx, d, p1, p2, w, h, opts.spec, opts.stepSec, opts.bars, showHandles); return;
    case 'bars-pattern': if (p2) renderBarsPattern(ctx, d, p1, p2, w, h, opts.bars, Boolean(opts.isDraft), showHandles); return;
    case 'ghost-feed': if (p2) renderGhostFeed(ctx, d, p1, p2, w, h, opts.bars, opts.stepSec, opts.priceToY, opts.timeToX, showHandles); return;
    case 'sector': renderSectorTool(ctx, d, path && path.length > 0 ? path : p2 ? [p1, p2] : [p1], w, h, showHandles); return;
  }
}
