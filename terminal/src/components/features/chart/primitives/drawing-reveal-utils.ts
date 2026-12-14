import type { ProjectedDrawingCoords } from '@/lib/drawings/drawing-geometry-utils';
import type { DrawingItem, DrawingKind, ScreenPoint } from '@/lib/drawings/drawing.types';

export interface DrawingRevealEntry {
  startMs: number;
  durationMs: number;
  index: number;
  toolLabel: string;
}

export interface DrawingRevealState {
  seq: number;
  startedAtMs: number;
  entries: Record<string, DrawingRevealEntry>;
  totalMs: number;
}

export interface BuildRipple {
  point: ScreenPoint;
  ageMs: number;
}

export interface ProceduralBuildFrame {
  coords: ProjectedDrawingCoords;
  showBuildHandles: boolean;
  cursorPoint: ScreenPoint | null;
  cursorWeight: number;
  toolLabel: string;
  ripples: BuildRipple[];
}

const MAX_TOTAL_BUILD_MS = 4200;
const RIPPLE_LIFE_MS = 280;

const clamp01 = (t: number) => Math.max(0, Math.min(1, t));
const easeOutCubic = (t: number) => 1 - Math.pow(1 - clamp01(t), 3);
const easeOutQuart = (t: number) => 1 - Math.pow(1 - clamp01(t), 4);
const easeInOutCubic = (t: number) => {
  const c = clamp01(t);
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerpPt = (a: ScreenPoint, b: ScreenPoint, t: number): ScreenPoint => ({
  x: lerp(a.x, b.x, t),
  y: lerp(a.y, b.y, t),
});

const TOOL_LABELS: Partial<Record<DrawingKind, string>> = {
  'date-range': 'Window', 'order-block': 'Order Block', fvg: 'FVG', rectangle: 'Zone',
  horizontal: 'Level', 'horizontal-ray': 'Level', 'cross-line': 'Cross', vertical: 'Time',
  trendline: 'Trendline', ray: 'Ray', 'extended-line': 'Extended Line', arrow: 'Arrow',
  'arrow-mark-up': 'Bull Marker', 'arrow-mark-down': 'Bear Marker', 'parallel-channel': 'Channel',
  fib: 'Fib', 'fib-extension': 'Fib Ext', frvp: 'Volume Profile', 'anchored-vp': 'Anchored VP',
  'anchored-vwap': 'Anchored VWAP', forecast: 'Forecast', 'price-range': 'Range', 'date-price-range': 'Range',
  circle: 'Circle', ellipse: 'Ellipse', triangle: 'Triangle', polyline: 'Pattern',
  path: 'Path', callout: 'Callout', text: 'Note', 'long-position': 'Long R:R', 'short-position': 'Short R:R',
};
const toolLabelForKind = (kind: DrawingKind) => TOOL_LABELS[kind] ?? 'Drawing';

function durationForKind(kind: DrawingKind): number {
  if (kind === 'long-position' || kind === 'short-position' || kind === 'position-rr') return 780;
  if (kind === 'path' || kind === 'polyline' || kind === 'frvp' || kind === 'anchored-vp' || kind === 'anchored-vwap') return 480;
  if (kind === 'date-range' || kind === 'order-block' || kind === 'fvg' || kind === 'rectangle' || kind === 'fib' || kind === 'fib-extension' || kind === 'parallel-channel' || kind === 'callout' || kind === 'forecast' || kind === 'triangle' || kind === 'ellipse' || kind === 'circle') return 420;
  return 280;
}

/** Builds a clear sequential procedural choreography (capped smoothly under ~4.2s). */
export function buildRevealEntries(items: readonly DrawingItem[]): Record<string, DrawingRevealEntry> {
  const entries: Record<string, DrawingRevealEntry> = {};
  let cursor = 0;
  const raw = items.map((item, index) => {
    const durationMs = durationForKind(item.kind);
    const startMs = cursor;
    cursor += Math.round(durationMs * 0.78);
    return { id: item.id, startMs, durationMs, index, toolLabel: toolLabelForKind(item.kind) };
  });
  const rawEnd = raw.reduce((m, r) => Math.max(m, r.startMs + r.durationMs), 0);
  const scale = rawEnd > MAX_TOTAL_BUILD_MS && rawEnd > 0 ? MAX_TOTAL_BUILD_MS / rawEnd : 1;
  for (const r of raw) {
    entries[r.id] = {
      startMs: Math.round(r.startMs * scale),
      durationMs: Math.max(190, Math.round(r.durationMs * scale)),
      index: r.index,
      toolLabel: r.toolLabel,
    };
  }
  return entries;
}

export function computeRevealTotalMs(entries: Record<string, DrawingRevealEntry>): number {
  let maxMs = 0;
  for (const e of Object.values(entries)) {
    const end = e.startMs + e.durationMs;
    if (end > maxMs) maxMs = end;
  }
  return maxMs > 0 ? maxMs + 180 : 0;
}

export function computeDrawingRevealProgress(entry: DrawingRevealEntry, elapsedMs: number): number {
  if (elapsedMs <= entry.startMs) return 0;
  return clamp01((elapsedMs - entry.startMs) / Math.max(1, entry.durationMs));
}

export function resolveDrawingRevealProgress(
  reveal: DrawingRevealState | null | undefined,
  id: string,
  elapsedMs: number,
): number {
  if (!reveal) return 1;
  const entry = reveal.entries[id];
  return entry ? computeDrawingRevealProgress(entry, Math.max(0, elapsedMs)) : 1;
}

export function hasActiveReveal(reveal: DrawingRevealState | null | undefined, elapsedMs: number): boolean {
  if (!reveal) return false;
  return reveal.totalMs > 0 && elapsedMs < reveal.totalMs;
}

function samplePolylineProgress(pts: readonly ScreenPoint[], t: number) {
  if (pts.length < 2) return { partial: [...pts], tip: pts[0] ?? { x: 0, y: 0 }, passed: [] as Array<{ pt: ScreenPoint; frac: number }> };
  const segLens: number[] = [];
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    const len = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    segLens.push(len);
    total += len;
  }
  if (total < 1) return { partial: [pts[0], pts[pts.length - 1]], tip: pts[pts.length - 1], passed: [] };
  const target = total * Math.max(0.01, clamp01(t));
  const partial: ScreenPoint[] = [pts[0]];
  const passed: Array<{ pt: ScreenPoint; frac: number }> = [];
  let acc = 0;
  let tip = pts[0];
  for (let i = 0; i < segLens.length; i++) {
    const len = segLens[i];
    if (acc + len <= target) {
      partial.push(pts[i + 1]);
      acc += len;
      tip = pts[i + 1];
      passed.push({ pt: pts[i + 1], frac: acc / total });
    } else {
      tip = lerpPt(pts[i], pts[i + 1], len > 0 ? (target - acc) / len : 0);
      partial.push(tip);
      break;
    }
  }
  return { partial, tip, passed };
}

