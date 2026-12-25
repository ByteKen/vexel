import type { DrawingItem, DrawingKind } from '@/lib/drawings/drawing.types';
import type { SymbolCode, Timeframe } from '@/lib/market/market.types';

export const TAVI_DRAWINGS_SCHEMA = 'tavi.drawings.v1' as const;
const COMPACT_PREFIX = 'TAVI1:';

export interface TaviDrawingsBundle {
  schema: typeof TAVI_DRAWINGS_SCHEMA;
  app: 'Tavi';
  exportedAtUtc: string;
  symbol: SymbolCode;
  timeframe: Timeframe;
  note?: string;
  drawings: DrawingItem[];
}

export interface ParsedDrawingsBundle {
  sourceSymbol: SymbolCode;
  timeframe: Timeframe;
  exportedAtUtc: string;
  note?: string;
  drawings: DrawingItem[];
}

const VALID_KINDS = new Set<string>([
  'trendline', 'ray', 'extended-line', 'horizontal', 'horizontal-ray', 'vertical', 'cross-line',
  'parallel-channel', 'arrow', 'arrow-marker', 'arrow-mark-up', 'arrow-mark-down',
  'fib', 'fib-extension', 'fib-channel', 'fib-time-zone', 'fib-speed-fan', 'fib-trend-time',
  'fib-circles', 'fib-spiral', 'fib-arcs', 'fib-wedge', 'pitchfan',
  'gann-box', 'gann-square-fixed', 'gann-square', 'gann-fan',
  'rectangle', 'rotated-rectangle', 'path', 'circle', 'ellipse', 'polyline', 'triangle', 'arc', 'curve', 'double-curve',
  'order-block', 'fvg', 'long-position', 'short-position', 'position-rr',
  'forecast', 'bars-pattern', 'ghost-feed', 'sector', 'anchored-vwap', 'frvp', 'anchored-vp',
  'price-range', 'date-range', 'date-price-range',
  'brush', 'highlighter', 'text', 'callout', 'emoji',
]);

export function buildDrawingsBundle(
  symbol: SymbolCode,
  timeframe: Timeframe,
  drawings: readonly DrawingItem[],
  opts?: { includeHidden?: boolean; note?: string },
): TaviDrawingsBundle {
  const includeHidden = opts?.includeHidden ?? false;
  const cleaned: DrawingItem[] = drawings
    .filter((d) => d.symbol === symbol && d.kind !== 'measure' && (includeHidden || !d.hidden))
    .map((d) => ({ ...d, pinnedToAgent: false }));

  return {
    schema: TAVI_DRAWINGS_SCHEMA,
    app: 'Tavi',
    exportedAtUtc: new Date().toISOString(),
    symbol,
    timeframe,
    ...(opts?.note?.trim() ? { note: opts.note.trim().slice(0, 140) } : {}),
    drawings: cleaned,
  };
}

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(b64u: string): string {
  const padded = b64u.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64u.length % 4)) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

export function encodeCompactShareCode(bundle: TaviDrawingsBundle): string {
  return `${COMPACT_PREFIX}${toBase64Url(JSON.stringify(bundle))}`;
}

function isValidPoint(v: unknown): v is { time: number; price: number } {
  if (!v || typeof v !== 'object') return false;
  const pt = v as { time?: unknown; price?: unknown };
  return typeof pt.time === 'number' && Number.isFinite(pt.time) && typeof pt.price === 'number' && Number.isFinite(pt.price);
}

export function parseDrawingsBundle(rawInput: string, targetSymbol?: SymbolCode): ParsedDrawingsBundle {
  const trimmed = rawInput.trim();
  if (!trimmed) throw new Error('Paste a TAVI1 setup code or select a .tavi.json file.');
  const jsonText = trimmed.startsWith(COMPACT_PREFIX)
    ? fromBase64Url(trimmed.slice(COMPACT_PREFIX.length).trim())
    : trimmed;

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('Invalid Tavi setup format — expected JSON or a TAVI1: setup code.');
  }
  if (!parsed || typeof parsed !== 'object') throw new Error('Invalid setup payload.');
  const obj = parsed as Partial<TaviDrawingsBundle>;
  if (obj.schema !== TAVI_DRAWINGS_SCHEMA || !Array.isArray(obj.drawings)) {
    throw new Error(`Unsupported schema (expected ${TAVI_DRAWINGS_SCHEMA}).`);
  }

  const sourceSymbol = (typeof obj.symbol === 'string' && obj.symbol.trim() ? obj.symbol.trim() : 'GOLD') as SymbolCode;
  const bundleTf = (typeof obj.timeframe === 'string' && obj.timeframe.trim() ? obj.timeframe.trim() : '15m') as Timeframe;
  const resolvedSymbol = targetSymbol ?? sourceSymbol;
  const stamp = Date.now();
  const sanitized: DrawingItem[] = [];

  for (let i = 0; i < obj.drawings.length && sanitized.length < 250; i += 1) {
    const raw = obj.drawings[i] as Partial<DrawingItem> | null;
    if (!raw || typeof raw !== 'object') continue;
    if (typeof raw.kind !== 'string' || !VALID_KINDS.has(raw.kind) || !isValidPoint(raw.p1)) continue;
    const p2 = isValidPoint(raw.p2) ? { time: raw.p2.time, price: raw.p2.price } : undefined;
    const path = Array.isArray(raw.path) ? raw.path.filter(isValidPoint).map((p) => ({ time: p.time, price: p.price })) : undefined;

    sanitized.push({
      ...raw,
      id: `drw-imp-${stamp}-${i}-${Math.random().toString(36).slice(2, 6)}`,
      symbol: resolvedSymbol,
      timeframe: (typeof raw.timeframe === 'string' && raw.timeframe.trim() ? raw.timeframe : bundleTf) as Timeframe,
      kind: raw.kind as DrawingKind,
      p1: { time: raw.p1.time, price: raw.p1.price },
      ...(p2 ? { p2 } : { p2: undefined }),
      ...(path && path.length > 0 ? { path } : { path: undefined }),
      color: typeof raw.color === 'string' && raw.color.trim() ? raw.color : '#d4d4d8',
      opacity: typeof raw.opacity === 'number' && Number.isFinite(raw.opacity) ? Math.max(0.05, Math.min(1, raw.opacity)) : 1,
      lineWidth: typeof raw.lineWidth === 'number' && Number.isFinite(raw.lineWidth) ? Math.max(1, Math.min(6, raw.lineWidth)) : 1.5,
      lineStyle: raw.lineStyle === 'dashed' || raw.lineStyle === 'dotted' ? raw.lineStyle : 'solid',
      extendRight: Boolean(raw.extendRight),
      label: typeof raw.label === 'string' ? raw.label : '',
      pinnedToAgent: false,
      locked: false,
      createdAtMs: typeof raw.createdAtMs === 'number' && Number.isFinite(raw.createdAtMs) ? raw.createdAtMs : stamp,
    });
  }

  if (sanitized.length === 0) {
    throw new Error('No valid drawings found in this setup bundle.');
  }

  return {
    sourceSymbol,
    timeframe: bundleTf,
    exportedAtUtc: typeof obj.exportedAtUtc === 'string' ? obj.exportedAtUtc : new Date().toISOString(),
    note: typeof obj.note === 'string' ? obj.note : undefined,
    drawings: sanitized,
  };
}

export async function copyPngDataUrlToClipboard(dataUrl: string): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
    return false;
  }
  try {
    const blob = await (await fetch(dataUrl)).blob();
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    return true;
  } catch {
    return false;
  }
}
