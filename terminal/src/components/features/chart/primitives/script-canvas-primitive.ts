import { mergeBgColorRuns, resolveVisibleBarBounds } from '@/lib/market/chart-render-perf-utils';
import {
  buildBarCoordAnchor, drawScriptBoxes, drawScriptLabels, drawScriptLines,
} from './script-objects-renderer';
import { drawScriptShapes } from './script-shape-renderer';
import type {
  IChartApi, IPrimitivePaneRenderer, IPrimitivePaneView, ISeriesApi,
  ISeriesPrimitive, SeriesAttachedParameter, SeriesType, Time,
} from 'lightweight-charts';
import type { Bar } from '@/lib/market/market.types';
import type { ScriptEvalResult, ScriptPlotOutput } from '@/lib/script/script.types';

export interface ScriptPaneHeaderChip {
  title: string;
  values: Array<{ text: string; color: string }>;
}

export interface ScriptCanvasPayload {
  bars: readonly Bar[];
  results: readonly ScriptEvalResult[];
  header: ScriptPaneHeaderChip | null;
}

function indexFillSources(res: ScriptEvalResult): {
  plots: Map<string, ScriptPlotOutput>;
  hlines: Map<string, number>;
} {
  const plots = new Map<string, ScriptPlotOutput>();
  for (const p of res.plots) plots.set(p.id, p);
  const hlines = new Map<string, number>();
  for (const h of res.hlines) {
    if (Number.isFinite(h.price)) hlines.set(h.id, h.price);
  }
  return { plots, hlines };
}

function readFillVal(
  plots: Map<string, ScriptPlotOutput>,
  hlines: Map<string, number>,
  ref: string,
  barIdx: number,
): number | null {
  const plot = plots.get(ref);
  if (plot) {
    const pt = plot.points[barIdx];
    return pt && pt.value !== null && Number.isFinite(pt.value) ? pt.value : null;
  }
  const hp = hlines.get(ref);
  return hp !== undefined ? hp : null;
}

/** Draws Script `bgcolor`, `fill`, `box`, `line`, `label`, `plotshape`/`plotchar` strictly culled to visible bars. */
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
    const bounds = resolveVisibleBarBounds(bars.length, chart.timeScale().getVisibleLogicalRange(), 2);
    const anchor = buildBarCoordAnchor(bars, chart);
    if (!bounds || !anchor) return;

    const { i0, i1 } = bounds;
    const spacing = anchor.spacing;
    const xAt = (idx: number) => anchor.x + (idx - anchor.idx) * spacing;

    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip();

    for (const res of results) {
      if (res.bgColors.length > 0) {
        const runs = mergeBgColorRuns(res.bgColors, i0, i1);
        for (const run of runs) {
          const left = Math.max(-2, xAt(run.startIdx) - spacing / 2);
          const right = Math.min(w + 2, xAt(run.endIdx) + spacing / 2 + 0.5);
          if (right <= left) continue;
          ctx.fillStyle = run.color;
          ctx.fillRect(left, 0, right - left, h);
        }
      }

      if (res.fills.length > 0) {
        const { plots, hlines } = indexFillSources(res);
        const startI = Math.max(1, i0);
        for (const fill of res.fills) {
          for (let i = startI; i <= i1; i += 1) {
            const col = fill.colors[i];
            if (!col) continue;
            const x0 = xAt(i - 1);
            const x1 = xAt(i);
            if (x1 < -spacing || x0 > w + spacing) continue;
            const a0 = readFillVal(plots, hlines, fill.refA, i - 1);
            const a1 = readFillVal(plots, hlines, fill.refA, i);
            const b0 = readFillVal(plots, hlines, fill.refB, i - 1);
            const b1 = readFillVal(plots, hlines, fill.refB, i);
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
    }

    drawScriptBoxes(ctx, w, h, bars, results, chart, series, anchor);
    ctx.restore();
  }

  private drawShapesAndHeader(
    ctx: CanvasRenderingContext2D, w: number, h: number, chart: IChartApi, series: ISeriesApi<SeriesType>,
  ): void {
    const { bars, results, header } = this.payload;
    if (bars.length === 0 && !header) return;
    const bounds = resolveVisibleBarBounds(bars.length, chart.timeScale().getVisibleLogicalRange(), 4);
    const anchor = buildBarCoordAnchor(bars, chart);
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip();

    if (results.length > 0 && anchor) {
      drawScriptLines(ctx, w, h, bars, results, chart, series, anchor);
      drawScriptShapes(
        ctx, w, h, bars, results, chart, series, anchor,
        bounds ? bounds.i0 : 0,
        bounds ? bounds.i1 : bars.length - 1,
      );
      drawScriptLabels(ctx, w, h, bars, results, chart, series, anchor);
    }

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
    ctx.restore();
  }
}
