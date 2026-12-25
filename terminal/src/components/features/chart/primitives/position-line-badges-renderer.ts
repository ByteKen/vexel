import {
  computePositionLineMetrics,
  layoutStackedPills,
  shouldShowProtectionBadges,
} from '@/lib/drawings/position-line-badge-utils';
import { tickBus } from '@/lib/market/tick-bus';
import type { PositionBadgeInput } from '@/lib/drawings/position-line-badge-utils';
import type { Bar, SymbolSpec } from '@/lib/market/market.types';

export interface PositionBadgeHitBox {
  positionId: string;
  kind: 'entry' | 'sl' | 'tp';
  x: number;
  y: number;
  w: number;
  h: number;
}

interface PillSegment {
  text: string;
  color: string;
  bold?: boolean;
  gapAfter?: number;
  dividerAfter?: boolean;
}

interface DrawnCapsuleSpec {
  key: string;
  positionId: string;
  kind: 'entry' | 'sl' | 'tp';
  rawY: number;
  priority: number;
  height: number;
  bg: string;
  border: string;
  alpha: number;
  segments: PillSegment[];
}

const FONT_REGULAR = '500 10.5px "JetBrains Mono", monospace';
const FONT_BOLD = '600 10.5px "JetBrains Mono", monospace';
const ENTRY_H = 22;
const PROT_H = 20;
const RIGHT_MARGIN = 8;
const RADIUS = 5;
const PAD_X = 8;
const DIVIDER_PAD = 7;

function resolveMarkPrice(item: PositionBadgeInput, bars: readonly Bar[]): number {
  const q = tickBus.getLatest(item.symbol);
  if (q && q.bid > 0 && q.ask > 0) return item.side === 'LONG' ? q.bid : q.ask;
  return bars[bars.length - 1]?.close ?? item.entry;
}

function measureSegmentsWidth(ctx: CanvasRenderingContext2D, segments: readonly PillSegment[]): number {
  let w = PAD_X * 2;
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    ctx.font = seg.bold ? FONT_BOLD : FONT_REGULAR;
    w += ctx.measureText(seg.text).width;
    if (i < segments.length - 1) w += seg.dividerAfter ? DIVIDER_PAD * 2 + 1 : (seg.gapAfter ?? 5);
  }
  return Math.ceil(w);
}

function drawCapsule(
  ctx: CanvasRenderingContext2D,
  spec: DrawnCapsuleSpec,
  centerY: number,
  shifted: boolean,
  canvasWidth: number,
): PositionBadgeHitBox {
  const w = measureSegmentsWidth(ctx, spec.segments);
  const x = Math.max(6, Math.round(canvasWidth - w - RIGHT_MARGIN));
  const top = Math.round(centerY - spec.height / 2);

  ctx.save();
  ctx.globalAlpha = spec.alpha;

  if (shifted) {
    ctx.strokeStyle = spec.border;
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 2]);
    ctx.beginPath();
    ctx.moveTo(x - 10, Math.round(spec.rawY) + 0.5);
    ctx.lineTo(x, Math.round(centerY) + 0.5);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.shadowColor = 'rgba(0, 0, 0, 0.48)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 2;
  ctx.fillStyle = spec.bg;
  ctx.beginPath();
  ctx.roundRect(x, top, w, spec.height, RADIUS);
  ctx.fill();

  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = spec.border;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x + 0.5, top + 0.5, w - 1, spec.height - 1, RADIUS);
  ctx.stroke();

  let cursorX = x + PAD_X;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const textY = top + spec.height / 2 + 0.5;

  for (let i = 0; i < spec.segments.length; i++) {
    const seg = spec.segments[i];
    ctx.font = seg.bold ? FONT_BOLD : FONT_REGULAR;
    ctx.fillStyle = seg.color;
    ctx.fillText(seg.text, cursorX, textY);
    cursorX += ctx.measureText(seg.text).width;
    if (i < spec.segments.length - 1) {
      if (seg.dividerAfter) {
        const divX = Math.round(cursorX + DIVIDER_PAD) + 0.5;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.13)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(divX, top + 5);
        ctx.lineTo(divX, top + spec.height - 5);
        ctx.stroke();
        cursorX += DIVIDER_PAD * 2 + 1;
      } else {
        cursorX += seg.gapAfter ?? 5;
      }
    }
  }

  ctx.restore();
  return { positionId: spec.positionId, kind: spec.kind, x, y: top, w, h: spec.height };
}

