import { projectDrawing, timeToX } from './chart-coord-utils';
import {
  renderBuildCursor,
  renderBuildRipples,
  resolveActiveBuildCursor,
  stepSmoothCursor,
} from './drawing-build-cursor';
import { renderDrawingItem, renderSnapIndicator } from './drawing-render-helpers';
import {
  applyProceduralBuild,
  hasActiveReveal,
  resolveDrawingRevealProgress,
} from './drawing-reveal-utils';
import { hitTestPositionBadges, renderPositionLineBadges } from './position-line-badges-renderer';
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
import type { PositionBadgeInput } from '@/lib/drawings/position-line-badge-utils';
import type { Bar, SymbolSpec } from '@/lib/market/market.types';
import type { CoordContext } from './chart-coord-utils';
import type { ActiveBuildCursor, BuildCursorSample } from './drawing-build-cursor';
import type { BuildRipple, DrawingRevealState } from './drawing-reveal-utils';
import type { PositionBadgeHitBox } from './position-line-badges-renderer';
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
  positionOverlays?: PositionBadgeInput[];
  isReplay?: boolean;
  reveal?: DrawingRevealState | null;
  spec: SymbolSpec;
  stepSec: number;
  getBars: () => Bar[];
}

const isPosKind = (k: DrawingItem['kind']) => k === 'position-rr' || k === 'long-position' || k === 'short-position';

export class TaviDrawingsPrimitive implements ISeriesPrimitive<Time> {
  private attachedParam: SeriesAttachedParameter<Time> | null = null;
  private state: PrimitiveRenderState;
  private priceBadge: PriceAxisBadgeState | null = null;
  private crosshairY: number | null = null;
  private rafId: number | null = null;
  private revealOriginMs: number | null = null;
  private smoothCursor: ActiveBuildCursor | null = null;
  private positionBadgeBoxes: PositionBadgeHitBox[] = [];
  private readonly paneViewList: readonly IPrimitivePaneView[];
  private readonly priceAxisViewList: readonly IPrimitivePaneView[];

  constructor(initial: PrimitiveRenderState) {
    this.state = initial;
    const mkRenderer = (fn: (ctx: CanvasRenderingContext2D, w: number, h: number, p: SeriesAttachedParameter<Time>) => void): IPrimitivePaneRenderer => ({
      draw: (target) => {
        const param = this.attachedParam;
        if (!param) return;
        target.useMediaCoordinateSpace(({ context, mediaSize }) => fn(context, mediaSize.width, mediaSize.height, param));
      },
    });
    const bgRenderer = mkRenderer((c, w, h, p) => this.drawZonesBehindCandles(c, w, h, p));
    const topRenderer = mkRenderer((c, w, h, p) => this.drawAll(c, w, h, p));
    const axisRenderer = mkRenderer((c, w, h, p) =>
      renderPriceAxisBadge(c, w, h, p.series as ISeriesApi<'Candlestick'>, this.priceBadge, this.crosshairY, this.state.spec.precision),
    );
    this.paneViewList = [
      { zOrder: () => 'bottom', renderer: () => bgRenderer },
      { zOrder: () => 'top', renderer: () => topRenderer },
    ];
    // 'top' prioritizes the live current-candle price + countdown pill above position, SL/TP, and alert axis labels.
    this.priceAxisViewList = [{ zOrder: () => 'top', renderer: () => axisRenderer }];
  }

  attached(param: SeriesAttachedParameter<Time>): void { this.attachedParam = param; }
  detached(): void { this.stopRevealLoop(); this.attachedParam = null; }
  paneViews(): readonly IPrimitivePaneView[] { return this.paneViewList; }
  priceAxisPaneViews(): readonly IPrimitivePaneView[] { return this.priceAxisViewList; }
  requestRedraw(): void { this.attachedParam?.requestUpdate(); }
  hitTestPositionBadge(x: number, y: number): PositionBadgeHitBox | null { return hitTestPositionBadges(this.positionBadgeBoxes, x, y); }

