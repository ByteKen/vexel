import { parseDrawingsBundle } from './share-drawings-codec';
import type { ChartPoint, DrawingItem } from '@/lib/drawings/drawing.types';
import type { SymbolCode, Timeframe } from '@/lib/market/market.types';
import type { ParsedDrawingsBundle, TaviDrawingsBundle } from './share-drawings-codec';

export const COMPACT_Z_PREFIX = 'TAVI2:';
export const COMPACT_PLAIN_PREFIX = 'TAVI2U:';
export const MAX_QR_PAYLOAD_CHARS = 1_850;

interface CompactDrawingWire {
  k: string;
  p1: [number, number];
  p2?: [number, number];
  pt?: Array<[number, number]>;
  sl?: number;
  tp?: number;
  c?: string;
  o?: number;
  w?: number;
  s?: 'd' | 't';
  e?: 1;
  l?: string;
  tf?: string;
  ah?: string;
  av?: string;
  lb?: 1;
  es?: number;
  er?: number;
  fs?: number;
  fb?: 1;
  fi?: 1;
  cl?: 1;
  fc?: DrawingItem['fibConfig'];
  vc?: DrawingItem['vpConfig'];
  pc?: DrawingItem['positionConfig'];
  vt?: DrawingItem['visibleTimeframes'];
}

interface CompactBundleWire {
  v: 2;
  s: string;
  tf: string;
  t: number;
  d: CompactDrawingWire[];
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(b64u: string): Uint8Array {
  const padded = b64u.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64u.length % 4)) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

function packPoint(pt: ChartPoint): [number, number] {
  return [Math.round(pt.time), Number(pt.price.toFixed(6))];
}

function toCompactWire(bundle: TaviDrawingsBundle): CompactBundleWire {
  return {
    v: 2,
    s: bundle.symbol,
    tf: bundle.timeframe,
    t: Math.floor(Date.parse(bundle.exportedAtUtc) / 1000) || Math.floor(Date.now() / 1000),
    d: bundle.drawings.map((item) => {
      const w: CompactDrawingWire = { k: item.kind, p1: packPoint(item.p1) };
      if (item.p2) w.p2 = packPoint(item.p2);
      if (item.path && item.path.length > 0) w.pt = item.path.map(packPoint);
      if (item.slPrice !== undefined) w.sl = Number(item.slPrice.toFixed(6));
      if (item.tpPrice !== undefined) w.tp = Number(item.tpPrice.toFixed(6));
      if (item.color && item.color !== '#d4d4d8') w.c = item.color;
      if (item.opacity !== 1) w.o = Number(item.opacity.toFixed(2));
      if (item.lineWidth !== 1.5) w.w = item.lineWidth;
      if (item.lineStyle === 'dashed') w.s = 'd';
      else if (item.lineStyle === 'dotted') w.s = 't';
      if (item.extendRight) w.e = 1;
      if (item.label) w.l = item.label;
      if (item.timeframe !== bundle.timeframe) w.tf = item.timeframe;
      if (item.labelAlignH) w.ah = item.labelAlignH;
      if (item.labelAlignV) w.av = item.labelAlignV;
      if (item.labelBg) w.lb = 1;
      if (item.emojiSize !== undefined) w.es = item.emojiSize;
      if (item.emojiRotation) w.er = Math.round(item.emojiRotation);
      if (item.fontSize !== undefined) w.fs = item.fontSize;
      if (item.fontBold) w.fb = 1;
      if (item.fontItalic) w.fi = 1;
      if (item.closed) w.cl = 1;
      if (item.fibConfig) w.fc = item.fibConfig;
      if (item.vpConfig) w.vc = item.vpConfig;
      if (item.positionConfig) w.pc = item.positionConfig;
      if (item.visibleTimeframes && item.visibleTimeframes.length > 0) w.vt = item.visibleTimeframes;
      return w;
    }),
  };
}

