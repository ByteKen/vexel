import { projectDrawing, timeToX } from './chart-coord-utils';
import { renderDrawingItem, renderSnapIndicator } from './drawing-render-helpers';
import { renderPositionZonesBg } from './position-rr-renderer';
import { priceBadgeEquals, renderPriceAxisBadge } from './price-axis-badge-renderer';
import type {
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  SeriesAttachedParameter,
  Time,
} from 'lightweight-charts';
import type { DrawingItem, GhostOrderLine, ScreenPoint } from '@/lib/drawings/drawing.types';
import type { Bar, SymbolSpec } from '@/lib/market/market.types';
import type { CoordContext } from './chart-coord-utils';
import type { PriceAxisBadgeState } from './price-axis-badge-renderer';

export interface PrimitiveRenderState {
  drawings: DrawingItem[];
  draft: DrawingItem | null;
  visible: boolean;
  selectedId: string | null;
  hoveredId: string | null;
  editingTextId?: string | null;
  snapHint: { point: ScreenPoint; label: string } | null;
  ghostOrders: GhostOrderLine[];
  spec: SymbolSpec;
  stepSec: number;
  getBars: () => Bar[];
}

function isPosKind(kind: DrawingItem['kind']): boolean {
  return kind === 'position-rr' || kind === 'long-position' || kind === 'short-position';
}

export class VexelDrawingsPrimitive implements ISeriesPrimitive<Time> {
  private attachedParam: SeriesAttachedParameter<Time> | null = null;
  private state: PrimitiveRenderState;
  private priceBadge: PriceAxisBadgeState | null = null;
  private readonly paneViewList: readonly IPrimitivePaneView[];
  private readonly priceAxisViewList: readonly IPrimitivePaneView[];

  constructor(initial: PrimitiveRenderState) {
    this.state = initial;
    const bgRenderer: IPrimitivePaneRenderer = {
      draw: (target) => {
        const param = this.attachedParam;
        if (!param) return;
        target.useMediaCoordinateSpace(({ context, mediaSize }) => {
          this.drawZonesBehindCandles(context, mediaSize.width, mediaSize.height, param);
        });
      },
    };
    const topRenderer: IPrimitivePaneRenderer = {
      draw: (target) => {
        const param = this.attachedParam;
        if (!param) return;
        target.useMediaCoordinateSpace(({ context, mediaSize }) => {
          this.drawAll(context, mediaSize.width, mediaSize.height, param);
        });
      },
    };
    const priceAxisRenderer: IPrimitivePaneRenderer = {
      draw: (target) => {
        const param = this.attachedParam;
        if (!param) return;
        target.useMediaCoordinateSpace(({ context, mediaSize }) => {
          renderPriceAxisBadge(
            context,
            mediaSize.width,
            mediaSize.height,
            param.series as ISeriesApi<'Candlestick'>,
            this.priceBadge,
          );
        });
      },
    };
    this.paneViewList = [
      { zOrder: () => 'bottom', renderer: () => bgRenderer },
      { zOrder: () => 'top', renderer: () => topRenderer },
    ];
    // 'top' prioritizes the live current-candle price + countdown pill above position, SL/TP, and alert axis labels.
    this.priceAxisViewList = [{ zOrder: () => 'top', renderer: () => priceAxisRenderer }];
  }

  attached(param: SeriesAttachedParameter<Time>): void {
    this.attachedParam = param;
  }

  detached(): void {
    this.attachedParam = null;
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return this.paneViewList;
  }

  priceAxisPaneViews(): readonly IPrimitivePaneView[] {
    return this.priceAxisViewList;
  }

  updateState(next: Partial<PrimitiveRenderState>): void {
    this.state = { ...this.state, ...next };
    this.attachedParam?.requestUpdate();
  }

  updatePriceBadge(next: PriceAxisBadgeState | null): void {
    if (priceBadgeEquals(this.priceBadge, next)) return;
    this.priceBadge = next;
    this.attachedParam?.requestUpdate();
  }

  requestRedraw(): void {
    this.attachedParam?.requestUpdate();
  }

  private drawZonesBehindCandles(
    ctx: CanvasRenderingContext2D,
    canvasWidth: number,
    canvasHeight: number,
    param: SeriesAttachedParameter<Time>,
  ): void {
    const bars = this.state.getBars();
    if (bars.length === 0) return;
    const coordCtx: CoordContext = { chart: param.chart, series: param.series as never, bars, stepSec: this.state.stepSec };
    const priceToY = (price: number) => {
      const c = param.series.priceToCoordinate(price);
      return c !== null ? Number(c) : null;
    };
    const list: DrawingItem[] = [
      ...(this.state.visible ? this.state.drawings : []),
      ...(this.state.draft ? [this.state.draft] : []),
    ];
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, canvasWidth, canvasHeight);
    ctx.clip();
    for (const item of list) {
      if (!isPosKind(item.kind)) continue;
      const proj = projectDrawing(coordCtx, item, canvasWidth, canvasHeight);
      if (proj.p1 && proj.p2 && proj.slY !== null && proj.tpY !== null) {
        renderPositionZonesBg(
          ctx, item, proj.p1, proj.p2, proj.slY, proj.tpY,
          canvasWidth, canvasHeight, bars, this.state.stepSec, priceToY,
        );
      }
    }
    ctx.restore();
  }

  private drawAll(
    ctx: CanvasRenderingContext2D,
    canvasWidth: number,
    canvasHeight: number,
    param: SeriesAttachedParameter<Time>,
  ): void {
    const bars = this.state.getBars();
    if (bars.length === 0) return;
    const coordCtx: CoordContext = { chart: param.chart, series: param.series as never, bars, stepSec: this.state.stepSec };
    const priceToY = (price: number) => {
      const c = param.series.priceToCoordinate(price);
      return c !== null ? Number(c) : null;
    };
    const tToX = (t: number) => timeToX(coordCtx, t);

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, canvasWidth, canvasHeight);
    ctx.clip();

    if (this.state.visible) {
      for (const item of this.state.drawings) {
        const projected = projectDrawing(coordCtx, item, canvasWidth, canvasHeight);
        renderDrawingItem(ctx, item, projected, {
          selected: item.id === this.state.selectedId,
          hovered: item.id === this.state.hoveredId,
          isEditing: item.id === this.state.editingTextId,
          spec: this.state.spec,
          stepSec: this.state.stepSec,
          bars,
          priceToY,
          timeToX: tToX,
        });
      }
    }

    if (this.state.draft) {
      const projected = projectDrawing(coordCtx, this.state.draft, canvasWidth, canvasHeight);
      renderDrawingItem(ctx, this.state.draft, projected, {
        selected: true,
        hovered: false,
        isDraft: true,
        spec: this.state.spec,
        stepSec: this.state.stepSec,
        bars,
        priceToY,
        timeToX: tToX,
      });
    }

    for (const ghost of this.state.ghostOrders) {
      const y = priceToY(ghost.price);
      if (y === null || y < -8 || y > canvasHeight + 8) continue;
      ctx.save();
      ctx.strokeStyle = ghost.side === 'LONG' ? '#2962ff' : '#f23645';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(0, Math.round(y) + 0.5);
      ctx.lineTo(canvasWidth, Math.round(y) + 0.5);
      ctx.stroke();
      ctx.restore();
    }

    if (this.state.snapHint) {
      renderSnapIndicator(ctx, this.state.snapHint.point, this.state.snapHint.label);
    }
    ctx.restore();
  }
}