function pushRipple(ripples: BuildRipple[], point: ScreenPoint | null | undefined, ageMs: number): void {
  if (point && ageMs >= 0 && ageMs <= RIPPLE_LIFE_MS) ripples.push({ point, ageMs });
}

function makeFrame(
  coords: ProjectedDrawingCoords, active: boolean, cursorPoint: ScreenPoint | null,
  cursorWeight: number, toolLabel: string, ripples: BuildRipple[],
): ProceduralBuildFrame {
  return { coords, showBuildHandles: active, cursorPoint: active ? cursorPoint : null, cursorWeight: active ? cursorWeight : 0, toolLabel, ripples };
}

/** Procedurally constructs & resizes each native DrawingItem's screen coordinates live. */
export function applyProceduralBuild(
  ctx: CanvasRenderingContext2D,
  item: DrawingItem,
  coords: ProjectedDrawingCoords,
  rawT: number,
  elapsedMs: number,
  entry: DrawingRevealEntry,
  collectEffects = true,
): ProceduralBuildFrame {
  const { p1, p2, slY, tpY, canvasWidth, canvasHeight = 900 } = coords;
  const ripples: BuildRipple[] = [];
  const ageStart = elapsedMs - entry.startMs;
  const ageEnd = elapsedMs - (entry.startMs + entry.durationMs);
  const active = rawT > 0.01 && rawT < 0.97;
  const k = item.kind;
  const lbl = entry.toolLabel;
  if (collectEffects) pushRipple(ripples, p1, ageStart);

  // 3-step Long / Short Position build: 1) Entry width -> 2) Pull SL -> 3) Pull TP
  if ((k === 'long-position' || k === 'short-position' || k === 'position-rr') && p1 && p2 && slY !== null && tpY !== null) {
    const pA = easeOutCubic(rawT / 0.36);
    const pSl = rawT > 0.36 ? easeOutQuart((rawT - 0.36) / 0.32) : 0;
    const pTp = rawT > 0.68 ? easeOutQuart((rawT - 0.68) / 0.32) : 0;
    const curP2 = { x: lerp(p1.x, Math.max(p1.x + 48, p2.x), pA), y: p1.y };
    const curSl = lerp(p1.y, slY, pSl);
    const curTp = lerp(p1.y, tpY, pTp);
    const midX = (p1.x + curP2.x) / 2;
    const cursor = rawT <= 0.36 ? curP2 : rawT <= 0.68 ? { x: midX, y: curSl } : { x: midX, y: curTp };
    if (collectEffects) pushRipple(ripples, { x: midX, y: tpY }, ageEnd);
    return makeFrame({ ...coords, p2: curP2, slY: curSl, tpY: curTp }, active, cursor, 2, lbl, ripples);
  }

  if ((k === 'frvp' || k === 'anchored-vp' || k === 'anchored-vwap') && p1) {
    const leftX = k === 'frvp' && p2 ? Math.min(p1.x, p2.x) : p1.x;
    const endX = k === 'frvp' && p2 ? Math.max(p1.x, p2.x) : canvasWidth;
    const tipX = lerp(leftX, endX, easeOutQuart(rawT));
    ctx.globalAlpha = Math.min(1, rawT * 3);
    ctx.beginPath(); ctx.rect(Math.max(0, leftX - 8), 0, Math.max(4, tipX - leftX + 16), canvasHeight); ctx.clip();
    if (collectEffects && p2) pushRipple(ripples, p2, ageEnd);
    return makeFrame(coords, active, { x: Math.min(canvasWidth - 12, tipX), y: p1.y }, 1.4, lbl, ripples);
  }
  if ((k === 'rectangle' || k === 'order-block' || k === 'fvg' || k === 'date-range' || k === 'price-range' || k === 'date-price-range' || k === 'forecast' || k === 'circle') && p1 && p2) {
    const curP2 = lerpPt(p1, p2, easeOutQuart(rawT));
    ctx.globalAlpha = Math.min(1, rawT * 3.2);
    if (rawT < 0.97 && k !== 'date-range' && k !== 'circle') {
      ctx.beginPath(); ctx.rect(Math.min(p1.x, curP2.x) - 10, 0, Math.abs(curP2.x - p1.x) + 20, canvasHeight); ctx.clip();
    }
    if (collectEffects) pushRipple(ripples, p2, ageEnd);
    return makeFrame({ ...coords, p2: curP2 }, active, curP2, 1.4, lbl, ripples);
  }
  if ((k === 'path' || k === 'polyline' || k === 'triangle') && coords.path && coords.path.length >= 2) {
    const { partial, tip, passed } = samplePolylineProgress(coords.path, easeInOutCubic(rawT));
    if (collectEffects) for (const v of passed) pushRipple(ripples, v.pt, elapsedMs - (entry.startMs + entry.durationMs * v.frac));
    return makeFrame({ ...coords, path: partial }, active, tip, 1.8, lbl, ripples);
  }
  if (k === 'parallel-channel' && p1 && p2) {
    const curP2 = lerpPt(p1, p2, easeOutCubic(rawT / 0.52));
    const curSl = lerp(p1.y, slY ?? p1.y + 36, rawT > 0.52 ? easeOutQuart((rawT - 0.52) / 0.48) : 0);
    const cursor = rawT <= 0.52 ? curP2 : { x: (p1.x + curP2.x) / 2, y: (p1.y + curP2.y) / 2 + (curSl - p1.y) };
    if (collectEffects) pushRipple(ripples, p2, ageEnd);
    return makeFrame({ ...coords, p2: curP2, slY: curSl }, active, cursor, 1.4, lbl, ripples);
  }
  if ((k === 'fib' || k === 'fib-extension') && p1 && p2) {
    const curP2 = lerpPt(p1, p2, easeOutQuart(rawT));
    const top = Math.min(p1.y, curP2.y) - 20;
    if (k === 'fib') { ctx.beginPath(); ctx.rect(0, top, canvasWidth, Math.max(4, Math.max(p1.y, curP2.y) + 20 - top)); ctx.clip(); }
    else ctx.globalAlpha = easeOutCubic(rawT);
    if (collectEffects) pushRipple(ripples, p2, ageEnd);
    return makeFrame(k === 'fib' ? { ...coords, p2: curP2 } : coords, active, curP2, 1.4, lbl, ripples);
  }

  if ((k === 'trendline' || k === 'ray' || k === 'extended-line' || k === 'arrow' || k === 'callout') && p1 && p2) {
    const curP2 = lerpPt(p1, p2, easeOutCubic(k === 'callout' ? Math.min(1, rawT / 0.55) : rawT));
    if (k === 'callout' && rawT < 0.55) ctx.globalAlpha = 0.85;
    if (collectEffects) pushRipple(ripples, p2, ageEnd);
    return makeFrame({ ...coords, p2: curP2 }, active, curP2, 1.5, lbl, ripples);
  }

  if ((k === 'horizontal' || k === 'horizontal-ray') && p1) {
    const startX = k === 'horizontal-ray' ? Math.max(0, p1.x) : 0;
    const tipX = lerp(startX, canvasWidth, easeOutCubic(rawT));
    ctx.globalAlpha = Math.min(1, rawT * 2.8);
    ctx.beginPath(); ctx.rect(Math.max(0, startX - 10), 0, Math.max(4, tipX - startX + 16), canvasHeight); ctx.clip();
    return makeFrame(coords, active, { x: Math.min(canvasWidth - 12, tipX), y: p1.y }, 1.1, lbl, ripples);
  }

  ctx.globalAlpha = easeOutCubic(rawT);
  return makeFrame(coords, active, p1, 1, lbl, ripples);
}