function expandCompactWire(wire: CompactBundleWire): string {
  const drawings = wire.d.map((w) => ({
    kind: w.k,
    symbol: wire.s,
    timeframe: w.tf ?? wire.tf,
    p1: { time: w.p1[0], price: w.p1[1] },
    ...(w.p2 ? { p2: { time: w.p2[0], price: w.p2[1] } } : {}),
    ...(w.pt ? { path: w.pt.map(([time, price]) => ({ time, price })) } : {}),
    ...(w.sl !== undefined ? { slPrice: w.sl } : {}),
    ...(w.tp !== undefined ? { tpPrice: w.tp } : {}),
    color: w.c ?? '#d4d4d8',
    opacity: w.o ?? 1,
    lineWidth: w.w ?? 1.5,
    lineStyle: w.s === 'd' ? 'dashed' : w.s === 't' ? 'dotted' : 'solid',
    extendRight: w.e === 1,
    label: w.l ?? '',
    ...(w.ah ? { labelAlignH: w.ah } : {}),
    ...(w.av ? { labelAlignV: w.av } : {}),
    ...(w.lb === 1 ? { labelBg: true } : {}),
    ...(w.es !== undefined ? { emojiSize: w.es } : {}),
    ...(w.er !== undefined ? { emojiRotation: w.er } : {}),
    ...(w.fs !== undefined ? { fontSize: w.fs } : {}),
    ...(w.fb === 1 ? { fontBold: true } : {}),
    ...(w.fi === 1 ? { fontItalic: true } : {}),
    ...(w.cl === 1 ? { closed: true } : {}),
    ...(w.fc ? { fibConfig: w.fc } : {}),
    ...(w.vc ? { vpConfig: w.vc } : {}),
    ...(w.pc ? { positionConfig: w.pc } : {}),
    ...(w.vt ? { visibleTimeframes: w.vt } : {}),
  }));

  return JSON.stringify({
    schema: 'tavi.drawings.v1',
    app: 'Tavi',
    exportedAtUtc: new Date(wire.t * 1000).toISOString(),
    symbol: wire.s as SymbolCode,
    timeframe: wire.tf as Timeframe,
    drawings,
  });
}

async function runStream(bytes: Uint8Array, ctor: typeof CompressionStream | typeof DecompressionStream): Promise<Uint8Array> {
  const stream = new ctor('deflate-raw');
  const readPromise = new Response(stream.readable).arrayBuffer();
  const writer = stream.writable.getWriter();
  void writer.write(bytes as unknown as BufferSource).then(() => writer.close());
  return new Uint8Array(await readPromise);
}

/** Encodes a drawing bundle into the smallest offline string (`TAVI2:` deflate-raw + compact schema). */
export async function encodeCompressedShareCode(bundle: TaviDrawingsBundle): Promise<string> {
  const jsonBytes = new TextEncoder().encode(JSON.stringify(toCompactWire(bundle)));
  if (typeof CompressionStream !== 'undefined') {
    try {
      const deflated = await runStream(jsonBytes, CompressionStream);
      if (deflated.length < jsonBytes.length) {
        return `${COMPACT_Z_PREFIX}${bytesToBase64Url(deflated)}`;
      }
    } catch {
      // Fallback to uncompressed compact wire
    }
  }
  return `${COMPACT_PLAIN_PREFIX}${bytesToBase64Url(jsonBytes)}`;
}

/** Parses `TAVI2:`, `TAVI2U:`, `TAVI1:`, or plain `.tavi.json` setup strings offline. */
export async function parseDrawingsBundleAsync(
  rawInput: string,
  targetSymbol?: SymbolCode,
): Promise<ParsedDrawingsBundle> {
  const trimmed = rawInput.trim();
  if (trimmed.startsWith(COMPACT_Z_PREFIX)) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('This runtime cannot decompress TAVI2 setup codes — import a .tavi.json file instead.');
    }
    try {
      const inflated = await runStream(base64UrlToBytes(trimmed.slice(COMPACT_Z_PREFIX.length).trim()), DecompressionStream);
      const wire = JSON.parse(new TextDecoder().decode(inflated)) as CompactBundleWire;
      if (wire?.v !== 2 || !Array.isArray(wire.d)) throw new Error('Invalid TAVI2 payload.');
      return parseDrawingsBundle(expandCompactWire(wire), targetSymbol);
    } catch {
      throw new Error('Invalid or corrupted TAVI2 setup code.');
    }
  }
  if (trimmed.startsWith(COMPACT_PLAIN_PREFIX)) {
    try {
      const decoded = new TextDecoder().decode(base64UrlToBytes(trimmed.slice(COMPACT_PLAIN_PREFIX.length).trim()));
      const wire = JSON.parse(decoded) as CompactBundleWire;
      if (wire?.v !== 2 || !Array.isArray(wire.d)) throw new Error('Invalid TAVI2U payload.');
      return parseDrawingsBundle(expandCompactWire(wire), targetSymbol);
    } catch {
      throw new Error('Invalid or corrupted TAVI2U setup code.');
    }
  }
  return parseDrawingsBundle(trimmed, targetSymbol);
}
