import { defaultFibConfigForKind } from '@/lib/drawings/fib-presets';
import type { DrawingItem, DrawingKind, LineStrokeStyle } from '@/lib/drawings/drawing.types';
import type { SymbolCode, Timeframe } from '@/lib/market/market.types';
import type {
  AiChartPlan,
  AiExtraDrawing,
  AiPathPoint,
  AiPriceLevel,
  AiPriceZone,
  AiScenarioPath,
  PlanConvertOptions,
} from './ai-chart-plan.types';

const LEVEL_COLORS: Record<AiPriceLevel['kind'], string> = { support: '#089981', resistance: '#f23645', liquidity: '#e5b84b', trigger: '#ffffff' };
const ZONE_COLORS: Record<AiPriceZone['kind'], string> = { demand: '#089981', supply: '#f23645', fvg: '#e5b84b', poi: '#9a9a9a' };
const PATH_COLORS: Record<AiScenarioPath['tone'], string> = { bull: '#089981', bear: '#f23645', neutral: '#ffffff' };

function computePlanPriceSpan(plan: AiChartPlan, opts: PlanConvertOptions): { low: number; high: number } {
  let lo = Infinity;
  let hi = -Infinity;
  const push = (v?: number | null) => {
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
  };
  for (const lv of plan.levels) push(lv.price);
  for (const z of plan.zones) { push(z.low); push(z.high); }
  for (const p of plan.paths) for (const pt of p.points) push(pt.price);
  for (const d of plan.drawings ?? []) {
    push(d.p1.price);
    push(d.p2?.price);
    push(d.p3?.price);
    push(d.channelPrice);
    for (const pt of d.points ?? []) push(pt.price);
  }
  if (plan.tradeBox) { push(plan.tradeBox.entry); push(plan.tradeBox.sl); push(plan.tradeBox.tp); }
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
    push(opts.fallbackLow);
    push(opts.fallbackHigh);
  }
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return { low: 1, high: 2 };
  const pad = Math.max((hi - lo) * 0.08, hi * 0.0008);
  return { low: lo - pad, high: hi + pad };
}

function makeBase(
  id: string, symbol: SymbolCode, timeframe: Timeframe, kind: DrawingKind,
  p1: AiPathPoint, color: string, label: string, createdAtMs: number,
  extra: Partial<DrawingItem> = {},
): DrawingItem {
  return {
    id, symbol, timeframe, kind, p1, color,
    opacity: 0.9, lineWidth: 1.3, lineStyle: 'solid', extendRight: false,
    label, locked: false, pinnedToAgent: false, createdAtMs,
    ...extra,
  };
}

function defaultExtraColor(kind: AiExtraDrawing['kind']): string {
  if (kind === 'fib' || kind === 'fib-extension') return '#e5b84b';
  if (kind === 'frvp' || kind === 'anchored-vp' || kind === 'anchored-vwap') return '#2962ff';
  if (kind === 'arrow-mark-up') return '#089981';
  if (kind === 'arrow-mark-down') return '#f23645';
  return '#ffffff';
}

function collectExtraPoints(d: AiExtraDrawing): AiPathPoint[] {
  if (d.points && d.points.length >= 2) return d.points;
  const pts: AiPathPoint[] = [d.p1];
  if (d.p2) pts.push(d.p2);
  if (d.p3) pts.push(d.p3);
  return pts;
}

