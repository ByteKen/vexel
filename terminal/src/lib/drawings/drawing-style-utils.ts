import { isFibOrGannKind } from './fib-presets';
import { isInlineTextKind } from './text-geometry-utils';
import type {
  DrawingItem,
  DrawingKind,
  LabelAlignH,
  LabelAlignV,
  LineStrokeStyle,
  PositionStyleConfig,
  VolumeProfileStyleConfig,
} from './drawing.types';
import type { Timeframe } from '@/lib/market/market.types';

export type DrawingToolFamily =
  | 'fib'
  | 'volume-profile'
  | 'position'
  | 'text'
  | 'emoji'
  | 'zone'
  | 'line';

export const EXTENDED_COLOR_SWATCHES = [
  '#ffffff', '#9a9a9a', '#089981', '#f23645', '#2962ff', '#e5b84b', '#a78bfa', '#06b6d4', '#f97316',
] as const;

export const DEFAULT_VP_STYLE: VolumeProfileStyleConfig = {
  rows: 24,
  valueAreaPct: 70,
  upColor: '#089981',
  downColor: '#f23645',
  pocColor: '#f59e0b',
  vaLineColor: '#d1d4dc',
  showPoc: true,
  showVaLines: true,
  showVaShade: true,
};

export interface VpPalettePreset {
  id: 'classic' | 'ocean' | 'mono';
  label: string;
  upColor: string;
  downColor: string;
  pocColor: string;
}

export const VP_PALETTE_PRESETS: readonly VpPalettePreset[] = [
  { id: 'classic', label: 'Green / Red', upColor: '#089981', downColor: '#f23645', pocColor: '#f59e0b' },
  { id: 'ocean', label: 'Blue / Gold', upColor: '#2962ff', downColor: '#e5b84b', pocColor: '#f23645' },
  { id: 'mono', label: 'Monochrome', upColor: '#94a3b8', downColor: '#475569', pocColor: '#ffffff' },
];

export const VP_ROW_OPTIONS = [16, 24, 36, 48, 70] as const;

export const POSITION_RR_PRESETS = [1, 1.5, 2, 3, 4] as const;

export const DEFAULT_POSITION_STYLE: PositionStyleConfig = {
  tpColor: '#089981',
  slColor: '#f23645',
  entryColor: '#ffffff',
  zoneOpacity: 0.14,
  showTrail: true,
  defaultRr: 2,
};

const ZONE_KINDS = new Set<DrawingKind>([
  'rectangle', 'rotated-rectangle', 'circle', 'ellipse', 'triangle', 'polyline',
  'order-block', 'fvg', 'parallel-channel', 'price-range', 'date-range', 'date-price-range', 'sector',
]);

export function classifyDrawingFamily(kind: DrawingKind): DrawingToolFamily {
  if (isFibOrGannKind(kind)) return 'fib';
  if (kind === 'frvp' || kind === 'anchored-vp') return 'volume-profile';
  if (kind === 'long-position' || kind === 'short-position' || kind === 'position-rr') return 'position';
  if (isInlineTextKind(kind)) return 'text';
  if (kind === 'emoji') return 'emoji';
  if (ZONE_KINDS.has(kind)) return 'zone';
  return 'line';
}

export function resolveVpStyle(d: Pick<DrawingItem, 'vpConfig'>): VolumeProfileStyleConfig {
  const c = d.vpConfig;
  if (!c) return { ...DEFAULT_VP_STYLE };
  return {
    rows: Number.isFinite(c.rows) ? Math.max(8, Math.min(120, Math.round(c.rows))) : DEFAULT_VP_STYLE.rows,
    valueAreaPct: Number.isFinite(c.valueAreaPct) ? Math.max(40, Math.min(95, Math.round(c.valueAreaPct))) : DEFAULT_VP_STYLE.valueAreaPct,
    upColor: c.upColor || DEFAULT_VP_STYLE.upColor,
    downColor: c.downColor || DEFAULT_VP_STYLE.downColor,
    pocColor: c.pocColor || DEFAULT_VP_STYLE.pocColor,
    vaLineColor: c.vaLineColor || DEFAULT_VP_STYLE.vaLineColor,
    showPoc: c.showPoc !== false,
    showVaLines: c.showVaLines !== false,
    showVaShade: c.showVaShade !== false,
  };
}

export function matchVpPaletteId(cfg: VolumeProfileStyleConfig): VpPalettePreset['id'] | 'custom' {
  const up = cfg.upColor.toLowerCase();
  const dn = cfg.downColor.toLowerCase();
  const found = VP_PALETTE_PRESETS.find((p) => p.upColor === up && p.downColor === dn);
  return found ? found.id : 'custom';
}

export function resolvePositionStyle(d: Pick<DrawingItem, 'positionConfig'>): PositionStyleConfig {
  const c = d.positionConfig;
  if (!c) return { ...DEFAULT_POSITION_STYLE };
  return {
    tpColor: c.tpColor || DEFAULT_POSITION_STYLE.tpColor,
    slColor: c.slColor || DEFAULT_POSITION_STYLE.slColor,
    entryColor: c.entryColor || DEFAULT_POSITION_STYLE.entryColor,
    zoneOpacity: Number.isFinite(c.zoneOpacity) ? Math.max(0.04, Math.min(0.45, c.zoneOpacity)) : DEFAULT_POSITION_STYLE.zoneOpacity,
    showTrail: c.showTrail !== false,
    defaultRr: Number.isFinite(c.defaultRr) ? Math.max(0.25, Math.min(20, c.defaultRr)) : DEFAULT_POSITION_STYLE.defaultRr,
  };
}

export interface PositionSpawnViewport {
  priceSpan?: number;
  visibleBars?: number;
}

