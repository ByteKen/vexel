import {
  buildBarCoordAnchor, drawScriptBoxes, drawScriptLabels, drawScriptLines, resolveScriptX,
} from './script-objects-renderer';
import type {
  IChartApi, IPrimitivePaneRenderer, IPrimitivePaneView, ISeriesApi,
  ISeriesPrimitive, SeriesAttachedParameter, SeriesType, Time, UTCTimestamp,
} from 'lightweight-charts';
import type { Bar } from '@/lib/market/market.types';
import type { ScriptEvalResult, ScriptShapeOutput, ShapeSizeKind } from '@/lib/script/script.types';

export interface ScriptPaneHeaderChip {
  title: string;
  values: Array<{ text: string; color: string }>;
}

export interface ScriptCanvasPayload {
  bars: readonly Bar[];
  results: readonly ScriptEvalResult[];
  header: ScriptPaneHeaderChip | null;
}

const SIZE_PX: Record<ShapeSizeKind, number> = { tiny: 3.5, small: 5, normal: 6.5, large: 8.5 };

function resolveSeriesVal(res: ScriptEvalResult, ref: string, barIdx: number): number | null {
  const plot = res.plots.find((p) => p.id === ref);
  if (plot) {
    const pt = plot.points[barIdx];
    return pt && pt.value !== null && Number.isFinite(pt.value) ? pt.value : null;
  }
  const hline = res.hlines.find((h) => h.id === ref);
  return hline && Number.isFinite(hline.price) ? hline.price : null;
}

