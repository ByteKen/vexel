import type { IChartApi, ISeriesApi, SeriesType, UTCTimestamp } from 'lightweight-charts';
import type { Bar } from '@/lib/market/market.types';
import type {
  HlineStyleKind, ScriptEvalResult, ScriptLabelOutput, ShapeSizeKind,
} from '@/lib/script/script.types';

const FONT_PX: Record<ShapeSizeKind, number> = { tiny: 9, small: 10, normal: 11, large: 12.5 };

export interface BarCoordAnchor {
  readonly idx: number;
  readonly x: number;
  readonly spacing: number;
}

/** Finds a visible bar coordinate anchor so off-screen and future `bar_index + N` coordinates stay pixel-exact. */
export function buildBarCoordAnchor(bars: readonly Bar[], chart: IChartApi): BarCoordAnchor | null {
  if (bars.length === 0) return null;
  const ts = chart.timeScale();
  const spacing = Math.max(1, ts.options().barSpacing);
  const vr = ts.getVisibleLogicalRange();
  if (vr) {
    const midIdx = Math.max(0, Math.min(bars.length - 1, Math.round((vr.from + vr.to) / 2)));
    const coord = ts.timeToCoordinate(bars[midIdx].time as UTCTimestamp);
    if (coord !== null) return { idx: midIdx, x: Number(coord), spacing };
  }
  const probes = [bars.length - 1, Math.floor(bars.length / 2), 0];
  for (const idx of probes) {
    const coord = ts.timeToCoordinate(bars[idx].time as UTCTimestamp);
    if (coord !== null) return { idx, x: Number(coord), spacing };
  }
  return null;
}

/** Resolves a Pine `bar_index` or `bar_time` coordinate to media X pixels (including future `bar_index + N`). */
export function resolveScriptX(
  rawX: number,
  xloc: 'bar_index' | 'bar_time',
  bars: readonly Bar[],
  chart: IChartApi,
  anchor: BarCoordAnchor | null,
): number | null {
  if (!Number.isFinite(rawX) || bars.length === 0) return null;
  if (xloc === 'bar_index') {
    if (anchor) return anchor.x + (rawX - anchor.idx) * anchor.spacing;
    const ts = chart.timeScale();
    const refIdx = Math.max(0, Math.min(bars.length - 1, Math.round(rawX)));
    const refCoord = ts.timeToCoordinate(bars[refIdx].time as UTCTimestamp);
    return refCoord !== null ? Number(refCoord) + (rawX - refIdx) * Math.max(1, ts.options().barSpacing) : null;
  }
  const ts = chart.timeScale();
  const sec = rawX > 1e11 ? Math.round(rawX / 1000) : Math.round(rawX);
  const exact = ts.timeToCoordinate(sec as UTCTimestamp);
  if (exact !== null) return Number(exact);
  if (!anchor || bars.length < 2) return null;
  const stepSec = Math.max(1, bars[bars.length - 1].time - bars[bars.length - 2].time);
  const estIdx = bars.length - 1 + (sec - bars[bars.length - 1].time) / stepSec;
  return anchor.x + (estIdx - anchor.idx) * anchor.spacing;
}

function applyDash(ctx: CanvasRenderingContext2D, style: HlineStyleKind): void {
  if (style === 'dashed') ctx.setLineDash([5, 3]);
  else if (style === 'dotted') ctx.setLineDash([2, 2]);
  else ctx.setLineDash([]);
}

/** Draws Pine `box.new(...)` rectangles (bottom layer, behind candles so price stays unobstructed). */
export function drawScriptBoxes(
  ctx: CanvasRenderingContext2D, w: number, h: number,
  bars: readonly Bar[], results: readonly ScriptEvalResult[],
  chart: IChartApi, series: ISeriesApi<SeriesType>, anchor: BarCoordAnchor | null,
): void {
  for (const res of results) {
    const boxes = res.boxes;
    if (!boxes || boxes.length === 0) continue;
    for (const bx of boxes) {
      const x1 = resolveScriptX(bx.left, bx.xloc, bars, chart, anchor);
      const x2 = resolveScriptX(bx.right, bx.xloc, bars, chart, anchor);
      const y1 = series.priceToCoordinate(bx.top);
      const y2 = series.priceToCoordinate(bx.bottom);
      if (x1 === null || x2 === null || y1 === null || y2 === null) continue;
      let left = Math.min(x1, x2), right = Math.max(x1, x2);
      const top = Math.min(Number(y1), Number(y2)), bottom = Math.max(Number(y1), Number(y2));
      if (bx.extend === 'left' || bx.extend === 'both') left = 0;
      if (bx.extend === 'right' || bx.extend === 'both') right = w;
      if (right < 0 || left > w || bottom < 0 || top > h) continue;
      const cl = Math.max(-2, left), cr = Math.min(w + 2, right);
      const rw = Math.max(1, cr - cl), rh = Math.max(1, bottom - top);

      ctx.save();
      if (bx.bgcolor) {
        ctx.fillStyle = bx.bgcolor;
        ctx.fillRect(cl, top, rw, rh);
      }
      if (bx.borderColor && bx.borderWidth > 0) {
        ctx.strokeStyle = bx.borderColor;
        ctx.lineWidth = bx.borderWidth;
        applyDash(ctx, bx.borderStyle);
        ctx.strokeRect(cl + 0.5, top + 0.5, Math.max(0, rw - 1), Math.max(0, rh - 1));
      }
      if (bx.text && rw >= 20 && rh >= 11) {
        const px = FONT_PX[bx.textSize] ?? 10;
        ctx.font = `600 ${px}px "JetBrains Mono", monospace`;
        ctx.fillStyle = bx.textColor;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.beginPath(); ctx.rect(cl + 2, top + 1, Math.max(0, rw - 4), Math.max(0, rh - 2)); ctx.clip();
        ctx.fillText(bx.text, cl + rw / 2, top + rh / 2);
      }
      ctx.restore();
    }
  }
}