function buildProtectionCapsule(
  item: PositionBadgeInput,
  kind: 'tp' | 'sl',
  rawY: number,
  amountText: string,
  secondaryText: string | null,
  totalPositions: number,
): DrawnCapsuleSpec {
  const isTp = kind === 'tp';
  const staged = isTp ? item.tpStaged : item.slStaged;
  const tag = isTp ? (staged ? 'TP · DRAG' : 'TP') : (staged ? 'SL · DRAG' : 'SL');
  return {
    key: `${item.id}:${kind}`,
    positionId: item.id,
    kind,
    rawY,
    priority: staged ? 3 : item.selected ? 2 : 0,
    height: PROT_H,
    bg: isTp
      ? (staged ? 'rgba(12, 46, 39, 0.96)' : 'rgba(15, 31, 28, 0.93)')
      : (staged ? 'rgba(60, 17, 23, 0.96)' : 'rgba(35, 17, 20, 0.93)'),
    border: isTp
      ? (staged ? '#089981' : item.selected ? 'rgba(8, 153, 129, 0.62)' : 'rgba(8, 153, 129, 0.36)')
      : (staged ? '#f23645' : item.selected ? 'rgba(242, 54, 69, 0.62)' : 'rgba(242, 54, 69, 0.36)'),
    alpha: item.selected || item.hovered || totalPositions <= 1 ? 1 : 0.85,
    segments: [
      { text: tag, color: isTp ? '#4ad9bf' : '#ff7b86', bold: true, dividerAfter: true },
      { text: amountText, color: isTp ? '#e6faf5' : '#fdecef', bold: true, gapAfter: 6 },
      ...(secondaryText ? [{ text: secondaryText, color: isTp ? '#7ed5c5' : '#ee9aa2' }] : []),
    ],
  };
}

/** Renders right-anchored Tavi position capsules pixel-locked with canvas price lines. */
export function renderPositionLineBadges(
  ctx: CanvasRenderingContext2D,
  positions: readonly PositionBadgeInput[],
  bars: readonly Bar[],
  canvasWidth: number,
  canvasHeight: number,
  spec: SymbolSpec,
  priceToY: (price: number) => number | null,
): PositionBadgeHitBox[] {
  if (positions.length === 0 || canvasWidth < 140 || canvasHeight < 40) return [];
  const anySelected = positions.some((p) => p.selected);
  const capsules: DrawnCapsuleSpec[] = [];

  for (const item of positions) {
    const m = computePositionLineMetrics(item, resolveMarkPrice(item, bars), spec);
    const isLong = item.side === 'LONG';
    const focus = item.selected || item.hovered;
    const entryY = priceToY(item.entry);

    if (entryY !== null && Number.isFinite(entryY) && entryY >= -ENTRY_H && entryY <= canvasHeight + ENTRY_H) {
      const pnlColor = m.pnlTone === 'bull' ? '#26d0b1' : m.pnlTone === 'bear' ? '#ff6b78' : '#d2d2da';
      const rColor = m.pnlTone === 'bull' ? '#8ce3d3' : m.pnlTone === 'bear' ? '#f9a3ab' : '#9898a2';
      capsules.push({
        key: `${item.id}:entry`, positionId: item.id, kind: 'entry', rawY: entryY,
        priority: item.selected ? 3 : item.hovered ? 2 : 1, height: ENTRY_H,
        bg: focus ? 'rgba(34, 34, 40, 0.96)' : 'rgba(24, 24, 28, 0.94)',
        border: item.selected ? 'rgba(255, 255, 255, 0.42)' : item.hovered ? 'rgba(255, 255, 255, 0.26)' : 'rgba(255, 255, 255, 0.13)',
        alpha: anySelected && !focus ? 0.62 : 1,
        segments: [
          { text: m.sideLabel, color: isLong ? '#4ad9bf' : '#ff7b86', bold: true, gapAfter: 5 },
          { text: m.lotsText, color: '#e6e6eb', dividerAfter: true },
          { text: m.pnlText, color: pnlColor, bold: true, dividerAfter: true },
          { text: m.liveMetricText, color: rColor },
        ],
      });
    }

    if (!shouldShowProtectionBadges(positions.length, item)) continue;
    if (item.tp > 0 && m.tpPayoutText) {
      const tpY = priceToY(item.tp);
      if (tpY !== null && Number.isFinite(tpY) && tpY >= -PROT_H && tpY <= canvasHeight + PROT_H) {
        capsules.push(buildProtectionCapsule(item, 'tp', tpY, m.tpPayoutText, m.tpSecondaryText, positions.length));
      }
    }
    if (item.sl > 0 && m.slRiskText) {
      const slY = priceToY(item.sl);
      if (slY !== null && Number.isFinite(slY) && slY >= -PROT_H && slY <= canvasHeight + PROT_H) {
        capsules.push(buildProtectionCapsule(item, 'sl', slY, m.slRiskText, m.slSecondaryText, positions.length));
      }
    }
  }

  if (capsules.length === 0) return [];
  const layout = layoutStackedPills(capsules.map((c) => ({ id: c.key, rawY: c.rawY, priority: c.priority })), ENTRY_H, 14, Math.max(14, canvasHeight - 14), 3);
  const hitBoxes: PositionBadgeHitBox[] = [];
  for (const cap of [...capsules].sort((a, b) => a.priority - b.priority)) {
    const slot = layout.get(cap.key);
    if (slot) hitBoxes.push(drawCapsule(ctx, cap, slot.y, slot.shifted, canvasWidth));
  }
  return hitBoxes;
}

export function hitTestPositionBadges(boxes: readonly PositionBadgeHitBox[], x: number, y: number): PositionBadgeHitBox | null {
  for (let i = boxes.length - 1; i >= 0; i--) {
    const b = boxes[i];
    if (x >= b.x - 2 && x <= b.x + b.w + 2 && y >= b.y - 2 && y <= b.y + b.h + 2) return b;
  }
  return null;
}