function mapExtraDrawing(
  d: AiExtraDrawing, id: string, symbol: SymbolCode, timeframe: Timeframe,
  stepSec: number, padPrice: number, createdAtMs: number,
): DrawingItem {
  const color = d.color || defaultExtraColor(d.kind);
  const lineStyle: LineStrokeStyle = d.lineStyle ?? (d.kind === 'vertical' || d.kind === 'cross-line' ? 'dashed' : 'solid');
  if (d.kind === 'fib' || d.kind === 'fib-extension') {
    const pts = collectExtraPoints(d);
    const baseCfg = defaultFibConfigForKind(d.kind, color);
    return makeBase(id, symbol, timeframe, d.kind, d.p1, color, d.label ?? '', createdAtMs, {
      p2: d.p2 ?? pts[1],
      path: d.kind === 'fib-extension' ? pts : undefined,
      fibConfig: d.extendRight ? { ...baseCfg, extendMode: 'right' } : baseCfg,
      extendRight: Boolean(d.extendRight),
    });
  }
  if (d.kind === 'frvp' || d.kind === 'anchored-vp' || d.kind === 'anchored-vwap') {
    return makeBase(id, symbol, timeframe, d.kind, d.p1, color, d.label ?? '', createdAtMs, {
      p2: d.kind === 'frvp' ? (d.p2 ?? undefined) : undefined,
      opacity: d.kind === 'anchored-vwap' ? 0.92 : 0.35,
      lineWidth: d.kind === 'anchored-vwap' ? 1.5 : 1.2,
      lineStyle,
    });
  }
  if (d.kind === 'parallel-channel') {
    return makeBase(id, symbol, timeframe, 'parallel-channel', d.p1, color, d.label ?? '', createdAtMs, {
      p2: d.p2 ?? undefined, slPrice: d.channelPrice ?? d.p1.price - padPrice, opacity: 0.08, lineStyle,
    });
  }
  if (d.kind === 'callout') {
    const p2 = d.p2 ?? { time: d.p1.time + stepSec * 4, price: d.p1.price + padPrice * 0.6 };
    return makeBase(id, symbol, timeframe, 'callout', d.p1, color, d.label || 'Note', createdAtMs, { p2, fontSize: 12 });
  }
  if (d.kind === 'text') {
    return makeBase(id, symbol, timeframe, 'text', d.p1, color, d.label || 'Note', createdAtMs, { fontSize: 12 });
  }
  if (d.kind === 'ellipse' || d.kind === 'triangle' || d.kind === 'polyline') {
    const pts = collectExtraPoints(d);
    return makeBase(id, symbol, timeframe, d.kind, pts[0], color, d.label ?? '', createdAtMs, {
      p2: pts[pts.length - 1], path: pts, closed: Boolean(d.closed), lineStyle,
      opacity: d.kind === 'polyline' && !d.closed ? 0.9 : 0.1,
    });
  }
  const isArea = d.kind === 'price-range' || d.kind === 'date-price-range' || d.kind === 'circle';
  return makeBase(id, symbol, timeframe, d.kind, d.p1, color, d.label ?? '', createdAtMs, {
    p2: d.p2 ?? undefined, lineStyle, extendRight: Boolean(d.extendRight),
    opacity: isArea ? 0.12 : 0.9,
  });
}

/**
 * Converts an AI Chart Plan into native, immediately editable Tavi drawings ordered bottom-to-top
 * so background bands never steal clicks from zones, lines, paths, or the interactive R:R trade box.
 */