/** Computes viewport-proportioned SL, TP, and bar width for new Long/Short Position drawings on any symbol/TF. */
export function computePositionSpawnGeometry(params: {
  entryPrice: number;
  isShort: boolean;
  pipSize: number;
  precision: number;
  stepSec: number;
  defaultRr?: number;
  viewport?: PositionSpawnViewport;
}): { slPrice: number; tpPrice: number; widthSec: number } {
  const { entryPrice, isShort, pipSize, precision, stepSec, viewport } = params;
  const rr = Math.max(0.25, Math.min(20, Number.isFinite(params.defaultRr) ? Number(params.defaultRr) : DEFAULT_POSITION_STYLE.defaultRr));
  const rnd = (n: number) => Number(n.toFixed(precision));
  const span = viewport?.priceSpan;

  let slDist: number;
  if (typeof span === 'number' && Number.isFinite(span) && span > 0) {
    const budgetRatio = Math.min(0.11, 0.42 / (1 + rr));
    slDist = Math.max(pipSize * 4, span * Math.max(0.055, budgetRatio));
  } else {
    slDist = Math.max(pipSize * 45, entryPrice * 0.004);
  }
  if (!isShort) slDist = Math.min(slDist, Math.max(pipSize, entryPrice * 0.45));
  const rawTpDist = slDist * rr;
  const tpDist = isShort ? Math.min(rawTpDist, Math.max(pipSize, entryPrice * 0.65)) : rawTpDist;

  const visBars = viewport?.visibleBars;
  const widthBars =
    typeof visBars === 'number' && Number.isFinite(visBars) && visBars > 0
      ? Math.max(24, Math.min(72, Math.round(visBars * 0.24)))
      : 28;

  return {
    slPrice: rnd(isShort ? entryPrice + slDist : entryPrice - slDist),
    tpPrice: rnd(isShort ? entryPrice - tpDist : entryPrice + tpDist),
    widthSec: Math.max(1, stepSec) * widthBars,
  };
}

/** Recomputes TP price to match a target R:R ratio relative to current Entry and SL. */
export function applyPositionTargetRr(
  drawing: Pick<DrawingItem, 'kind' | 'p1' | 'slPrice' | 'tpPrice'>,
  targetRr: number,
  precision: number,
): number | null {
  if (drawing.slPrice === undefined || !Number.isFinite(targetRr) || targetRr <= 0) return null;
  const risk = Math.abs(drawing.p1.price - drawing.slPrice);
  if (risk <= 0) return null;
  const isShort = drawing.kind === 'short-position' || (drawing.tpPrice !== undefined && drawing.tpPrice < drawing.p1.price);
  const nextTp = isShort ? drawing.p1.price - risk * targetRr : drawing.p1.price + risk * targetRr;
  return Number(Math.max(0, nextTp).toFixed(precision));
}

export interface DrawingStyleDefault {
  color: string;
  opacity: number;
  lineWidth: number;
  lineStyle: LineStrokeStyle;
  extendRight: boolean;
  labelAlignH?: LabelAlignH;
  labelAlignV?: LabelAlignV;
  labelBg?: boolean;
  fontSize?: number;
  fontBold?: boolean;
  fontItalic?: boolean;
  emojiSize?: number;
  emojiRotation?: number;
  vpConfig?: VolumeProfileStyleConfig;
  positionConfig?: PositionStyleConfig;
  visibleTimeframes?: Timeframe[];
}

export function extractStyleDefaultFromDrawing(d: DrawingItem): DrawingStyleDefault {
  return {
    color: d.color,
    opacity: d.opacity,
    lineWidth: d.lineWidth,
    lineStyle: d.lineStyle,
    extendRight: d.extendRight,
    labelAlignH: d.labelAlignH,
    labelAlignV: d.labelAlignV,
    labelBg: d.labelBg,
    fontSize: d.fontSize,
    fontBold: d.fontBold,
    fontItalic: d.fontItalic,
    emojiSize: d.emojiSize,
    emojiRotation: d.emojiRotation,
    vpConfig: d.vpConfig ? { ...d.vpConfig } : undefined,
    positionConfig: d.positionConfig ? { ...d.positionConfig } : undefined,
    visibleTimeframes: d.visibleTimeframes ? [...d.visibleTimeframes] : undefined,
  };
}

export function applyStyleDefaultToDraft(draft: DrawingItem, saved?: DrawingStyleDefault): DrawingItem {
  if (!saved) return draft;
  return {
    ...draft,
    color: saved.color || draft.color,
    opacity: Number.isFinite(saved.opacity) ? saved.opacity : draft.opacity,
    lineWidth: Number.isFinite(saved.lineWidth) ? saved.lineWidth : draft.lineWidth,
    lineStyle: saved.lineStyle ?? draft.lineStyle,
    extendRight: typeof saved.extendRight === 'boolean' ? saved.extendRight : draft.extendRight,
    labelAlignH: saved.labelAlignH ?? draft.labelAlignH,
    labelAlignV: saved.labelAlignV ?? draft.labelAlignV,
    labelBg: saved.labelBg ?? draft.labelBg,
    fontSize: saved.fontSize ?? draft.fontSize,
    fontBold: saved.fontBold ?? draft.fontBold,
    fontItalic: saved.fontItalic ?? draft.fontItalic,
    emojiSize: saved.emojiSize ?? draft.emojiSize,
    emojiRotation: saved.emojiRotation ?? draft.emojiRotation,
    vpConfig: saved.vpConfig ? { ...saved.vpConfig } : draft.vpConfig,
    positionConfig: saved.positionConfig ? { ...saved.positionConfig } : draft.positionConfig,
    visibleTimeframes: saved.visibleTimeframes ? [...saved.visibleTimeframes] : draft.visibleTimeframes,
  };
}