  updateState(next: Partial<PrimitiveRenderState>): void {
    const prevSeq = this.state.reveal?.seq ?? -1;
    this.state = { ...this.state, ...next };
    const nextReveal = this.state.reveal;
    if (nextReveal && nextReveal.seq !== prevSeq && nextReveal.totalMs > 0) {
      // Anchor origin on primitive receipt so frame 0 always begins cleanly at 0ms.
      this.revealOriginMs = performance.now();
      this.smoothCursor = null;
      this.startRevealLoop();
    } else if (!nextReveal) {
      this.revealOriginMs = null;
      this.smoothCursor = null;
      this.stopRevealLoop();
    }
    this.attachedParam?.requestUpdate();
  }

  updatePriceBadge(next: PriceAxisBadgeState | null): void {
    if (priceBadgeEquals(this.priceBadge, next)) return;
    this.priceBadge = next;
    this.attachedParam?.requestUpdate();
  }

  updateCrosshairY(y: number | null): void {
    const next = y !== null && Number.isFinite(y) ? y : null;
    if (this.crosshairY === next) return;
    this.crosshairY = next;
    this.attachedParam?.requestUpdate();
  }

  private elapsedRevealMs(): number {
    if (!this.state.reveal) return Infinity;
    const origin = this.revealOriginMs ?? this.state.reveal.startedAtMs;
    return Math.max(0, performance.now() - origin);
  }