function drawGlyph(
  ctx: CanvasRenderingContext2D,
  style: ScriptShapeOutput['style'],
  charGlyph: string,
  x: number,
  y: number,
  r: number,
  color: string,
  text: string,
  textColor: string,
  above: boolean,
): void {
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.6;
  if (charGlyph) {
    ctx.font = `600 ${Math.round(r * 2.2)}px Inter, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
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
    ctx.fillStyle = textColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x, y + 0.5);
    ctx.restore();
    return;
  } else {
    ctx.beginPath(); ctx.arc(x, y, r * 0.78, 0, Math.PI * 2); ctx.fill();
  }

  if (text) {
    ctx.font = '500 9.5px "JetBrains Mono", monospace';
    ctx.fillStyle = textColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = above ? 'bottom' : 'top';
    ctx.fillText(text, x, above ? y - r - 2 : y + r + 2);
  }
  ctx.restore();
}

/** Draws Script `bgcolor`, `fill`, `plotshape`/`plotchar`, and optional sub-pane header chips. */
export class ScriptCanvasPrimitive implements ISeriesPrimitive<Time> {
  private param: SeriesAttachedParameter<Time> | null = null;
  private payload: ScriptCanvasPayload = { bars: [], results: [], header: null };
  private readonly views: readonly IPrimitivePaneView[];

  constructor() {
    const bg: IPrimitivePaneRenderer = {
      draw: (target) => {
        if (!this.param) return;
        const { chart, series } = this.param;
        target.useMediaCoordinateSpace(({ context, mediaSize }) => {
          this.drawBgAndFills(context, mediaSize.width, mediaSize.height, chart, series);
        });
      },
    };
    const fg: IPrimitivePaneRenderer = {
      draw: (target) => {
        if (!this.param) return;
        const { chart, series } = this.param;
        target.useMediaCoordinateSpace(({ context, mediaSize }) => {
          this.drawShapesAndHeader(context, mediaSize.width, mediaSize.height, chart, series);
        });
      },
    };
    this.views = [
      { zOrder: () => 'bottom', renderer: () => bg },
      { zOrder: () => 'top', renderer: () => fg },
    ];
  }

  attached(param: SeriesAttachedParameter<Time>): void { this.param = param; }
  detached(): void { this.param = null; }
  paneViews(): readonly IPrimitivePaneView[] { return this.views; }

  setPayload(next: ScriptCanvasPayload): void {
    this.payload = next;
    this.param?.requestUpdate();
  }

  private drawBgAndFills(
    ctx: CanvasRenderingContext2D, w: number, h: number, chart: IChartApi, series: ISeriesApi<SeriesType>,
  ): void {
    const { bars, results } = this.payload;
    if (bars.length === 0 || results.length === 0) return;
    const ts = chart.timeScale();
    const spacing = Math.max(2, ts.options().barSpacing);
    const xs = bars.map((b) => ts.timeToCoordinate(b.time as UTCTimestamp));
    const anchor = buildBarCoordAnchor(bars, chart);

    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip();

    for (const res of results) {
      for (let i = 0; i < bars.length; i += 1) {
        const col = res.bgColors[i];
        const x = xs[i];
        if (!col || x === null || x < -spacing || x > w + spacing) continue;
        ctx.fillStyle = col;
        ctx.fillRect(x - spacing / 2, 0, spacing + 0.5, h);
      }

      for (const fill of res.fills) {
        for (let i = 1; i < bars.length; i += 1) {
          const col = fill.colors[i];
          const x0 = xs[i - 1], x1 = xs[i];
          if (!col || x0 === null || x1 === null || (x0 < -spacing && x1 < -spacing) || (x0 > w + spacing && x1 > w + spacing)) continue;
          const a0 = resolveSeriesVal(res, fill.refA, i - 1);
          const a1 = resolveSeriesVal(res, fill.refA, i);
          const b0 = resolveSeriesVal(res, fill.refB, i - 1);
          const b1 = resolveSeriesVal(res, fill.refB, i);
          if (a0 === null || a1 === null || b0 === null || b1 === null) continue;
          const ya0 = series.priceToCoordinate(a0), ya1 = series.priceToCoordinate(a1);
          const yb0 = series.priceToCoordinate(b0), yb1 = series.priceToCoordinate(b1);
          if (ya0 === null || ya1 === null || yb0 === null || yb1 === null) continue;
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.moveTo(x0, ya0); ctx.lineTo(x1, ya1); ctx.lineTo(x1, yb1); ctx.lineTo(x0, yb0);
          ctx.closePath();
          ctx.fill();
        }
      }
    }
    drawScriptBoxes(ctx, w, h, bars, results, chart, series, anchor);
    ctx.restore();
  }

  private drawShapesAndHeader(
    ctx: CanvasRenderingContext2D, w: number, h: number, chart: IChartApi, series: ISeriesApi<SeriesType>,
  ): void {
    const { bars, results, header } = this.payload;
    const ts = chart.timeScale();
    const anchor = buildBarCoordAnchor(bars, chart);
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip();

    drawScriptLines(ctx, w, h, bars, results, chart, series, anchor);
    const showCaption = ts.options().barSpacing >= 4.5;
    for (const res of results) {
      for (const sh of res.shapes) {
        const r = SIZE_PX[sh.size] ?? 5;
        const isLabelStyle = sh.style === 'labelup' || sh.style === 'labeldown';
        for (const pt of sh.points) {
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
          drawGlyph(ctx, sh.style, sh.charGlyph, Number(x), y, r, pt.color, label, pt.textColor, above);
        }
      }
    }
    drawScriptLabels(ctx, w, h, bars, results, chart, series, anchor);

    if (header) {
      let cx = 10;
      const cy = 14;
      ctx.textBaseline = 'middle';
      ctx.font = '600 10.5px Inter, system-ui, sans-serif';
      ctx.fillStyle = 'rgba(212, 212, 216, 0.85)';
      ctx.fillText(header.title, cx, cy);
      cx += ctx.measureText(header.title).width + 8;
      ctx.font = '500 10px "JetBrains Mono", monospace';
      for (const item of header.values) {
        ctx.fillStyle = item.color;
        ctx.fillText(item.text, cx, cy);
        cx += ctx.measureText(item.text).width + 7;
        if (cx > w - 24) break;
      }
    }
    drawScriptBoxes(ctx, w, h, bars, results, chart, series, anchor);
    ctx.restore();
  }
}
