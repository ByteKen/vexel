import { clipHorizontalRange, clipVerticalRange } from '@/lib/drawings/drawing-clip-utils';
import { computeSessionOverlayGeometry } from '@/lib/market/session-overlay-utils';
import { timeToX } from './chart-coord-utils';
import { hexToRgba } from './drawing-canvas-utils';
import type {
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesPrimitive,
  SeriesAttachedParameter,
  Time,
} from 'lightweight-charts';
import type { Bar } from '@/lib/market/market.types';
import type { SessionOverlayConfig, SessionOverlayGeometry } from '@/lib/market/session-overlay-utils';
import type { CoordContext } from './chart-coord-utils';

export interface SessionOverlayState {
  config: SessionOverlayConfig;
  brokerOffsetSec: number;
  stepSec: number;
  precision: number;
  getBars: () => Bar[];
}

interface CachedSessionGeom {
  bars: readonly Bar[];
  len: number;
  firstTime: number;
  lastTime: number;
  lastHigh: number;
  lastLow: number;
  lastClose: number;
  brokerOffsetSec: number;
  stepSec: number;
  config: SessionOverlayConfig;
  geom: SessionOverlayGeometry;
}

export class SessionOverlayPrimitive implements ISeriesPrimitive<Time> {
  private host: SeriesAttachedParameter<Time> | null = null;
  private state: SessionOverlayState;
  private cached: CachedSessionGeom | null = null;
  private readonly paneView: IPrimitivePaneView;

  constructor(initial: SessionOverlayState) {
    this.state = initial;
    this.paneView = {
      zOrder: () => 'bottom',
      renderer: () => this.createRenderer(),
    };
  }

  attached(param: SeriesAttachedParameter<Time>): void {
    this.host = param;
    param.requestUpdate();
  }

  detached(): void {
    this.host = null;
  }

  updateState(patch: Partial<SessionOverlayState>): void {
    this.state = { ...this.state, ...patch };
    this.host?.requestUpdate();
  }

  requestRedraw(): void {
    this.host?.requestUpdate();
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return [this.paneView];
  }

  private createRenderer(): IPrimitivePaneRenderer {
    return {
      draw: (target) => {
        target.useMediaCoordinateSpace(({ context, mediaSize }) => {
          this.render(context, mediaSize.width, mediaSize.height);
        });
      },
    };
  }

  private render(ctx: CanvasRenderingContext2D, width: number, height: number): void {
    const param = this.host;
    const { config, brokerOffsetSec, stepSec, precision } = this.state;
    if (!param || !config.enabled || width <= 0 || height <= 0) return;

    const bars = this.state.getBars();
    if (bars.length === 0) return;

    const first = bars[0];
    const last = bars[bars.length - 1];
    const hit = this.cached;
    let geom: SessionOverlayGeometry;
    if (
      hit &&
      hit.bars === bars &&
      hit.len === bars.length &&
      hit.firstTime === first.time &&
      hit.lastTime === last.time &&
      hit.lastHigh === last.high &&
      hit.lastLow === last.low &&
      hit.lastClose === last.close &&
      hit.brokerOffsetSec === brokerOffsetSec &&
      hit.stepSec === stepSec &&
      hit.config === config
    ) {
      geom = hit.geom;
    } else {
      geom = computeSessionOverlayGeometry(bars, brokerOffsetSec, config, stepSec);
      this.cached = {
        bars, len: bars.length, firstTime: first.time, lastTime: last.time,
        lastHigh: last.high, lastLow: last.low, lastClose: last.close,
        brokerOffsetSec, stepSec, config, geom,
      };
    }
    if (geom.bands.length === 0 && geom.levels.length === 0) return;

    const coordCtx: CoordContext = {
      chart: param.chart,
      series: param.series as never,
      bars,
      stepSec,
    };
    const priceToY = (p: number): number | null => {
      const c = param.series.priceToCoordinate(p);
      return c !== null && Number.isFinite(Number(c)) ? Number(c) : null;
    };

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, width, height);
    ctx.clip();

    // 1. Shaded killzone session bands
    for (const band of geom.bands) {
      const x1 = timeToX(coordCtx, band.startTime);
      const x2 = timeToX(coordCtx, band.endTime);
      if (x1 === null || x2 === null) continue;
      const visX = clipHorizontalRange(x1, x2, width, { minWidth: 4, pad: 4 });
      if (!visX) continue;

      const yHi = priceToY(band.high);
      const yLo = priceToY(band.low);
      const visY = yHi !== null && yLo !== null
        ? clipVerticalRange(yHi, yLo, height, 4, 4)
        : { top: 0, bottom: height, height };
      if (!visY) continue;

      // Subtle vertical curtain + tighter range box
      ctx.fillStyle = hexToRgba(band.color, 0.035);
      ctx.fillRect(visX.left, 0, visX.width, height);

      if (config.showSessionRangeLines) {
        ctx.fillStyle = hexToRgba(band.color, 0.055);
        ctx.fillRect(visX.left, visY.top, visX.width, visY.height);
        ctx.strokeStyle = hexToRgba(band.color, 0.28);
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(visX.left, Math.round(visY.top) + 0.5);
        ctx.lineTo(visX.right, Math.round(visY.top) + 0.5);
        ctx.moveTo(visX.left, Math.round(visY.bottom) + 0.5);
        ctx.lineTo(visX.right, Math.round(visY.bottom) + 0.5);
        ctx.stroke();
      }

      if (visX.width >= 26) {
        ctx.setLineDash([]);
        ctx.font = '600 9px "JetBrains Mono", monospace';
        ctx.fillStyle = hexToRgba(band.color, 0.72);
        ctx.textBaseline = 'top';
        ctx.textAlign = 'left';
        ctx.fillText(band.label, Math.max(4, visX.left + 4), Math.max(24, visY.top + 3));
      }
    }

    // 2. HTF Key Levels (PDH / PDL / PWH / PWL / DO / WO)
    const occupiedLabelY: number[] = [];
    for (const lv of geom.levels) {
      const yRaw = priceToY(lv.price);
      if (yRaw === null || yRaw < -12 || yRaw > height + 12) continue;
      const y = Math.round(yRaw) + 0.5;
      const rawX = timeToX(coordCtx, lv.startTime);
      const startX = rawX !== null ? Math.max(-4, rawX) : 0;
      if (startX > width + 4) continue;

      ctx.strokeStyle = hexToRgba(lv.color, 0.58);
      ctx.lineWidth = 1;
      ctx.setLineDash(lv.dashed ? [5, 4] : []);
      ctx.beginPath();
      ctx.moveTo(startX, y);
      ctx.lineTo(width, y);
      ctx.stroke();

      // Compact right-anchored tag avoiding vertical overlaps
      let labelY = y - 8;
      if (occupiedLabelY.some((oy) => Math.abs(oy - labelY) < 14)) {
        labelY = y + 8;
      }
      occupiedLabelY.push(labelY);
      const text = `${lv.label} ${lv.price.toFixed(precision)}`;
      ctx.setLineDash([]);
      ctx.font = '500 9.5px "JetBrains Mono", monospace';
      const tw = ctx.measureText(text).width + 8;
      const lx = Math.max(startX + 4, width - tw - 6);
      ctx.fillStyle = 'rgba(18, 18, 21, 0.84)';
      ctx.strokeStyle = hexToRgba(lv.color, 0.35);
      ctx.beginPath();
      ctx.roundRect(lx, labelY - 7, tw, 14, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = hexToRgba(lv.color, 0.92);
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillText(text, lx + 4, labelY + 0.5);
    }

    ctx.restore();
  }
}