  private startRevealLoop(): void {
    this.stopRevealLoop();
    const tick = () => {
      if (!this.attachedParam || !hasActiveReveal(this.state.reveal, this.elapsedRevealMs())) {
        this.rafId = null; this.smoothCursor = null;
        this.attachedParam?.requestUpdate();
        return;
      }
      this.attachedParam.requestUpdate();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private stopRevealLoop(): void {
    if (this.rafId !== null) { cancelAnimationFrame(this.rafId); this.rafId = null; }
  }

  private drawZonesBehindCandles(
    ctx: CanvasRenderingContext2D, canvasWidth: number, canvasHeight: number, param: SeriesAttachedParameter<Time>,
  ): void {
    const bars = this.state.getBars();
    if (bars.length === 0) return;
    const coordCtx: CoordContext = { chart: param.chart, series: param.series as never, bars, stepSec: this.state.stepSec };
    const priceToY = (price: number) => { const c = param.series.priceToCoordinate(price); return c !== null ? Number(c) : null; };
    const rev = this.state.reveal;
    const elapsed = this.elapsedRevealMs();
    const list: DrawingItem[] = [...(this.state.visible ? this.state.drawings : []), ...(this.state.draft ? [this.state.draft] : [])];
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, canvasWidth, canvasHeight); ctx.clip();
    for (const item of list) {
      if (!isPosKind(item.kind)) continue;
      const prog = resolveDrawingRevealProgress(rev, item.id, elapsed);
      if (prog <= 0.005) continue;
      let proj = projectDrawing(coordCtx, item, canvasWidth, canvasHeight);
      const entry = rev?.entries[item.id];
      ctx.save();
      if (entry && prog < 0.999) proj = applyProceduralBuild(ctx, item, proj, prog, elapsed, entry, false).coords;
      if (proj.p1 && proj.p2 && proj.slY !== null && proj.tpY !== null) {
        renderPositionZonesBg(ctx, item, proj.p1, proj.p2, proj.slY, proj.tpY, canvasWidth, canvasHeight, bars, this.state.stepSec, priceToY);
      }
      ctx.restore();
    }
    ctx.restore();
  }

  private drawAll(
    ctx: CanvasRenderingContext2D, canvasWidth: number, canvasHeight: number, param: SeriesAttachedParameter<Time>,
  ): void {
    const bars = this.state.getBars();
    if (bars.length === 0) return;
    const coordCtx: CoordContext = { chart: param.chart, series: param.series as never, bars, stepSec: this.state.stepSec };
    const priceToY = (price: number) => { const c = param.series.priceToCoordinate(price); return c !== null ? Number(c) : null; };
    const tToX = (t: number) => timeToX(coordCtx, t);
    const rev = this.state.reveal;
    const elapsed = this.elapsedRevealMs();
    const revealActive = hasActiveReveal(rev, elapsed);
    const ripples: BuildRipple[] = [];
    const cursorSamples: BuildCursorSample[] = [];

    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, canvasWidth, canvasHeight); ctx.clip();

    if (this.state.visible) {
      for (const item of this.state.drawings) {
        const prog = resolveDrawingRevealProgress(rev, item.id, elapsed);
        if (prog <= 0.005) continue;
        const projected = projectDrawing(coordCtx, item, canvasWidth, canvasHeight);
        const entry = revealActive ? rev?.entries[item.id] : undefined;
        const baseOpts = {
          selected: item.id === this.state.selectedId, hovered: item.id === this.state.hoveredId,
          isEditing: item.id === this.state.editingTextId, isReplay: Boolean(this.state.isReplay),
          spec: this.state.spec, stepSec: this.state.stepSec, bars, priceToY, timeToX: tToX,
          requestRedraw: () => this.requestRedraw(),
        };
        if (entry && (prog < 0.999 || elapsed - (entry.startMs + entry.durationMs) <= 290)) {
          ctx.save();
          const built = applyProceduralBuild(ctx, item, projected, prog, elapsed, entry, true);
          for (const r of built.ripples) ripples.push(r);
          if (built.cursorPoint) cursorSamples.push({ point: built.cursorPoint, index: entry.index, weight: built.cursorWeight, toolLabel: built.toolLabel });
          renderDrawingItem(ctx, item, prog < 0.999 ? built.coords : projected, { ...baseOpts, hovered: baseOpts.hovered || built.showBuildHandles });
          ctx.restore();
        } else {
          renderDrawingItem(ctx, item, projected, baseOpts);
        }
      }
    }

    if (this.state.draft) {
      renderDrawingItem(ctx, this.state.draft, projectDrawing(coordCtx, this.state.draft, canvasWidth, canvasHeight), {
        selected: true, hovered: false, isDraft: true, isReplay: Boolean(this.state.isReplay),
        spec: this.state.spec, stepSec: this.state.stepSec, bars, priceToY, timeToX: tToX,
        requestRedraw: () => this.requestRedraw(),
      });
    }

    for (const ghost of this.state.ghostOrders) {
      const y = priceToY(ghost.price);
      if (y === null || y < -8 || y > canvasHeight + 8) continue;
      ctx.save();
      ctx.strokeStyle = ghost.side === 'LONG' ? '#2962ff' : '#f23645';
      ctx.lineWidth = 1.4; ctx.setLineDash([5, 5]);
      ctx.beginPath(); ctx.moveTo(0, Math.round(y) + 0.5); ctx.lineTo(canvasWidth, Math.round(y) + 0.5); ctx.stroke();
      ctx.restore();
    }

    this.positionBadgeBoxes = this.state.positionOverlays?.length
      ? renderPositionLineBadges(ctx, this.state.positionOverlays, bars, canvasWidth, canvasHeight, this.state.spec, priceToY)
      : [];

    if (revealActive && rev) {
      renderBuildRipples(ctx, ripples, canvasWidth, canvasHeight);
      this.smoothCursor = stepSmoothCursor(this.smoothCursor, resolveActiveBuildCursor(cursorSamples));
      renderBuildCursor(ctx, this.smoothCursor, rev.totalMs - elapsed, canvasWidth, canvasHeight);
    }

    if (this.state.snapHint) renderSnapIndicator(ctx, this.state.snapHint.point, this.state.snapHint.label);
    ctx.restore();
  }
}