/** Draws Pine `line.new(...)` segments with extend/style/width support. */
export function drawScriptLines(
  ctx: CanvasRenderingContext2D, w: number, h: number,
  bars: readonly Bar[], results: readonly ScriptEvalResult[],
  chart: IChartApi, series: ISeriesApi<SeriesType>, anchor: BarCoordAnchor | null,
): void {
  for (const res of results) {
    const lines = res.lines;
    if (!lines || lines.length === 0) continue;
    for (const ln of lines) {
      const rx1 = resolveScriptX(ln.x1, ln.xloc, bars, chart, anchor);
      const rx2 = resolveScriptX(ln.x2, ln.xloc, bars, chart, anchor);
      const ry1 = series.priceToCoordinate(ln.y1);
      const ry2 = series.priceToCoordinate(ln.y2);
      if (rx1 === null || rx2 === null || ry1 === null || ry2 === null) continue;
      let x1 = rx1, y1 = Number(ry1), x2 = rx2, y2 = Number(ry2);
      if (x2 < x1) { [x1, x2] = [x2, x1]; [y1, y2] = [y2, y1]; }
      const dx = x2 - x1;
      const slope = Math.abs(dx) > 1e-4 ? (y2 - y1) / dx : 0;
      if ((ln.extend === 'left' || ln.extend === 'both') && Math.abs(dx) > 1e-4) { y1 += (0 - x1) * slope; x1 = 0; }
      if ((ln.extend === 'right' || ln.extend === 'both') && Math.abs(dx) > 1e-4) { y2 += (w - x2) * slope; x2 = w; }
      if (Math.max(x1, x2) < -2 || Math.min(x1, x2) > w + 2 || Math.max(y1, y2) < -2 || Math.min(y1, y2) > h + 2) continue;
      ctx.save();
      ctx.strokeStyle = ln.color;
      ctx.lineWidth = ln.width;
      applyDash(ctx, ln.style);
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      ctx.restore();
    }
  }
}

function resolveLabelY(
  lb: ScriptLabelOutput, bars: readonly Bar[], series: ISeriesApi<SeriesType>,
): number | null {
  if (lb.yloc === 'abovebar' || lb.yloc === 'belowbar') {
    const idx = lb.xloc === 'bar_index' ? Math.round(lb.x) : -1;
    const bar = idx >= 0 && idx < bars.length ? bars[idx] : undefined;
    if (bar) {
      const c = series.priceToCoordinate(lb.yloc === 'abovebar' ? bar.high : bar.low);
      if (c !== null) return Number(c) + (lb.yloc === 'abovebar' ? -7 : 7);
    }
  }
  const c = series.priceToCoordinate(lb.y);
  return c !== null ? Number(c) : null;
}

/** Draws Pine `label.new(...)` callout pills with multiline `\n` text and directional pointer tips. */
export function drawScriptLabels(
  ctx: CanvasRenderingContext2D, w: number, h: number,
  bars: readonly Bar[], results: readonly ScriptEvalResult[],
  chart: IChartApi, series: ISeriesApi<SeriesType>, anchor: BarCoordAnchor | null,
): void {
  for (const res of results) {
    const labels = res.labels;
    if (!labels || labels.length === 0) continue;
    for (const lb of labels) {
      const x = resolveScriptX(lb.x, lb.xloc, bars, chart, anchor);
      const y = resolveLabelY(lb, bars, series);
      if (x === null || y === null || x < -140 || x > w + 140 || y < -60 || y > h + 60) continue;
      const px = FONT_PX[lb.size] ?? 10;
      const lines = (lb.text || ' ').split('\n');
      const lineH = px + 3;
      ctx.save();
      ctx.font = `600 ${px}px "JetBrains Mono", monospace`;
      const maxW = lines.reduce((m, s) => Math.max(m, ctx.measureText(s).width), 0);
      const bw = Math.max(18, Math.ceil(maxW) + 10);
      const bh = lines.length * lineH + 6;
      const ptr = 5;
      let bx = x - bw / 2, by = y - bh / 2;
      if (lb.style === 'label_up') by = y + ptr;
      else if (lb.style === 'label_down') by = y - bh - ptr;
      else if (lb.style === 'label_left') bx = x + ptr;
      else if (lb.style === 'label_right') bx = x - bw - ptr;

      if (lb.style !== 'none' && lb.color) {
        ctx.fillStyle = lb.color;
        ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 4); ctx.fill();
        if (lb.style === 'label_up' || lb.style === 'label_down') {
          const baseY = lb.style === 'label_up' ? by : by + bh;
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 4, baseY); ctx.lineTo(x + 4, baseY); ctx.closePath(); ctx.fill();
        } else if (lb.style === 'label_left' || lb.style === 'label_right') {
          const baseX = lb.style === 'label_left' ? bx : bx + bw;
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(baseX, y - 4); ctx.lineTo(baseX, y + 4); ctx.closePath(); ctx.fill();
        }
      }
      ctx.fillStyle = lb.textColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let i = 0; i < lines.length; i += 1) {
        ctx.fillText(lines[i], bx + bw / 2, by + 3 + lineH * (i + 0.5));
      }
      ctx.restore();
    }
  }
}