export function aiChartPlanToDrawings(
  plan: AiChartPlan,
  symbol: SymbolCode,
  timeframe: Timeframe,
  optsOrAnchor: number | PlanConvertOptions,
  legacyNowMs?: number,
): DrawingItem[] {
  const opts: PlanConvertOptions =
    typeof optsOrAnchor === 'number'
      ? { anchorTime: optsOrAnchor, nowMs: legacyNowMs }
      : optsOrAnchor;
  const nowMs = opts.nowMs ?? Date.now();
  const stepSec = Math.max(60, opts.stepSec ?? 900);
  const span = computePlanPriceSpan(plan, opts);
  const padPrice = Math.max((span.high - span.low) * 0.14, span.high * 0.0006);
  const out: DrawingItem[] = [];
  let seq = 0;
  const nextId = (tag: string) => `ai-${plan.id}-${tag}-${++seq}-${nowMs}`;

  const extras = plan.drawings ?? [];
  const pushExtras = (kinds: ReadonlyArray<AiExtraDrawing['kind']>) => {
    for (const d of extras) {
      if (kinds.includes(d.kind)) {
        out.push(mapExtraDrawing(d, nextId(d.kind), symbol, timeframe, stepSec, padPrice, nowMs + seq));
      }
    }
  };

  if (plan.timeWindow) {
    const tw = plan.timeWindow;
    out.push(makeBase(nextId('win'), symbol, timeframe, 'date-range',
      { time: tw.startTime, price: span.high }, '#9a9a9a', tw.label, nowMs + seq,
      { p2: { time: tw.endTime, price: span.low }, opacity: 0.06, lineWidth: 1, lineStyle: 'dashed' },
    ));
  }
  pushExtras(['frvp', 'anchored-vp']);

  for (const z of plan.zones) {
    const kind: DrawingKind = z.kind === 'fvg' ? 'fvg' : z.kind === 'demand' || z.kind === 'supply' ? 'order-block' : 'rectangle';
    out.push(makeBase(nextId('zone'), symbol, timeframe, kind,
      { time: z.startTime, price: z.high }, ZONE_COLORS[z.kind] ?? '#9a9a9a', z.label, nowMs + seq,
      { p2: { time: z.endTime, price: z.low }, opacity: z.kind === 'fvg' ? 0.1 : 0.12, lineWidth: 1 },
    ));
  }
  pushExtras(['fib', 'fib-extension', 'parallel-channel', 'price-range', 'date-price-range', 'vertical', 'circle', 'ellipse', 'triangle', 'anchored-vwap']);

  const earliestZone = plan.zones.reduce((m, z) => Math.min(m, z.startTime), Infinity);
  const rayStart = Math.max(
    60,
    Math.min(plan.timeWindow?.startTime ?? opts.anchorTime, earliestZone, opts.anchorTime) - stepSec * 12,
  );
  const priceSpan = Math.max(1e-6, span.high - span.low);
  const placedLevels: Array<{ price: number; slot: number }> = [];
  for (const lv of plan.levels) {
    const closeNeighbor = placedLevels.find((p) => Math.abs(p.price - lv.price) / priceSpan < 0.032);
    const slot = closeNeighbor ? (closeNeighbor.slot + 1) % 3 : 0;
    placedLevels.push({ price: lv.price, slot });
    const levelTime = typeof lv.startTime === 'number' && Number.isFinite(lv.startTime) && lv.startTime > 0
      ? lv.startTime : rayStart + slot * stepSec * 14;
    out.push(makeBase(nextId('lv'), symbol, timeframe, 'horizontal-ray',
      { time: levelTime, price: lv.price }, LEVEL_COLORS[lv.kind] ?? '#ffffff', lv.label, nowMs + seq,
      { lineWidth: 1.15, lineStyle: lv.kind === 'liquidity' ? 'dashed' : 'solid', extendRight: true },
    ));
  }
  pushExtras(['horizontal', 'horizontal-ray', 'trendline', 'ray', 'extended-line', 'arrow', 'cross-line', 'polyline', 'forecast']);

  for (const path of plan.paths) {
    if (path.points.length < 2) continue;
    out.push(makeBase(nextId('path'), symbol, timeframe, 'path',
      path.points[0], PATH_COLORS[path.tone] ?? '#ffffff', path.label, nowMs + seq,
      { p2: path.points[path.points.length - 1], path: path.points, opacity: 0.95, lineWidth: 2, lineStyle: 'dashed' },
    ));
  }
  pushExtras(['arrow-mark-up', 'arrow-mark-down', 'callout', 'text']);

  if (plan.tradeBox) {
    const tb = plan.tradeBox;
    out.push(makeBase(nextId('rr'), symbol, timeframe, tb.side === 'LONG' ? 'long-position' : 'short-position',
      { time: tb.startTime, price: tb.entry }, tb.side === 'LONG' ? '#089981' : '#f23645',
      `${tb.side} 1:${tb.riskReward.toFixed(2)}`, nowMs + seq,
      { p2: { time: tb.endTime, price: tb.entry }, slPrice: tb.sl, tpPrice: tb.tp, lineWidth: 1 },
    ));
  }

  return out;
}

/** Returns IDs of all unlocked AI-placed drawings (`ai-*`) belonging to the given symbol. */
export function getSymbolAiDrawingIds(drawings: readonly DrawingItem[], symbol: SymbolCode): string[] {
  const sym = symbol.toUpperCase();
  return drawings
    .filter((d) => d.symbol.toUpperCase() === sym && !d.locked && d.id.startsWith('ai-'))
    .map((d) => d.id);
}

/**
 * Computes drawing IDs to clear atomically before applying a new AI chart plan.
 * Defaults to clearing all unlocked AI drawings (`ai-*`) on the target symbol while
 * preserving manual drawings, locked AI drawings, and other symbols.
 */
export function resolveReplacedAiDrawingIds(
  drawings: readonly DrawingItem[],
  symbol: SymbolCode,
  replaceExisting = true,
): string[] {
  return replaceExisting ? getSymbolAiDrawingIds(drawings, symbol) : [];
}
