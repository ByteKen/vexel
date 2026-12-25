import { resolveScriptX } from './script-objects-renderer';
import type { IChartApi, ISeriesApi, SeriesType } from 'lightweight-charts';
import type { Bar } from '@/lib/market/market.types';
import type { ScriptEvalResult, ScriptShapeOutput, ShapeSizeKind } from '@/lib/script/script.types';
import type { BarCoordAnchor } from './script-objects-renderer';

const SIZE_PX: Record<ShapeSizeKind, number> = { tiny: 3.5, small: 5, normal: 6.5, large: 8.5 };

function drawGlyph(
  ctx: CanvasRenderingContext2D,
  style: ScriptShapeOutput['style'],
  charGlyph: string,
  x: number, y: number, r: number, color: string, text: string, textColor: string, above: boolean,
): void {
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.6;
  if (charGlyph) {
    ctx.font = `600 ${Math.round(r * 2.2)}px Inter, system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(charGlyph, x, y);
  } else if (style === 'triangleup' || style === 'arrowup') {
    ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r, y + r * 0.85); ctx.lineTo(x - r, y + r * 0.85); ctx.closePath(); ctx.fill();
  } else if (style === 'triangledown' || style === 'arrowdown') {
    ctx.beginPath(); ctx.moveTo(x, y + r); ctx.lineTo(x + r, y - r * 0.85); ctx.lineTo(x - r, y - r * 0.85); ctx.closePath(); ctx.fill();
  } else if (style === 'diamond') {
    ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y); ctx.closePath(); ctx.fill();
  } else if (style === 'square' || style === 'flag') {
    ctx.fillRect(x - r * 0.8, y - r * 0.8, r * 1.6, r * 1.6);
  } else if (style === 'cross') {
    ctx.beginPath(); ctx.moveTo(x - r, y); ctx.lineTo(x + r, y); ctx.moveTo(x, y - r); ctx.lineTo(x, y + r); ctx.stroke();
  } else if (style === 'xcross') {
    const d = r * 0.78;
    ctx.beginPath(); ctx.moveTo(x - d, y - d); ctx.lineTo(x + d, y + d); ctx.moveTo(x + d, y - d); ctx.lineTo(x - d, y + d); ctx.stroke();
  } else if (style === 'labelup' || style === 'labeldown') {
    const label = text || (style === 'labelup' ? '▲' : '▼');
    ctx.font = '600 9.5px "JetBrains Mono", monospace';
    const w = Math.max(18, Math.ceil(ctx.measureText(label).width) + 8);
    const h = 15;
    ctx.beginPath(); ctx.roundRect(x - w / 2, y - h / 2, w, h, 3); ctx.fill();
    ctx.fillStyle = textColor; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(label, x, y + 0.5);
    ctx.restore();
    return;
  } else {
    ctx.beginPath(); ctx.arc(x, y, r * 0.78, 0, Math.PI * 2); ctx.fill();
  }

  if (text) {
    ctx.font = '500 9.5px "JetBrains Mono", monospace';
    ctx.fillStyle = textColor; ctx.textAlign = 'center';
    ctx.textBaseline = above ? 'bottom' : 'top';
    ctx.fillText(text, x, above ? y - r - 2 : y + r + 2);
  }
  ctx.restore();
}

/** Draws Pine `plotshape`/`plotchar` markers culled strictly to visible bar indices `[minIdx, maxIdx]`. */
export function drawScriptShapes(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  bars: readonly Bar[],
  results: readonly ScriptEvalResult[],
  chart: IChartApi,
  series: ISeriesApi<SeriesType>,
  anchor: BarCoordAnchor,
  minIdx: number,
  maxIdx: number,
): void {
  const showCaption = anchor.spacing >= 4.5;
  for (const res of results) {
    for (const sh of res.shapes) {
      const r = SIZE_PX[sh.size] ?? 5;
      const isLabelStyle = sh.style === 'labelup' || sh.style === 'labeldown';
      for (const pt of sh.points) {
        if (pt.barIndex < minIdx || pt.barIndex > maxIdx) continue;
        const x = resolveScriptX(pt.barIndex, 'bar_index', bars, chart, anchor);
        if (x === null || x < -24 || x > w + 24) continue;
        const bar = bars[pt.barIndex];
        let y: number | null = null;
        let above = sh.location === 'abovebar' || sh.location === 'top';
        if (sh.location === 'top') y = 14 + r;
        else if (sh.location === 'bottom') { y = h - 12 - r; above = false; }
        else if (sh.location === 'absolute' && pt.value !== null) {
          const c = series.priceToCoordinate(pt.value);
          y = c !== null ? Number(c) : null;
        } else if (bar && res.overlay) {
          const c = series.priceToCoordinate(above ? bar.high : bar.low);
          y = c !== null ? Number(c) + (above ? -(r + 6) : r + 6) : null;
        } else {
          y = above ? 14 + r : h - 12 - r;
        }
        if (y === null || !Number.isFinite(y)) continue;
        const label = showCaption || isLabelStyle ? (pt.text ?? sh.text) : '';
        drawGlyph(ctx, sh.style, sh.charGlyph, x, y, r, pt.color, label, pt.textColor, above);
      }
    }
  }
}
